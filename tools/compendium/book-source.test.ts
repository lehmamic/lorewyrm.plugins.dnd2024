import { describe, expect, it } from 'vitest';

import { parseChapter } from './book-source.ts';

const parse = (...lines: string[]) =>
  parseChapter({ id: 'gadgets', file: 'srd/book/en/01-gadgets.md', markdown: lines.join('\n') });

describe('parseChapter', () => {
  it('splits a chapter into its sections', () => {
    const chapter = parse('# Gadgets', '', '## Cogs {#cogs}', '', 'Round.', '', '## Springs {#springs}', 'Coiled.');

    expect(chapter.title).toBe('Gadgets');
    expect(chapter.sections.map(({ id, title, blocks }) => ({ id, title, blocks }))).toEqual([
      { id: 'cogs', title: 'Cogs', blocks: [{ kind: 'markdown', text: 'Round.' }] },
      { id: 'springs', title: 'Springs', blocks: [{ kind: 'markdown', text: 'Coiled.' }] },
    ]);
  });

  it('puts the text before the first section into an introduction with the title of the chapter', () => {
    const chapter = parse('# Gadgets', '', 'All sorts.', '', '## Cogs {#cogs}', 'Round.');

    expect(chapter.sections.map(({ id, title }) => [id, title])).toEqual([
      ['introduction', 'Gadgets'],
      ['cogs', 'Cogs'],
    ]);
  });

  it('reads directives with the level of the written heading before them', () => {
    const chapter = parse(
      '# Gadgets',
      '## Cogs {#cogs}',
      '{{entry test:gadget:cog}}',
      '#### Small Cogs',
      '{{text test:gadget:pin}}',
      'Done.',
    );

    expect(chapter.sections[0]!.blocks).toEqual([
      { kind: 'entry', id: 'test:gadget:cog', line: 3, level: 2 },
      { kind: 'markdown', text: '#### Small Cogs' },
      { kind: 'text', id: 'test:gadget:pin', line: 5, level: 4 },
      { kind: 'markdown', text: 'Done.' },
    ]);
  });

  it('puts an entry beside the written heading whose text is an entry, and below any other heading', () => {
    const chapter = parse(
      '# Gadgets',
      '## Cogs {#cogs}',
      '{{text test:gadget:wheel}}',
      '{{entry test:gadget:cog}}',
      '#### Small Cogs',
      '',
      '{{text test:gadget:pin}}',
      '{{text test:gadget:tack}}',
      '{{entry test:gadget:nail}}',
      '#### Large Cogs',
      'They creak.',
      '{{text test:gadget:gear}}',
      '{{entry test:gadget:axle}}',
    );

    expect(chapter.sections[0]!.blocks.flatMap((block) => (block.kind === 'markdown' ? [] : [[block.id, block.level]]))).toEqual([
      ['test:gadget:wheel', 2],
      ['test:gadget:cog', 2],
      ['test:gadget:pin', 4],
      ['test:gadget:tack', 4],
      ['test:gadget:nail', 3],
      ['test:gadget:gear', 4],
      ['test:gadget:axle', 4],
    ]);
  });

  it.each([
    ['text before the title', ['Loose.'], 1, 'starts with "# Title"'],
    ['an empty file', [''], 1, 'starts with "# Title"'],
    ['a second title', ['# Gadgets', 'a', '# More'], 3, 'only one "#" title'],
    ['a section without id', ['# Gadgets', '## Cogs'], 2, 'a section is "## Title {#id}"'],
    ['a section id that is no slug', ['# Gadgets', '## Cogs {#Big Cogs}'], 2, 'is not a section id'],
    ['a section id used twice', ['# G', '## A {#a}', 'x', '## B {#a}', 'y'], 4, 'is there twice'],
    ['an id on a deeper heading', ['# G', '### Cogs {#cogs}'], 2, 'only a "##" section has an id'],
    ['an indented heading', ['# G', '  ### Cogs'], 2, 'starts in the first column'],
    ['an unknown directive', ['# G', '{{entrie test:gadget:cog}}'], 2, 'a directive is'],
    ['a directive inside a line', ['# G', 'See {{text test:gadget:cog}}.'], 2, 'a directive is'],
    ['a directive with a broken id', ['# G', '{{text cog}}'], 2, 'a directive is'],
    ['a directive without its end', ['# G', '{{text test:gadget:cog'], 2, 'a directive is'],
    ['a section without text', ['# G', '## A {#a}', '', '## B {#b}', 'x'], 2, 'section "a" has no text'],
    ['a chapter without text', ['# G', ''], 1, 'has no text'],
  ])('stops at %s and names file and line', (_, lines, line, message) => {
    expect(() => parse(...lines)).toThrow(`srd/book/en/01-gadgets.md:${line}: `);
    expect(() => parse(...lines)).toThrow(message);
  });
});
