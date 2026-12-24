import { basename } from 'node:path';

import type { BookContent, BookSection, Entry, EntryId, Slug } from '@lorewyrm/plugin-api';

import { createLinker, sectionTargets } from './book-links.ts';
import type { Aliases } from './book-links.ts';
import { failAt } from './book-source.ts';
import type { Block, BookLocale, SourceChapter, SourceSection } from './book-source.ts';

type BookInput = {
  source: Slug;
  chapters: Record<BookLocale, readonly SourceChapter[]>;
  entries: readonly Entry[];
  aliases: Aliases;
};

type Chunk = { markdown: string; entry?: EntryId };
type DraftSection = { id: Slug; title: Record<BookLocale, string>; chunks: Record<BookLocale, Chunk[]> };
type DraftChapter = { id: Slug; title: Record<BookLocale, string>; sections: DraftSection[] };

type Place = { file: string; line: number };

type Edition = {
  locale: BookLocale;
  entries: ReadonlyMap<EntryId, Entry>;
  listed: Map<EntryId, Place>;
};

const heading = /^#{1,6}(?=\s|$)/gm;
const deepest = 6;

function moveBelow(markdown: string, top: number, { file, line }: Place): string {
  const levels = (markdown.match(heading) ?? []).map((marks) => marks.length);
  if (!levels.length) return markdown;
  const offset = top - Math.min(...levels);
  if (Math.max(...levels) + offset > deepest) failAt(file, line, `a heading would be deeper than level ${deepest}`);
  return markdown.replace(heading, (marks) => '#'.repeat(marks.length + offset));
}

function liftHeadings(markdown: string): string {
  return markdown.replace(/^#(?=#{2,5}(?:\s|$))/gm, '');
}

function blockText(block: Block, file: string, { locale, entries, listed }: Edition): string {
  if (block.kind === 'markdown') return liftHeadings(block.text);

  const { id, line, level } = block;
  const entry = entries.get(id) ?? failAt(file, line, `there is no entry "${id}"`);
  const first = listed.get(id);
  if (first) failAt(file, line, `"${id}" is already in the book at ${first.file}:${first.line}`);
  listed.set(id, { file, line });
  const description =
    entry.description?.[locale]?.trim() || failAt(file, line, `"${id}" has no description in ${locale}`);

  if (block.kind === 'text') return moveBelow(description, level, { file, line });

  const name = entry.name[locale] || failAt(file, line, `"${id}" has no name in ${locale}`);
  if (level > deepest) failAt(file, line, `a heading would be deeper than level ${deepest}`);
  return `${'#'.repeat(level)} ${name}\n\n${moveBelow(description, level + 1, { file, line })}`;
}

function sectionChunks(section: SourceSection, file: string, edition: Edition): Chunk[] {
  return section.blocks.map((block) => ({
    markdown: blockText(block, file, edition),
    ...(block.kind !== 'markdown' && { entry: block.id }),
  }));
}

function pairSections(en: SourceChapter, de: SourceChapter): [SourceSection, SourceSection][] {
  for (const [from, other, locale] of [
    [en, de, 'de'],
    [de, en, 'en'],
  ] as const) {
    const lonely = from.sections.find((section) => !other.sections.some(({ id }) => id === section.id));
    if (lonely) failAt(from.file, lonely.line, `section "${lonely.id}" is missing in ${locale}`);
  }
  return en.sections.map((section, index) => {
    const german = de.sections[index]!;
    if (german.id !== section.id) {
      failAt(de.file, german.line, `section "${german.id}" stands where the English file has "${section.id}"`);
    }
    return [section, german];
  });
}

function pairChapters(en: readonly SourceChapter[], de: readonly SourceChapter[]): [SourceChapter, SourceChapter][] {
  for (const [from, other, locale] of [
    [en, de, 'de'],
    [de, en, 'en'],
  ] as const) {
    const lonely = from.find(({ file }) => !other.some((chapter) => basename(chapter.file) === basename(file)));
    if (lonely) failAt(lonely.file, 1, `the file is missing in ${locale}`);
  }
  return en.map((chapter, index) => {
    if (en.findIndex(({ id }) => id === chapter.id) !== index) {
      failAt(chapter.file, 1, `chapter "${chapter.id}" is there twice`);
    }
    return [chapter, de.find(({ file }) => basename(file) === basename(chapter.file))!];
  });
}

function assemble(
  source: Slug,
  chapters: readonly DraftChapter[],
  text: (chapter: DraftChapter, section: DraftSection, locale: BookLocale) => string,
): BookContent {
  return {
    source,
    chapters: chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      sections: chapter.sections.map((section): BookSection => ({
        id: section.id,
        title: section.title,
        text: { en: text(chapter, section, 'en'), de: text(chapter, section, 'de') },
      })),
    })),
  };
}

function join(chunks: readonly Chunk[]): string {
  return chunks.map(({ markdown }) => markdown).join('\n\n');
}

function linkBook(
  source: Slug,
  drafts: readonly DraftChapter[],
  entries: readonly Entry[],
  aliases: Aliases,
): BookContent {
  const unlinked = assemble(source, drafts, (_, section, locale) => join(section.chunks[locale]));
  const problems: string[] = [];
  const linkers = {
    en: createLinker({ locale: 'en', entries, aliases, sections: sectionTargets(unlinked, 'en') }),
    de: createLinker({ locale: 'de', entries, aliases, sections: sectionTargets(unlinked, 'de') }),
  };

  const book = assemble(source, drafts, (chapter, section, locale) =>
    join(
      section.chunks[locale].map(({ markdown, entry }) => {
        const linked = linkers[locale].link(markdown, { chapter: chapter.id, section: section.id, entry });
        const place = `${locale} ${chapter.id}/${section.id}${entry ? ` ${entry}` : ''}`;
        problems.push(...linked.unresolved.map((title) => `${place}: "see ${title}" leads nowhere`));
        return { markdown: linked.markdown };
      }),
    ),
  );

  for (const locale of ['en', 'de'] as const) {
    problems.push(...linkers[locale].unusedAliases().map((written) => `${locale}: the alias "${written}" is not used`));
  }
  if (problems.length) throw new Error(`book links:\n${problems.join('\n')}`);

  return book;
}

export function srdBook({ source, chapters, entries, aliases }: BookInput): BookContent {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const english: Edition = { locale: 'en', entries: byId, listed: new Map() };
  const german: Edition = { locale: 'de', entries: byId, listed: new Map() };

  const drafts = pairChapters(chapters.en, chapters.de).map(([en, de]): DraftChapter => ({
    id: en.id,
    title: { en: en.title, de: de.title },
    sections: pairSections(en, de).map(([section, translated]): DraftSection => ({
      id: section.id,
      title: { en: section.title, de: translated.title },
      chunks: {
        en: sectionChunks(section, en.file, english),
        de: sectionChunks(translated, de.file, german),
      },
    })),
  }));

  for (const [from, other] of [
    [english, german],
    [german, english],
  ] as const) {
    for (const [id, { file, line }] of from.listed) {
      if (!other.listed.has(id)) failAt(file, line, `"${id}" is not in the book in ${other.locale}`);
    }
  }

  return linkBook(source, drafts, entries, aliases);
}
