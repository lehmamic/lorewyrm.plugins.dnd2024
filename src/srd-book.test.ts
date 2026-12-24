import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack } from '@lorewyrm/plugin-api';

const root = join(import.meta.dirname, '..');
const srdPack = JSON.parse(readFileSync(join(root, 'dist/compendium/dnd-2024-srd/pack.json'), 'utf8')) as ContentPack;
const books = srdPack.books ?? [];
const chapters = books.flatMap((book) => book.chapters);
const sections = chapters.flatMap((chapter) =>
  chapter.sections.map((section) => ({ ...section, path: `${chapter.id}/${section.id}` })),
);
const texts = sections.flatMap(({ path, text }) =>
  Object.entries(text).map(([locale, markdown]) => ({ path: `${path} (${locale})`, markdown })),
);
const textsWith = (pattern: RegExp) => texts.filter(({ markdown }) => pattern.test(markdown)).map(({ path }) => path);

describe('the book of the built SRD pack', () => {
  it('is the only book and belongs to the SRD', () => {
    expect(books.map(({ source }) => source)).toEqual(['srd-5-2-1']);
  });

  it('has the chapters of the SRD in the order of the PDF', () => {
    expect(chapters.map(({ id, title }) => ({ id, ...title }))).toEqual([
      { id: 'legal-information', en: 'Legal Information', de: 'Rechtliche Informationen' },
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
});
