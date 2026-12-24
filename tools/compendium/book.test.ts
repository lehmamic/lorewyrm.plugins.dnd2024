import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { srdBook } from './book.ts';
import type { Aliases } from './book-links.ts';
import { parseChapter } from './book-source.ts';
import type { BookLocale } from './book-source.ts';

const entry = (id: string, en: string, de: string, description: { en: string; de: string }): Entry => ({
  id: `test:gadget:${id}`,
  type: 'gadget',
  name: { en, de },
  description,
});

const entries = [
  entry('cog', 'Cog', 'Zahnrad', { en: 'Turns.\n\n### Teeth\n\nMany.\n\n#### Tips\n\nSharp.', de: 'Dreht.' }),
  entry('axle', 'Axle', 'Achse', { en: 'Holds.', de: 'Hält.' }),
];

const none = { names: {}, plain: {}, chapters: {} };
const aliases: Aliases = { en: none, de: none };

const chapter = (locale: BookLocale, name: string, ...lines: string[]) =>
  parseChapter({
    id: name.slice(3),
    file: `srd/book/${locale}/${name}.md`,
    markdown: [`# ${locale} ${name}`, ...lines].join('\n'),
  });

const build = (en: string[], de: string[]) =>
  srdBook({
    source: 'test-source',
    chapters: { en: [chapter('en', '01-gadgets', ...en)], de: [chapter('de', '01-gadgets', ...de)] },
    entries,
    aliases,
  });

const section = (...lines: string[]) => ['## Parts {#parts}', ...lines];

describe('srdBook', () => {
  it('pairs the languages into one book', () => {
    expect(build(section('Small.'), ['## Teile {#parts}', 'Klein.'])).toEqual({
      source: 'test-source',
      chapters: [
        {
          id: 'gadgets',
          title: { en: 'en 01-gadgets', de: 'de 01-gadgets' },
          sections: [{ id: 'parts', title: { en: 'Parts', de: 'Teile' }, text: { en: 'Small.', de: 'Klein.' } }],
        },
      ],
    });
  });

  it('lifts the headings of the chapter file by one', () => {
    const lines = section('### One', 'a', '#### Two', 'b # not a heading');
    const { text } = build(lines, lines).chapters[0]!.sections[0]!;

    expect(text.en).toBe('## One\na\n### Two\nb # not a heading');
  });

  it('gives an entry a heading with its name and moves the headings of its description below', () => {
    const lines = section('### Wheels', '{{entry test:gadget:cog}}');
    const { text } = build(lines, lines).chapters[0]!.sections[0]!;

    expect(text).toEqual({
      en: '## Wheels\n\n### Cog\n\nTurns.\n\n#### Teeth\n\nMany.\n\n##### Tips\n\nSharp.',
      de: '## Wheels\n\n### Zahnrad\n\nDreht.',
    });
  });

  it('puts in only the description for text, with its headings below the written one', () => {
    const lines = section('#### Level 1: Cogs', '{{text test:gadget:cog}}');
    const { text } = build(lines, lines).chapters[0]!.sections[0]!;

    expect(text.en).toBe('### Level 1: Cogs\n\nTurns.\n\n#### Teeth\n\nMany.\n\n##### Tips\n\nSharp.');
  });

  it('keeps entries that follow each other on the same level', () => {
    const lines = section('{{entry test:gadget:axle}}', '{{entry test:gadget:cog}}');
    const { text } = build(lines, lines).chapters[0]!.sections[0]!;

    expect(text.de).toBe('## Achse\n\nHält.\n\n## Zahnrad\n\nDreht.');
  });

  it('lets each language list its entries in its own order and sections', () => {
    const [a, b] = build(
      [...section('{{entry test:gadget:axle}}'), '## More {#more}', '{{entry test:gadget:cog}}'],
      [...section('{{entry test:gadget:cog}}'), '## Mehr {#more}', '{{entry test:gadget:axle}}'],
    ).chapters[0]!.sections;

    expect([a!.text.en, a!.text.de]).toEqual(['## Axle\n\nHolds.', '## Zahnrad\n\nDreht.']);
    expect(b!.text.de).toBe('## Achse\n\nHält.');
  });

  const axle = '{{text test:gadget:axle}}';

  it.each([
    ['an unknown entry', section('{{text test:gadget:nut}}'), section('x'), 'en/01-gadgets.md:3: there is no entry'],
    [
      'an entry listed twice',
      section(axle),
      section(axle, axle),
      'de/01-gadgets.md:4: "test:gadget:axle" is already in the book at srd/book/de/01-gadgets.md:3',
    ],
    ['an entry in one language only', section('x'), section(axle), 'de/01-gadgets.md:3: "test:gadget:axle" is not'],
    ['a section only in English', [...section('x'), '## B {#b}', 'y'], section('x'), 'en/01-gadgets.md:4: section "b"'],
    ['a section only in German', section('x'), [...section('x'), '## B {#b}', 'y'], 'de/01-gadgets.md:4: section "b"'],
    [
      'sections in another order',
      [...section('x'), '## B {#b}', 'y'],
      ['## B {#b}', 'y', ...section('x')],
      'de/01-gadgets.md:2: section "b" stands where the English file has "parts"',
    ],
    [
      'a heading below level six',
      section('###### Deep', '{{entry test:gadget:cog}}'),
      section('x'),
      'en/01-gadgets.md:4: a heading would be deeper than level 6',
    ],
  ])('stops at %s', (_, en, de, message) => {
    expect(() => build(en, de)).toThrow(`srd/book/${message}`);
  });

  it('stops at an entry without a description', () => {
    const chapters = {
      en: [chapter('en', '01-gadgets', '{{text test:gadget:bare}}')],
      de: [chapter('de', '01-gadgets', 'x')],
    };
    const bare: Entry = { id: 'test:gadget:bare', type: 'gadget', name: { en: 'Bare', de: 'Blank' } };

    expect(() => srdBook({ source: 'test-source', chapters, entries: [bare], aliases })).toThrow(
      'srd/book/en/01-gadgets.md:2: "test:gadget:bare" has no description in en',
    );
  });

  it('stops at a chapter that is there twice', () => {
    const twice = (locale: BookLocale) => ['01-gadgets', '02-gadgets'].map((name) => chapter(locale, name, 'x'));

    expect(() =>
      srdBook({ source: 'test-source', chapters: { en: twice('en'), de: twice('de') }, entries, aliases }),
    ).toThrow('srd/book/en/02-gadgets.md:1: chapter "gadgets" is there twice');
  });

  it.each([
    ['en', 'de'],
    ['de', 'en'],
  ] as const)('stops at a chapter file that only the %s folder has', (has, lacks) => {
    const chapters = {
      en: [chapter('en', '01-gadgets', 'x')],
      de: [chapter('de', '01-gadgets', 'x')],
    };
    chapters[has].push(chapter(has, '02-tools', 'y'));

    expect(() => srdBook({ source: 'test-source', chapters, entries, aliases })).toThrow(
      `srd/book/${has}/02-tools.md:1: the file is missing in ${lacks}`,
    );
  });

  const spell: Entry = {
    id: 'test:spell:glimmer',
    type: 'spell',
    name: { en: 'Glimmer', de: 'Schimmer' },
    description: { en: 'Cast *Glimmer* again.', de: 'Wirke *Schimmer* erneut.' },
  };

  const linkedBuild = (en: string[], de: string[], used: Aliases = aliases) =>
    srdBook({
      source: 'test-source',
      chapters: {
        en: [chapter('en', '01-gadgets', ...en), chapter('en', '02-tools', '## More {#more}', 'x')],
        de: [chapter('de', '01-gadgets', ...de), chapter('de', '02-tools', '## Mehr {#more}', 'x')],
      },
      entries: [spell],
      aliases: used,
    });

  it('links chapter text and entry text, but no entry to itself', () => {
    const lines = (cast: string, see: string) => section(cast, see, '{{entry test:spell:glimmer}}');
    const { text } = linkedBuild(lines('Cast *Glimmer*.', 'See “More”.'), lines('Wirke *Schimmer*.', 'Siehe „Mehr“.'))
      .chapters[0]!.sections[0]!;

    expect(text).toEqual({
      en: 'Cast *[Glimmer](entry:test:spell:glimmer)*.\nSee “[More](section:tools/more)”.\n\n## Glimmer\n\nCast *Glimmer* again.',
      de: 'Wirke *[Schimmer](entry:test:spell:glimmer)*.\nSiehe „[Mehr](section:tools/more)“.\n\n## Schimmer\n\nWirke *Schimmer* erneut.',
    });
  });

  it('stops once with every reference that leads nowhere and every alias that nothing uses', () => {
    const used: Aliases = {
      en: { ...none, names: { Glimmers: spell.id } },
      de: { ...none, plain: { Unten: 'below' } },
    };
    const lines = section('See “Nowhere”.', '{{text test:spell:glimmer}}');
    const german = ['## Teile {#parts}', 'Siehe „Nirgends“.', '{{text test:spell:glimmer}}'];

    expect(() => linkedBuild(lines, german, used)).toThrow(
      [
        'book links:',
        'en gadgets/parts: "see Nowhere" leads nowhere',
        'de gadgets/parts: "see Nirgends" leads nowhere',
        'en: the alias "Glimmers" is not used',
        'de: the alias "Unten" is not used',
      ].join('\n'),
    );
  });
});
