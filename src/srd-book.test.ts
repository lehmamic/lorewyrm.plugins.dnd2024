import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack, Entry } from '@lorewyrm/plugin-api';

import { type Row, type Table, tablesOf } from './test/book-tables';

const root = join(import.meta.dirname, '..');
const srdPack = JSON.parse(readFileSync(join(root, 'dist/compendium/dnd-2024-srd/pack.json'), 'utf8')) as ContentPack;
const books = srdPack.books ?? [];
const maintained = readdirSync(join(root, 'srd/entries')).flatMap(
  (file) => JSON.parse(readFileSync(join(root, 'srd/entries', file), 'utf8')) as Entry[],
);
const chapters = books.flatMap((book) => book.chapters);
const sections = chapters.flatMap((chapter) =>
  chapter.sections.map((section) => ({ ...section, path: `${chapter.id}/${section.id}` })),
);
const texts = sections.flatMap(({ path, text }) =>
  Object.entries(text).map(([locale, markdown]) => ({ path: `${path} (${locale})`, markdown })),
);
const link = /\[([^\]]*)\]\((entry|section):([^)]*)\)/g;
const withoutLinksAndLevels = (markdown: string) => markdown.replace(link, '$1').replace(/^#{1,6}(?= )/gm, '#');
const linksTo = (kind: string) =>
  texts.flatMap(({ path, markdown }) =>
    [...markdown.matchAll(link)].filter((match) => match[2] === kind).map((match) => ({ path, target: match[3] })),
  );

const isBlank = (row: Row) => row.every((cell) => cell === '');
const isGroupRow = ([first = '', ...rest]: Row) => /^\*[^*]+\*$/.test(first) && isBlank(rest);
const isAbilityHead = (head: Row) => /^\|\|MOD\|(SAVE|RW)$/.test(head.join('|'));
const isDieRange = (cell: string) => /^(\d+(–\d+)?|[—−])$/.test(cell);
const hasValue = (row: Row) => /[\d—−]/.test(row.join());

const unlinked = (cells: Row) => cells.join('|').replace(link, '$1');

const halvesOf = (table: Table): { head: Row; body: readonly Row[] }[] => {
  const half = table.head.length / 2;
  const isPrintedInHalves =
    half >= 1 && !isBlank(table.head) && unlinked(table.head.slice(0, half)) === unlinked(table.head.slice(half));
  if (!isPrintedInHalves) return [table];
  return [0, half].map((start) => ({
    head: table.head.slice(start, start + half),
    body: table.body.map((row) => row.slice(start, start + half)).filter((row) => !isBlank(row)),
  }));
};

const tearsOf = (table: Table): string[] => {
  const { head, body } = table;
  const tears: string[] = [];
  if (body.length === 0) tears.push('no data row');
  if (body.some((row) => row.length !== head.length)) tears.push('unequal cell count');
  if ([head, ...body].flat().some((cell) => /\p{L}[-\u00ad\u2011]$/u.test(cell))) tears.push('a word cut at a hyphen');
  if (!isBlank(head) && head.includes('') && !isAbilityHead(head)) tears.push('an empty head cell');
  if (body.some((row) => row.join('|') === head.join('|'))) tears.push('the head again as a row');
  if (body.length > 2 && !hasValue(body[0]) && body.slice(1).every(hasValue))
    tears.push('the head goes on in the first row');
  for (const half of halvesOf(table)) {
    if (half.body.some((row) => row.includes('') && !isGroupRow(row))) tears.push('a row with an empty cell');
    if (/^\[?1[dW]\d+/.test(half.head[0]) && !half.body.every(([first]) => isDieRange(first)))
      tears.push('a row without a die result');
  }
  return [...new Set(tears)].map((tear) => `${table.place}: ${tear} below | ${head.join(' | ')} |`);
};

const paragraphsOf = (markdown: string) => markdown.split(/\n{2,}/);
const isProse = (line: string) => !/^([#|>]|- |\d+\. )/.test(line);
const isEmphasisAlone = (paragraph: string) => /^(\*{1,3})[^*]+\1$/.test(paragraph);
const isLabelled = (paragraph: string) => /^\*\*[^*]+\*\*/.test(paragraph);
const isLabelAlone = (paragraph: string) => /^\*{3}[^*]+[:.]\*{3}$/.test(paragraph);
const isEnded = (paragraph: string) => /[.!?:…][*”“"’)\]]*$/.test(paragraph.replace(link, '$1'));
const endsInLabel = (paragraph: string) => /\s\*[^*]+:\*$/.test(paragraph);
const isContinuation = (paragraph: string) => /^[*„“(]*\p{Ll}/u.test(paragraph.replace(link, '$1'));

const tornParagraphsOf = (markdown: string) =>
  paragraphsOf(markdown).flatMap((paragraph, index, all) => {
    const next = all[index + 1];
    if (!next || !isProse(paragraph.split('\n').at(-1) ?? '') || !isProse(next)) return [];
    const whole = isEnded(paragraph) || isEmphasisAlone(paragraph) || isLabelled(paragraph);
    const torn = !whole || endsInLabel(paragraph) || isLabelAlone(paragraph) || isContinuation(next);
    return torn ? [`${paragraph.slice(-40)} || ${next.slice(0, 40)}`] : [];
  });

const stemOf = {
  en: (word: string) =>
    word
      .replace(/ies$/, 'y')
      .replace(/(?<=[lr])ves$/, 'f')
      .replace(/(?<=ss|sh|ch|x)es$/, '')
      .replace(/(?<!s)s$/, ''),
  de: (word: string) => word.normalize('NFD').replace(/\u0308/g, '').replace(/(?<=.{3})(?:e[nrsm]?|n|s)$/, ''),
};
type Locale = keyof typeof stemOf;

const stemsOf = (locale: Locale, name: string) =>
  name.toLowerCase().split(/[\s-]+/).map((word) => stemOf[locale](word.replace(/[.,:]$/, ''))).join(' ');

const namesOf = (locale: Locale, types: readonly string[]) =>
  new Set(srdPack.entries.filter(({ type }) => types.includes(type)).map(({ name }) => stemsOf(locale, name[locale] ?? '')));

const emphasised = [
  { pattern: /(?<!\*)\*\*(?!\*)([^*]+)\*\*(?!\*)/g, types: ['monster'] },
  { pattern: /(?<![*\\])\*(?![\s*])([^*]+)\*(?!\*)/g, types: ['spell', 'magic-item'] },
];

const unlinkedMentionsIn = (locale: Locale, markdown: string) => {
  const named = emphasised.map(({ pattern, types }) => ({ pattern, names: namesOf(locale, types) }));
  const open: string[] = [];
  return markdown.split('\n').flatMap((line) => {
    const [, marks, heading] = /^(#+) (.+)/.exec(line) ?? [];
    if (marks && heading) {
      open.length = marks.length;
      open[marks.length - 1] = ` ${stemsOf(locale, heading)} `;
      return [];
    }
    return named.flatMap(({ pattern, names }) =>
      [...line.matchAll(pattern)].flatMap(([, text = '']) => {
        if (text.includes('](')) return [];
        const parts = [text, ...text.split(/, | (?:and|or|und|oder) /)].map((part) => stemsOf(locale, part));
        const mentions = /^\+\d |\s\+\d$/.test(text) || parts.some((part) => names.has(part));
        const isOwn = parts.some((part) => open.some((heading) => heading?.includes(` ${part} `)));
        return mentions && !isOwn ? [text] : [];
      }),
    );
  });
};

const textsWith = (pattern: RegExp) => texts.filter(({ markdown }) => pattern.test(markdown)).map(({ path }) => path);

describe('the book of the built SRD pack', () => {
  it('is the only book and belongs to the SRD', () => {
    expect(books.map(({ source }) => source)).toEqual(['srd-5-2-1']);
  });

  it('has the chapters of the SRD in the order of the PDF', () => {
    expect(chapters.map(({ id, title }) => ({ id, ...title }))).toEqual([
      { id: 'legal-information', en: 'Legal Information', de: 'Rechtliche Informationen' },
      { id: 'playing-the-game', en: 'Playing the Game', de: 'Die Spielregeln' },
      { id: 'character-creation', en: 'Character Creation', de: 'Charaktererstellung' },
      { id: 'classes', en: 'Classes', de: 'Klassen' },
      { id: 'character-origins', en: 'Character Origins', de: 'Charakterherkunft' },
      { id: 'feats', en: 'Feats', de: 'Talente' },
      { id: 'equipment', en: 'Equipment', de: 'Ausrüstung' },
      { id: 'spells', en: 'Spells', de: 'Zauber' },
      { id: 'rules-glossary', en: 'Rules Glossary', de: 'Regelglossar' },
      { id: 'gameplay-toolbox', en: 'Gameplay Toolbox', de: 'Werkzeugkasten fürs Spiel' },
      { id: 'magic-items', en: 'Magic Items', de: 'Magische Gegenstände' },
      { id: 'monsters', en: 'Monsters', de: 'Monster' },
      { id: 'monsters-a-z', en: 'Monsters A–Z', de: 'Monster von A–Z' },
      { id: 'animals', en: 'Animals', de: 'Tiere' },
    ]);
  });

  it('has a title and a text in both languages in every section', () => {
    expect(sections).not.toEqual([]);
    for (const { title, text, untranslated } of sections) {
      expect(Object.keys(title)).toEqual(['en', 'de']);
      expect(Object.keys(text)).toEqual(['en', 'de']);
      expect(untranslated).toBeUndefined();
    }
  });

  it('holds plain Markdown without HTML, images, or directives', () => {
    expect(textsWith(/<[a-z!/]/i)).toEqual([]);
    expect(textsWith(/!\[/)).toEqual([]);
    expect(textsWith(/\{\{|\}\}|\{#/)).toEqual([]);
  });

  it('starts the headings of a text at the second level', () => {
    expect(textsWith(/^# /m)).toEqual([]);
  });

  it('has no text above the limit of the app', () => {
    expect(texts.filter(({ markdown }) => markdown.length > 300_000).map(({ path }) => path)).toEqual([]);
  });

  const described = maintained.filter(({ description }) => description);

  it('describes every entry', () => {
    const kinds: Record<string, number> = {};
    for (const { type } of described) kinds[type] = (kinds[type] ?? 0) + 1;

    expect(kinds).toEqual({
      armor: 13,
      background: 4,
      class: 12,
      contagion: 3,
      curse: 1,
      'environmental-effect': 9,
      feat: 19,
      feature: 270,
      item: 123,
      language: 19,
      'magic-item': 258,
      monster: 335,
      proficiency: 15,
      rule: 188,
      skill: 18,
      species: 9,
      spell: 339,
      subclass: 12,
      table: 36,
      tool: 37,
      trap: 8,
      vehicle: 7,
      weapon: 38,
    });
  });

  const kindsWithoutSection = ['armor', 'item', 'language', 'proficiency', 'skill', 'table', 'tool', 'vehicle', 'weapon'];
  const withSection = described.filter(
    ({ type, data }) => (!kindsWithoutSection.includes(type) || data?.poisonType) && !data?.prerequisiteOnly,
  );

  it.each(['en', 'de'])('holds the text of every entry with a section in the PDF in %s', (locale) => {
    const book = sections.map(({ text }) => withoutLinksAndLevels(text[locale] ?? '')).join('\n\n');
    const partsOf = ({ data }: (typeof described)[number], text: string) =>
      data && 'species' in data ? text.split('\n\n') : [text];
    const missing = withSection.filter((entry) => {
      const text = entry.description?.[locale];
      return !text || !partsOf(entry, text).every((part) => book.includes(withoutLinksAndLevels(part)));
    });

    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it.each(['en', 'de'])('links every poison, trap, contagion, curse, environmental effect, and vehicle in %s', (locale) => {
    const types = ['trap', 'contagion', 'curse', 'environmental-effect', 'vehicle'];
    const linked = maintained.filter(({ type, data }) => types.includes(type) || data?.poisonType);
    const book = sections.map(({ text }) => text[locale] ?? '').join('\n\n');
    const missing = linked.filter(({ id, name }) => !book.includes(`[${name[locale]}](entry:${id})`));

    expect(linked).toHaveLength(42);
    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  const printedTwice = ['dnd-2024:rule:round-down'];

  it.each(['en', 'de'])('leaves the text of the entries out of the chapter files in %s', (locale) => {
    const folder = join(root, 'srd/book', locale);
    const files = readdirSync(folder).map((file) => readFileSync(join(folder, file), 'utf8'));
    const copied = described.filter(({ description }) => files.some((file) => file.includes(description![locale]!)));

    expect(copied.map(({ id }) => id)).toEqual(printedTwice);
  });

  it('links only to entries and sections that exist', () => {
    const entryIds = new Set<string>(srdPack.entries.map(({ id }) => id));
    const sectionPaths = new Set(sections.map(({ path }) => path));

    expect(linksTo('entry').length).toBeGreaterThan(1000);
    expect(linksTo('section').length).toBeGreaterThan(100);
    expect(linksTo('entry').filter(({ target }) => !entryIds.has(target))).toEqual([]);
    expect(linksTo('section').filter(({ target }) => !sectionPaths.has(target))).toEqual([]);
  });

  it('has no torn table', () => {
    const tables = texts.flatMap(({ path, markdown }) => tablesOf(path, markdown));
    expect(tables.length).toBeGreaterThan(800);
    expect(tables.flatMap(tearsOf)).toEqual([]);
  });

  it.each([
    ['a whole table', '| 1d4 | Moss |\n|---|---|\n| 1–3 | Green |\n| 4 | Grey |', []],
    ['the name of a group', '| Moss | Cost |\n|---|---|\n| *Wet* | |\n| Green | 1 GP |', []],
    ['a table printed in halves', '| Moss | DC | Moss | DC |\n|---|---|---|---|\n| Green | 5 | Grey | 9 |\n| Red | 7 | | |', []],
    ['no data row', '| Moss |\n|---|', ['no data row']],
    ['an unequal cell count', '| Moss | Cost |\n|---|---|\n| Green |', ['unequal cell count']],
    ['a wrapped word', '| Moss | Cost |\n|---|---|\n| Green-| 1 GP |', ['a word cut at a hyphen']],
    ['a merged head cell', '| Moss Cost | |\n|---|---|\n| Green | 1 GP |', ['an empty head cell']],
    ['a wrapped cell', '| Moss | Cost |\n|---|---|\n| Green | 1 GP |\n| and wet | |', ['a row with an empty cell']],
    ['a table printed in halves whose first die is linked', '| [1d4](entry:moss) | Moss | 1d4 | Moss |\n|---|---|---|---|\n| 1 | Green | 3 | Grey |\n| 2 | Red | | |', []],
    ['a wrapped range behind a linked die', '| [1d4](entry:moss) | Moss |\n|---|---|\n| and | wet |', ['a row without a die result']],
    ['a wrapped range', '| 1d4 | Moss |\n|---|---|\n| 1–4 | Green |\n| and | wet |', ['a row without a die result']],
    ['a repeated head', '| Moss | Cost |\n|---|---|\n| Green | 1 GP |\n| Moss | Cost |', ['the head again as a row']],
    ['a wrapped head', '| Moss | Known |\n|---|---|\n| Level | Forms |\n| 1 | 2 |\n| 2 | 3 |', ['the head goes on in the first row']],
  ])('sees in a table %s', (_, markdown, tears) => {
    expect(tablesOf('here', markdown).flatMap(tearsOf)).toEqual(tears.map((tear) => expect.stringContaining(tear)));
  });

  it('has every list of the PDF as a Markdown list', () => {
    expect(textsWith(/•/)).toEqual([]);
  });

  it('has no line of a table without its head', () => {
    const headless = texts.flatMap(({ path, markdown }) =>
      (markdown.match(/(?:^\|.*(?:\n|$))+/gm) ?? [])
        .filter((table) => !/^\|.*\n\|(?:\s*:?-+:?\s*\|)+(?:\n|$)/.test(table))
        .map((table) => `${path}: ${table.slice(0, 60)}`),
    );

    expect(headless).toEqual([]);
  });

  it('has no paragraph torn in the middle of a phrase', () => {
    expect(
      texts.flatMap(({ path, markdown }) => tornParagraphsOf(markdown).map((torn) => `${path}: ${torn}`)),
    ).toEqual([]);
  });

  it.each([
    ['two sentences', 'Moss grows.\n\nIt sleeps.', 0],
    ['a line of stats', '**Size** Small\n\n**Speed** 5 ft.', 0],
    ['a line in italics', '*Tiny Moss*\n\nIt sleeps.', 0],
    ['a formula', '**Moss bonus** = 3 + size\n\nIt sleeps.', 0],
    ['a list', 'Moss eats:\n\n- stones\n\nIt sleeps.', 0],
    ['a list right below its intro', 'Moss eats:\n- stones\n\nIt sleeps.', 0],
    ['a phrase in two', 'Moss grows in\n\nCaves.', 1],
    ['a phrase after a colon', 'It lasts longer:\n\nwith a slot of level 3.', 1],
    ['a label and its text', '***Bite (moss only):***\n\nIt hurts.', 1],
    ['a label in the text and its text', 'Moss bites. *Hit:*\n\nIt hurts.', 1],
  ])('sees in %s the torn paragraphs', (_, markdown, count) => {
    expect(tornParagraphsOf(markdown)).toHaveLength(count);
  });

  it('links every emphasised name of a monster, spell, or magic item, also in the plural or inflected', () => {
    const missing = sections.flatMap(({ path, text }) =>
      (['en', 'de'] as const).flatMap((locale) =>
        unlinkedMentionsIn(locale, text[locale] ?? '').map((mention) => `${path} (${locale}): ${mention}`),
      ),
    );

    expect(missing).toEqual([]);
  });
});
