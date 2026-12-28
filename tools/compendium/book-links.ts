import type { BookContent, Entry, EntryId, Slug } from '@lorewyrm/plugin-api';

import type { BookLocale } from './book-source.ts';

export type SectionTarget = {
  id: Slug;
  chapter: Slug;
  chapterTitle: string;
  title: string;
  headings: readonly string[];
};

type LocaleAliases = {
  names: Readonly<Record<string, EntryId>>;
  plain: Readonly<Record<string, string>>;
  chapters: Readonly<Record<string, string>>;
};
export type Aliases = Readonly<Record<BookLocale, LocaleAliases>>;

export type LinkRule =
  | 'spell'
  | 'magic-item'
  | 'monster'
  | 'condition'
  | 'spell-cell'
  | 'monster-cell'
  | 'item'
  | 'item-cell'
  | 'item-line'
  | 'see';
export type Link = { rule: LinkRule; label: string; target: string };
export type LinkContext = { chapter: Slug; section: Slug; entry?: EntryId };
export type Linked = { markdown: string; links: readonly Link[]; unresolved: readonly string[] };

export type Linker = {
  link: (markdown: string, context: LinkContext) => Linked;
  unusedAliases: () => string[];
};

type Candidate = { start: number; end: number; rule: LinkRule; target: string };
type Span = { start: number; text: string };
type Scanned = { labels: Span[]; bold: Span[]; italic: Span[]; running: string };
type Reference = Span & { parts: Reference[]; within?: Reference };
type TableColumns = {
  spells: ReadonlySet<number>;
  monsters: ReadonlySet<number>;
  items: ReadonlySet<number>;
  caption: string;
  qualified: boolean;
};

const glossary = 'rules-glossary';
const classChapter = 'classes';
const itemTypes = ['weapon', 'armor', 'item', 'tool', 'vehicle'];
const entryIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*(:[a-z0-9]+(-[a-z0-9]+)*){2}$/;

const phrases = {
  en: {
    quote: { open: '“', close: '”' },
    trigger: /\b[Ss]ee\b[*]*(?:\s+also\b)?[*]*\s+(?:the\s+(?:\p{L}+\s+rules\s+(?:in|on)\s+)?)?(?=“)/gu,
    mentionBefore:
      /\b(?:explained|described|defined|detailed|listed|noted|covered|given|specified|appears?)\b[^“”.;]{0,40}?\bin\s+(?:the\s*)?$/,
    mentionAfter: /^\s*(?:(?:(?:and|or)\s+“[^”]*”\s+)?sections\b|section\b|(?:later|earlier)\s+in\b)/,
    statBlockBefore: /^(?!)/,
    statBlockAfter: /^\s*(?:entry\b|section\s+of\s+(?:their|its|a|the)\s+stat\b)/,
    classSection: /\b(\p{Lu}\p{L}+)(?= class’s section\b)/gu,
    within: /^\s*(?:section\s+)?(?:(?:later|earlier)\s+)?(?:in|of)\s+(?=“)/,
    and: /^(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)(?=“)/,
    spellHeader: /(?:^|[\s(])Spells?(?:$|[\s)(])/,
    lineageHeader: /^(?:Lineage|Legacy)$/,
    announcedSpell: (before: string, after: string, several: boolean) =>
      /\bcasts?\s+$/.test(before) ||
      (/\bthe\s+$/.test(before) &&
        (several ? /^\s+(?:spell|cantrip)s\b/ : /^\s+(?:spell\b(?!\s+(?:slot|list))|cantrip\b)/).test(after)),
    rolledSpell: /\bspell\b[^.|]*\bon\s+an?\s+\d+(?:–\d+)?,\s+$/,
    spellLine: /^\*\*(?:At Will|\d+\/Day(?: Each)?):\*\*/,
    weightHeader: /^Weight$/,
    focusHeader: /^Focus$/,
    itemHeader: /^(?:Storage|Required Tool)$/,
    monsterHeader: /^(?:Creature|Golem|Illusion\*?|Summoned Elemental)$/,
    capacityHeader: /^Carrying Capacity$/,
    shipHeader: /^Ship$/,
    equipmentLine: /^\*\*(?:Gear|Equipment|Craft|Tool Proficiency):?\*\*/,
    equipmentRow: /^(?:Starting Equipment|Tool Proficiencies)$/,
    immunityLine: /^\*\*Immunities\*\*/,
    or: /\s+or\s+/,
    andOr: /\s+(?:and|or)\s+/,
    numberWords: /^$/,
  },
  de: {
    quote: { open: '„', close: '“' },
    trigger: /\b[Ss]iehe\b[*]*(?:\s+auch\b)?[*]*\s+(?:(?:weiter\s+hinten\s+|Wertekästen\s+)?unter\s+)?(?=„)/gu,
    mentionBefore: /(?:\b[Uu]nter|\bAbschnitt(?:en)?)\s+$/,
    mentionAfter: /^(?!)/,
    statBlockBefore: /\bEintrags?\s+$/,
    statBlockAfter: /^\s*(?:des|seines|ihres|eines)\s+Wertekasten/,
    classSection: /(?<=\bAbschnitt\s+zur\s+)(\p{Lu}\p{L}+)klasse(?!\p{L})/gu,
    within: /^\s*(?:(?:weiter\s+hinten|weiter\s+vorn)\s+)?(?:unter|im Abschnitt|im|in)\s+(?=„)/,
    and: /^(?:,\s*(?:(?:und|oder|sowie)\s+)?|\s+(?:und|oder|sowie)\s+)(?=„)/,
    spellHeader: /(?:^|[\s(])Zauber(?:$|[\s)(])/,
    lineageHeader: /^(?:Abstammung|Erbe:?)$/,
    announcedSpell: (before: string, after: string) =>
      /\bZauber(?:s|tricks?)?\s+$/.test(before) || /^(?:\s+auf\s+dich(?:\s+selbst)?)?\s+wirken\b/.test(after),
    rolledSpell: /\bZauber\b[^.|]*\.(?:[^.|]*\s)?\d+(?:–\d+)?:\s+$/,
    spellLine: /^\*\*(?:Beliebig oft|Je \d+-mal täglich):\*\*/,
    weightHeader: /^Gewicht$/,
    focusHeader: /^Fokus$/,
    itemHeader: /^(?:Aufbewahrung|Erforderliches Werkzeug)$/,
    monsterHeader: /^(?:Kreatur|Golem|Illusion\*?|Beschworener Elementar)$/,
    capacityHeader: /^Traglast$/,
    shipHeader: /^Schiff$/,
    equipmentLine: /^\*\*(?:Ausrüstung|Herstellen|Übung im Umgang mit Werkzeug):?\*\*/,
    equipmentRow: /^(?:Anfangsausrüstung|Übung im Umgang mit Werkzeug)$/,
    immunityLine: /^\*\*Immunitäten\*\*/,
    or: /\s+oder\s+/,
    andOr: /\s+(?:und|oder)\s+/,
    numberWords: /^(?:zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwanzig)\s+/i,
  },
} as const;

const germanConditionIntro = /\bZust(?:and(?:s|es)?|änden?)\s+(?:„)?$/u;
const conditionSeparator = /^(?:,\s*|\s+(?:und|oder|sowie)\s+)$/;
const spellSeparator = /^(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or|und|oder|sowie)\s+)$/;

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

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sectionLink = ({ chapter, id }: SectionTarget): string => `section:${chapter}/${id}`;

const blank = (text: string, pattern: RegExp): string =>
  text.replace(pattern, (found) => '\u0000'.repeat(found.length));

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

  const entryCandidate = (rule: LinkRule, span: Span, types: readonly string[]): Candidate | undefined =>
    namedCandidate(rule, span, span.text, types);

  const namedCandidate = (
    rule: LinkRule,
    span: Span,
    name: string,
    types: readonly string[],
  ): Candidate | undefined => {
    const id = lookup(name, types);
    return id ? { start: span.start, end: span.start + span.text.length, rule, target: `entry:${id}` } : undefined;
  };

  const listCandidates = (rule: LinkRule, span: Span, types: readonly string[], separator: RegExp): Candidate[] => {
    const whole = entryCandidate(rule, span, types);
    if (whole) return [whole];
    const found = pieces(span, separator).map((piece) => entryCandidate(rule, piece, types));
    return found.every((candidate) => candidate !== undefined) ? found : [];
  };

  const spellNames = [...(byType.get('spell') ?? [])].sort(([a], [b]) => b.length - a.length);
  const spellPattern = spellNames.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}-])(?:${spellNames.map(([name]) => escaped(name)).join('|')})(?![\\p{L}\\p{N}-])`,
        'gu',
      )
    : undefined;

  function announcedSpellCandidates(running: string): Candidate[] {
    if (!spellPattern) return [];
    const lists: Span[][] = [];
    let end = 0;
    for (const match of running.matchAll(spellPattern)) {
      const span = { start: match.index, text: match[0] };
      const list = lists.at(-1);
      if (list && spellSeparator.test(running.slice(end, span.start))) list.push(span);
      else lists.push([span]);
      end = span.start + span.text.length;
    }
    return lists.flatMap((list) => {
      const last = list.at(-1)!;
      const before = running.slice(0, list[0]!.start);
      const after = running.slice(last.start + last.text.length);
      if (!phrase.rolledSpell.test(before) && !phrase.announcedSpell(before, after, list.length > 1)) return [];
      return list.flatMap((span) => entryCandidate('spell', span, ['spell']) ?? []);
    });
  }

  function spellLineCandidates(line: string, running: string): Candidate[] {
    const label = phrase.spellLine.exec(line)?.[0];
    if (!label) return [];
    const items = pieces({ start: label.length, text: running.slice(label.length) }, commaOutsideParentheses);
    return items.flatMap((item) => entryCandidate('spell', item, ['spell']) ?? []);
  }

  function italicCandidates(span: Span, line: string): Candidate[] {
    const endsSentence = span.text.endsWith('.') && /\p{L}\s\*$/u.test(line.slice(0, span.start));
    if (/[.:]$/.test(span.text) && !endsSentence) return [];
    const match = (part: Span): Candidate | undefined => {
      const name = part.text.replace(/\.$/, '');
      const short = { start: part.start, text: name.replace(trailingParenthesis, '') };
      for (const [rule, type] of [
        ['spell', 'spell'],
        ['magic-item', 'magic-item'],
        ['item', 'item'],
      ] as const) {
        const found = namedCandidate(rule, part, name, [type]) ?? entryCandidate(rule, short, [type]);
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

  function itemCellCandidates(cell: Span, { caption, qualified }: TableColumns): Candidate[] {
    const named = namedCandidate('item-cell', cell, `${caption}: ${cell.text}`, itemTypes);
    if (named) return [named];
    return qualified ? [] : itemCandidates('item-cell', cell);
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

  function equipmentCandidates(written: Span): Candidate[] {
    const opened = written.text.replace(
      /\((?:except|außer)\s([^()]*)\)/g,
      (found, inner: string) => `,${' '.repeat(found.length - inner.length - 2)}${inner},`,
    );
    const span = { start: written.start, text: opened };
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

  function monsterCellCandidates(cell: Span): Candidate[] {
    const short = { start: cell.start, text: cell.text.replace(trailingParenthesis, '') };
    const found =
      entryCandidate('monster-cell', cell, ['monster']) ?? entryCandidate('monster-cell', short, ['monster']);
    return found ? [found] : [];
  }

  function tableColumns(header: Span[], caption: string): TableColumns {
    const lineage = phrase.lineageHeader.test(header[0]?.text ?? '');
    const columns = (matches: (text: string, column: number) => boolean) =>
      new Set(header.flatMap(({ text }, column) => (matches(text, column) ? [column] : [])));
    const weighed = header.some(({ text }) => phrase.weightHeader.test(text));
    const carries = header.some(({ text }) => phrase.capacityHeader.test(text));
    return {
      spells: columns((text, column) => (lineage && column > 0) || phrase.spellHeader.test(text)),
      monsters: columns((text, column) => (carries && column === 0) || phrase.monsterHeader.test(text)),
      items: columns((text, column) => (weighed && column === 0) || phrase.itemHeader.test(text) || phrase.shipHeader.test(text)),
      caption,
      qualified: phrase.focusHeader.test(header[0]?.text ?? ''),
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

  function resolve(reference: Reference, current: SectionTarget, inGlossary: boolean, afterSee: boolean) {
    const title = titleOf(reference);
    const within = reference.within && titleOf(reference.within);
    const scope = within === undefined ? undefined : chapterTitled(within)?.chapter;
    const meansChapter = !afterSee && chapterTitled(title) !== undefined;
    const inRules = scope === glossary || (scope === undefined && inGlossary && !meansChapter);
    const rule = inRules ? ruleNamed(title, reference.parts.length > 0) : undefined;
    if (rule) return `entry:${rule}`;
    const effect = lookup(title, ['environmental-effect']);
    if (effect) return `entry:${effect}`;
    const section =
      (scope && sectionsTitled(title, scope, current)) ??
      chapterTitled(title) ??
      sectionsTitled(title, undefined, current);
    return section && sectionLink(section);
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
          const next =
            phrase.and.exec(line.slice(at)) ?? (part.text.endsWith(',') ? /^\s+/.exec(line.slice(at)) : null);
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

      const next =
        phrase.and.exec(line.slice(at)) ?? (/,$/.test(line.slice(0, at - 1)) ? /^\s+/.exec(line.slice(at)) : null);
      span = next ? quoted(line, at + next[0].length) : undefined;
    }
    return all;
  }

  const titleOf = (reference: Span): string => fold(reference.text.replace(/[.,]+$/, ''));

  function referenceCandidate(reference: Reference, target: string): Candidate {
    const { start, text } = reference;
    return { start, end: start + text.replace(/[.,]+$/, '').length, rule: 'see', target };
  }

  function referenceCandidates(line: string, current: SectionTarget, inGlossary: boolean, unresolved: string[]) {
    const running = blank(line, /!?\[[^\]]*\]\([^)]*\)/g);
    const required = [...running.matchAll(phrase.trigger)].flatMap((trigger) =>
      references(running, trigger.index + trigger[0].length).flatMap((reference): Candidate[] => {
        const target = resolve(reference, current, inGlossary, true);
        if (target) return [referenceCandidate(reference, target)];
        const written = plainTitles.get(titleOf(reference));
        if (written) used.add(written);
        else unresolved.push(reference.text.replace(/[.,]+$/, ''));
        return [];
      }),
    );

    const mentioned = [...running.matchAll(new RegExp(phrase.quote.open, 'g'))].flatMap(({ index }) => {
      const span = quoted(running, index);
      if (!span) return [];
      const before = running.slice(0, index);
      const after = running.slice(span.start + span.text.length + 1);
      if (phrase.statBlockBefore.test(before) || phrase.statBlockAfter.test(after)) return [];
      const announced =
        chapterTitled(titleOf(span)) !== undefined ||
        phrase.mentionBefore.test(before) ||
        phrase.mentionAfter.test(after);
      if (!announced) return [];
      return references(running, index).flatMap((reference): Candidate[] => {
        const target = resolve(reference, current, inGlossary, false);
        return target ? [referenceCandidate(reference, target)] : [];
      });
    });

    const classes = [...running.matchAll(phrase.classSection)].flatMap((match): Candidate[] => {
      const written = fold(match[1]!);
      const section = sections.find(
        ({ chapter, title }) => chapter === classChapter && written.startsWith(fold(title)),
      );
      const end = match.index + match[0].length;
      return section ? [{ start: match.index, end, rule: 'see', target: sectionLink(section) }] : [];
    });

    return [...required, ...mentioned, ...classes];
  }

  function link(markdown: string, context: LinkContext): Linked {
    const current = sections.find(({ chapter, id }) => chapter === context.chapter && id === context.section);
    if (!current) throw new Error(`book links: there is no section "${context.chapter}/${context.section}"`);
    const own = context.entry === undefined ? undefined : byId.get(context.entry);
    if (context.entry !== undefined && !own) throw new Error(`book links: there is no entry "${context.entry}"`);
    const inGlossary = current.chapter === glossary || own?.type === 'rule';
    const self = new Set([sectionLink(current), ...(own ? [`entry:${own.id}`] : [])]);

    const links: Link[] = [];
    const unresolved: string[] = [];
    let table: TableColumns | undefined;
    let caption = '';

    const lines = markdown.split('\n').map((line, index, all) => {
      if (!line.startsWith('|')) table = undefined;
      caption = /^\*\*([^*]+)\*\*$/.exec(line)?.[1] ?? caption;
      if (/^\s*#{1,6}(\s|$)/.test(line)) return line;

      const { bold, italic, running } = scan(line);
      const candidates: Candidate[] = referenceCandidates(line, current, inGlossary, unresolved);

      if (line.startsWith('|')) {
        const row = cells(line);
        if (!table && /^\|[\s:|-]+\|$/.test(all[index + 1] ?? '')) table = tableColumns(row, caption);
        else if (table) {
          for (const [column, cell] of row.entries()) {
            if (table.spells.has(column)) candidates.push(...spellCellCandidates(cell));
            if (table.monsters.has(column)) candidates.push(...monsterCellCandidates(cell));
            if (table.items.has(column)) candidates.push(...itemCellCandidates(cell, table));
          }
        }
        if (row[1] && phrase.equipmentRow.test(row[0]?.text ?? '')) candidates.push(...equipmentCandidates(row[1]));
      }

      const label = phrase.equipmentLine.exec(line)?.[0];
      if (label) {
        const rest = blank(line.slice(label.length), /\*[^*]+\*/g).replace(/\u0000+/g, (gap) => ' '.repeat(gap.length));
        candidates.push(...equipmentCandidates({ start: label.length, text: rest }));
      }

      const category = line.startsWith('|') && cells(line).filter(({ text }) => text).length === 1;
      candidates.push(
        ...(category ? [] : italic.flatMap((span) => italicCandidates(span, line))),
        ...bold.flatMap(boldCandidates),
        ...conditionCandidates(line, running),
        ...announcedSpellCandidates(running),
        ...spellLineCandidates(line, running),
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
