import type { BookContent, Entry, EntryId, Slug } from '@lorewyrm/plugin-api';

import type { BookLocale } from './book-source.ts';

export type SectionTarget = { id: Slug; chapter: Slug; chapterTitle: string; title: string; headings: readonly string[] };

type LocaleAliases = {
  names: Readonly<Record<string, EntryId>>;
  plain: Readonly<Record<string, string>>;
  chapters: Readonly<Record<string, string>>;
};
export type Aliases = Readonly<Record<BookLocale, LocaleAliases>>;

export type LinkRule = 'spell' | 'magic-item' | 'monster' | 'condition' | 'spell-cell' | 'item-cell' | 'item-line' | 'see';
export type Link = { rule: LinkRule; label: string; target: string };
export type LinkContext = { section: Slug; entry?: EntryId };
export type Linked = { markdown: string; links: readonly Link[]; unresolved: readonly string[] };

export type Linker = {
  link: (markdown: string, context: LinkContext) => Linked;
  unusedAliases: () => string[];
};

type Candidate = { start: number; end: number; rule: LinkRule; target: string };
type Span = { start: number; text: string };
type Scanned = { labels: Span[]; bold: Span[]; italic: Span[]; running: string };
type Reference = Span & { parts: Reference[]; within?: Reference };
type TableColumns = { spells: ReadonlySet<number>; items: boolean };

const glossary = 'rules-glossary';
const itemTypes = ['weapon', 'armor', 'item', 'tool'];
const entryIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*(:[a-z0-9]+(-[a-z0-9]+)*){2}$/;

const phrases = {
  en: {
    quote: { open: '“', close: '”' },
    trigger: /\b[Ss]ee\b[*]*(?:\s+also\b)?[*]*\s+(?:the\s+(?:\p{L}+\s+rules\s+(?:in|on)\s+)?)?(?=“)/gu,
    within: /^\s*(?:section\s+)?(?:(?:later|earlier)\s+)?(?:in|of)\s+(?=“)/,
    and: /^(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)(?=“)/,
    spellHeader: /(?:^|[\s(])Spells?(?:$|[\s)(])/,
    lineageHeader: /^(?:Lineage|Legacy)$/,
    weightHeader: /^Weight$/,
    equipmentLine: /^\*\*(?:Gear|Equipment):?\*\*/,
    equipmentRow: /^Starting Equipment$/,
    immunityLine: /^\*\*Immunities\*\*/,
    or: /\s+or\s+/,
    andOr: /\s+(?:and|or)\s+/,
    numberWords: /^$/,
  },
  de: {
    quote: { open: '„', close: '“' },
    trigger: /\b[Ss]iehe\b[*]*(?:\s+auch\b)?[*]*\s+(?:(?:weiter\s+hinten\s+|Wertekästen\s+)?unter\s+)?(?=„)/gu,
    within: /^\s*(?:(?:weiter\s+hinten|weiter\s+vorn)\s+)?(?:unter|im Abschnitt|im|in)\s+(?=„)/,
    and: /^(?:,\s*(?:(?:und|oder|sowie)\s+)?|\s+(?:und|oder|sowie)\s+)(?=„)/,
    spellHeader: /(?:^|[\s(])Zauber(?:$|[\s)(])/,
    lineageHeader: /^(?:Abstammung|Erbe:?)$/,
    weightHeader: /^Gewicht$/,
    equipmentLine: /^\*\*Ausrüstung:?\*\*/,
    equipmentRow: /^Anfangsausrüstung$/,
    immunityLine: /^\*\*Immunitäten\*\*/,
    or: /\s+oder\s+/,
    andOr: /\s+(?:und|oder)\s+/,
    numberWords: /^(?:zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwanzig)\s+/i,
  },
} as const;

const germanConditionIntro = /\bZust(?:and(?:s|es)?|änden?)\s+(?:„)?$/u;
const conditionSeparator = /^(?:,\s*|\s+(?:und|oder|sowie)\s+)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strings(value: unknown, path: string, check: (text: string) => boolean): Record<string, string> {
  if (!isRecord(value)) throw new Error(`aliases: "${path}" is not an object`);
  return Object.fromEntries(
    Object.entries(value).map(([key, text]) => {
      if (typeof text !== 'string' || !check(text)) throw new Error(`aliases: "${path}.${key}" is not valid`);
      return [key, text];
    }),
  );
}

export function parseAliases(input: unknown): Aliases {
  const locale = (name: BookLocale): LocaleAliases => {
    const value = isRecord(input) ? input[name] : undefined;
    if (!isRecord(value)) throw new Error(`aliases: "${name}" is missing`);
    const reason = (text: string) => text.trim() !== '';
    return {
      names: strings(value.names, `${name}.names`, (id) => entryIdPattern.test(id)),
      plain: strings(value.plain, `${name}.plain`, reason),
      chapters: strings(value.chapters, `${name}.chapters`, reason),
    };
  };
  return { en: locale('en'), de: locale('de') };
}

function fold(text: string): string {
  return text
    .replace(/\u00ad/g, '')
    .replace(/\u2011/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function headingsIn(markdown: string): string[] {
  return [...markdown.matchAll(/^#{2,6}\s+(.+?)\s*$/gm)].map((match) =>
    match[1]!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*/g, ''),
  );
}

export function sectionTargets(book: BookContent, locale: BookLocale): SectionTarget[] {
  return book.chapters.flatMap((chapter) =>
    chapter.sections.map((section) => ({
      id: section.id,
      chapter: chapter.id,
      chapterTitle: chapter.title[locale] ?? '',
      title: section.title[locale] ?? '',
      headings: headingsIn(section.text[locale] ?? ''),
    })),
  );
}

const blank = (text: string, pattern: RegExp): string => text.replace(pattern, (found) => '\u0000'.repeat(found.length));

function scan(line: string): Scanned {
  let running = blank(line, /!?\[[^\]]*\]\([^)]*\)|`[^`]*`|https?:\/\/\S+|\\\*/g);
  const take = (pattern: RegExp, width: number): Span[] => {
    const spans = [...running.matchAll(pattern)].map((match) => ({ start: match.index + width, text: match[1]! }));
    running = blank(running, pattern);
    return spans;
  };
  const labels = take(/\*\*\*(.+?)\*\*\*/g, 3);
  const bold = take(/\*\*(?!\*)(.+?)\*\*/g, 2);
  const italic = take(/\*(?!\s)([^*]+?)(?<!\s)\*/g, 1);
  return { labels, bold, italic, running };
}

function pieces(span: Span, separator: RegExp): Span[] {
  const found: Span[] = [];
  let from = 0;
  const add = (to: number) => {
    const raw = span.text.slice(from, to);
    const text = raw.trim();
    if (text) found.push({ start: span.start + from + raw.indexOf(text), text });
  };
  for (const match of span.text.matchAll(new RegExp(separator.source, 'g'))) {
    add(match.index);
    from = match.index + match[0].length;
  }
  add(span.text.length);
  return found;
}

function cells(line: string): Span[] {
  const bars = [...line.matchAll(/(?<!\\)\|/g)].map((match) => match.index);
  return bars.slice(0, -1).map((bar, index) => {
    const raw = line.slice(bar + 1, bars[index + 1]);
    const text = raw.trim();
    return { start: bar + 1 + (text ? raw.indexOf(text) : 0), text };
  });
}

const commaOutsideParentheses = /,(?![^()]*\))/;
const trailingParenthesis = /\s*\([^()]*\)$/;

export function createLinker({
  locale,
  entries,
  sections,
  aliases,
}: {
  locale: BookLocale;
  entries: readonly Entry[];
  sections: readonly SectionTarget[];
  aliases: Aliases;
}): Linker {
  const phrase = phrases[locale];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const byType = new Map<string, Map<string, EntryId>>();
  for (const entry of entries) {
    const name = entry.name[locale];
    if (!name) continue;
    const names = byType.get(entry.type) ?? new Map<string, EntryId>();
    byType.set(entry.type, names);
    names.set(fold(name), entry.id);
  }
  const conditions = new Set(
    entries.filter((entry) => entry.type === 'rule' && entry.tags?.includes('condition')).map(({ id }) => id),
  );

  const { names, plain, chapters } = aliases[locale];
  const aliasNames = new Map<string, { written: string; id: EntryId; type: string }>();
  for (const [written, id] of Object.entries(names)) {
    const entry = byId.get(id);
    if (!entry) throw new Error(`aliases: ${locale} "${written}" names the unknown entry "${id}"`);
    aliasNames.set(fold(written), { written, id, type: entry.type });
  }
  const plainTitles = new Map(Object.keys(plain).map((written) => [fold(written), written]));
  const chapterOverRule = new Map(Object.keys(chapters).map((written) => [fold(written), written]));
  const used = new Set<string>();

  const lookup = (name: string, types: readonly string[]): EntryId | undefined => {
    const folded = fold(name);
    for (const type of types) {
      const id = byType.get(type)?.get(folded);
      if (id) return id;
    }
    const alias = aliasNames.get(folded);
    if (!alias || !types.includes(alias.type)) return undefined;
    used.add(alias.written);
    return alias.id;
  };

  const conditionNames = [
    ...[...conditions].map((id) => byId.get(id)!.name[locale]),
    ...[...aliasNames.values()].filter(({ id }) => conditions.has(id)).map(({ written }) => written),
  ].filter((name): name is string => Boolean(name));
  const conditionPattern = conditionNames.length
    ? new RegExp(`(?<![\\p{L}\\p{N}-])(?:${conditionNames.join('|')})(?![\\p{L}\\p{N}-])`, 'gu')
    : undefined;

  const entryCandidate = (rule: LinkRule, span: Span, types: readonly string[]): Candidate | undefined => {
    const id = lookup(span.text, types);
    return id ? { start: span.start, end: span.start + span.text.length, rule, target: `entry:${id}` } : undefined;
  };

  const listCandidates = (rule: LinkRule, span: Span, types: readonly string[], separator: RegExp): Candidate[] => {
    const whole = entryCandidate(rule, span, types);
    if (whole) return [whole];
    const found = pieces(span, separator).map((piece) => entryCandidate(rule, piece, types));
    return found.every((candidate) => candidate !== undefined) ? found : [];
  };

  function italicCandidates(span: Span): Candidate[] {
    if (/[.:]$/.test(span.text)) return [];
    const match = (part: Span): Candidate | undefined => {
      const short = { start: part.start, text: part.text.replace(trailingParenthesis, '') };
      for (const [rule, type] of [
        ['spell', 'spell'],
        ['magic-item', 'magic-item'],
      ] as const) {
        const found = entryCandidate(rule, part, [type]) ?? entryCandidate(rule, short, [type]);
        if (found) return found;
      }
      return undefined;
    };
    const whole = match(span);
    if (whole) return [whole];
    const list = pieces(span, new RegExp(`${commaOutsideParentheses.source}|${phrase.andOr.source}`)).map(match);
    return list.every((candidate) => candidate !== undefined) ? list : [];
  }

  const boldCandidates = (span: Span): Candidate[] =>
    listCandidates('monster', span, ['monster'], new RegExp(`,|${phrase.andOr.source}`));

  function conditionCandidates(line: string, running: string): Candidate[] {
    if (!conditionPattern) return [];
    const found = [...running.matchAll(conditionPattern)].map((match) => ({
      start: match.index,
      text: match[0],
    }));
    const joined = (left: Span, right: Span) =>
      conditionSeparator.test(running.slice(left.start + left.text.length, right.start));
    const allowed = (span: Span, index: number): boolean => {
      if (locale === 'en') return !/^ \p{Lu}/u.test(running.slice(span.start + span.text.length));
      if (phrase.immunityLine.test(line) || /^\s*[-*]\s+$/.test(line.slice(0, span.start))) return true;
      let first = index;
      while (first > 0 && joined(found[first - 1]!, found[first]!)) first -= 1;
      const listed = first < index || (index + 1 < found.length && joined(span, found[index + 1]!));
      return listed || germanConditionIntro.test(running.slice(0, found[first]!.start));
    };
    return found.flatMap((span, index) => {
      if (!allowed(span, index)) return [];
      const candidate = entryCandidate('condition', span, ['rule']);
      return candidate ? [candidate] : [];
    });
  }

  function itemCandidates(rule: 'item-cell' | 'item-line', span: Span): Candidate[] {
    const match = (part: Span): Candidate | undefined =>
      entryCandidate(rule, part, itemTypes) ??
      entryCandidate(rule, { start: part.start, text: part.text.replace(trailingParenthesis, '') }, itemTypes);
    const whole = match(span);
    if (whole) return [whole];
    if (rule === 'item-cell') return [];
    return pieces(span, phrase.andOr).flatMap((part) => match(part) ?? []);
  }

  function equipmentCandidates(span: Span): Candidate[] {
    const separator = new RegExp(`${commaOutsideParentheses.source}|;|:|(?:\\s(?:or|oder))?\\s*\\([A-C]\\)`);
    return pieces(span, separator).flatMap((piece) => {
      let { start, text } = piece;
      for (const prefix of [/^(?:and|or|und|oder)\s+/, /^\d+\s+/, phrase.numberWords]) {
        const length = prefix.exec(text)?.[0].length ?? 0;
        start += length;
        text = text.slice(length);
      }
      return itemCandidates('item-line', { start, text });
    });
  }

  function spellCellCandidates(cell: Span): Candidate[] {
    return pieces(cell, commaOutsideParentheses).flatMap((piece) => {
      const match = (part: Span) =>
        entryCandidate('spell-cell', part, ['spell']) ??
        entryCandidate('spell-cell', { start: part.start, text: part.text.replace(/\s*(?:\([^()]*\))?\*?$/, '') }, [
          'spell',
        ]);
      const whole = match(piece);
      if (whole) return [whole];
      const either = pieces(piece, phrase.or).map(match);
      return either.every((candidate) => candidate !== undefined) ? either : [];
    });
  }

  function tableColumns(header: Span[]): TableColumns {
    const lineage = phrase.lineageHeader.test(header[0]?.text ?? '');
    return {
      spells: new Set(
        header.flatMap(({ text }, column) =>
          (lineage && column > 0) || phrase.spellHeader.test(text) ? [column] : [],
        ),
      ),
      items: header.some(({ text }) => phrase.weightHeader.test(text)),
    };
  }

  function sectionsTitled(title: string, chapter: Slug | undefined, current: SectionTarget): SectionTarget | undefined {
    for (const has of [
      (section: SectionTarget) => fold(section.title) === title,
      (section: SectionTarget) => section.headings.some((heading) => fold(heading) === title),
    ]) {
      let found = sections.filter((section) => (!chapter || section.chapter === chapter) && has(section));
      if (found.length > 1) found = found.filter((section) => section.chapter === current.chapter);
      if (found.length === 1) return found[0];
    }
    return undefined;
  }

  const chapterTitled = (title: string): SectionTarget | undefined =>
    sections.find((section) => fold(section.chapterTitle) === title);

  function ruleNamed(title: string, hasParts: boolean): EntryId | undefined {
    if (chapterTitled(title)) {
      const written = chapterOverRule.get(title);
      if (written) used.add(written);
      if (written || hasParts) return undefined;
    }
    return lookup(title, ['rule']);
  }

  function resolve(reference: Reference, current: SectionTarget, inGlossary: boolean) {
    const title = titleOf(reference);
    const within = reference.within && titleOf(reference.within);
    const scope = within === undefined ? undefined : chapterTitled(within)?.chapter;
    const inRules = scope === glossary || (scope === undefined && inGlossary);
    const rule = inRules ? ruleNamed(title, reference.parts.length > 0) : undefined;
    if (rule) return `entry:${rule}`;
    const section =
      (scope && sectionsTitled(title, scope, current)) ??
      chapterTitled(title) ??
      sectionsTitled(title, undefined, current);
    return section && `section:${section.id}`;
  }

  function quoted(line: string, at: number): Span | undefined {
    const { open, close } = phrase.quote;
    if (line[at] !== open) return undefined;
    const end = line.indexOf(close, at + 1);
    return end < 0 ? undefined : { start: at + 1, text: line.slice(at + 1, end) };
  }

  function references(line: string, from: number): Reference[] {
    const all: Reference[] = [];
    let group: Reference[] = [];
    let at = from;
    let span = quoted(line, at);
    while (span) {
      const reference: Reference = { ...span, parts: [] };
      all.push(reference);
      group.push(reference);
      at = span.start + span.text.length + 1;
      if (span.text.endsWith('.')) break;

      if (line.slice(at).startsWith(` (${phrase.quote.open}`)) {
        let part = quoted(line, at + 2);
        while (part) {
          const child: Reference = { ...part, parts: [], within: reference };
          reference.parts.push(child);
          all.push(child);
          at = part.start + part.text.length + 1;
          const next = phrase.and.exec(line.slice(at)) ?? (part.text.endsWith(',') ? /^\s+/.exec(line.slice(at)) : null);
          part = next ? quoted(line, at + next[0].length) : undefined;
        }
        if (line[at] === ')') at += 1;
      }

      const rest = line.slice(at);
      const scoped = phrase.within.exec(rest);
      if (scoped) {
        const chapter = quoted(line, at + scoped[0].length);
        if (chapter) {
          const outer: Reference = { ...chapter, parts: [] };
          for (const member of group) member.within = outer;
          group = [];
          all.push(outer);
          group.push(outer);
          at = chapter.start + chapter.text.length + 1;
          if (chapter.text.endsWith('.')) break;
        }
      }

      const next = phrase.and.exec(line.slice(at)) ?? (/,$/.test(line.slice(0, at - 1)) ? /^\s+/.exec(line.slice(at)) : null);
      span = next ? quoted(line, at + next[0].length) : undefined;
    }
    return all;
  }

  const titleOf = (reference: Span): string => fold(reference.text.replace(/[.,]+$/, ''));

  function seeCandidates(line: string, current: SectionTarget, inGlossary: boolean, unresolved: string[]) {
    const running = blank(line, /!?\[[^\]]*\]\([^)]*\)/g);
    return [...running.matchAll(phrase.trigger)].flatMap((trigger) =>
      references(running, trigger.index + trigger[0].length).flatMap((reference): Candidate[] => {
        const target = resolve(reference, current, inGlossary);
        if (!target) {
          const written = plainTitles.get(titleOf(reference));
          if (written) used.add(written);
          else unresolved.push(reference.text.replace(/[.,]+$/, ''));
          return [];
        }
        const length = reference.text.replace(/[.,]+$/, '').length;
        return [{ start: reference.start, end: reference.start + length, rule: 'see', target }];
      }),
    );
  }

  function link(markdown: string, context: LinkContext): Linked {
    const current = sections.find((section) => section.id === context.section);
    if (!current) throw new Error(`book links: there is no section "${context.section}"`);
    const own = context.entry === undefined ? undefined : byId.get(context.entry);
    if (context.entry !== undefined && !own) throw new Error(`book links: there is no entry "${context.entry}"`);
    const inGlossary = current.chapter === glossary || own?.type === 'rule';
    const self = new Set([`section:${current.id}`, ...(own ? [`entry:${own.id}`] : [])]);

    const links: Link[] = [];
    const unresolved: string[] = [];
    let table: TableColumns | undefined;

    const lines = markdown.split('\n').map((line, index, all) => {
      if (!line.startsWith('|')) table = undefined;
      if (/^\s*#{1,6}(\s|$)/.test(line)) return line;

      const { bold, italic, running } = scan(line);
      const candidates: Candidate[] = seeCandidates(line, current, inGlossary, unresolved);

      if (line.startsWith('|')) {
        const row = cells(line);
        if (!table && /^\|[\s:|-]+\|$/.test(all[index + 1] ?? '')) table = tableColumns(row);
        else if (table) {
          for (const [column, cell] of row.entries()) {
            if (table.spells.has(column)) candidates.push(...spellCellCandidates(cell));
          }
          if (table.items && row[0]) candidates.push(...itemCandidates('item-cell', row[0]));
        }
        if (row[1] && phrase.equipmentRow.test(row[0]?.text ?? '')) candidates.push(...equipmentCandidates(row[1]));
      }

      const label = phrase.equipmentLine.exec(line)?.[0];
      if (label) {
        const rest = blank(line.slice(label.length), /\*[^*]+\*/g).replace(/\u0000+/g, (gap) => ' '.repeat(gap.length));
        candidates.push(...equipmentCandidates({ start: label.length, text: rest }));
      }

      candidates.push(
        ...italic.flatMap(italicCandidates),
        ...bold.flatMap(boldCandidates),
        ...conditionCandidates(line, running),
      );

      let out = '';
      let done = 0;
      for (const { start, end, rule, target } of candidates.sort((a, b) => a.start - b.start || b.end - a.end)) {
        const text = line.slice(start, end);
        if (start < done || self.has(target) || /[[\]|]/.test(text)) continue;
        links.push({ rule, label: text, target });
        out += `${line.slice(done, start)}[${text}](${target})`;
        done = end;
      }
      return out + line.slice(done);
    });

    return { markdown: lines.join('\n'), links, unresolved };
  }

  return {
    link,
    unusedAliases: () =>
      [names, plain, chapters].flatMap((list) => Object.keys(list)).filter((written) => !used.has(written)),
  };
}
