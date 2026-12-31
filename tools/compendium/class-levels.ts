import { type BookLocale, failAt, type SourceChapter, type SourceSection } from './book-source.ts';

type LevelRow = { level: number; features: string[] };
export type ClassLevels = ReadonlyMap<string, Record<BookLocale, LevelRow[]>>;

const classesChapter = 'classes';
const levelRow = /^\| (?<level>\d+) \| \+\d \| (?<features>[^|]+) \|/;
const none = /^[—−]$/;

function levelRows({ blocks }: SourceSection): LevelRow[] {
  return blocks
    .flatMap((block) => (block.kind === 'markdown' ? block.text.split('\n') : []))
    .flatMap((line) => {
      const { level, features } = levelRow.exec(line)?.groups ?? {};
      return level && features && !none.test(features) ? [{ level: Number(level), features: features.split(', ') }] : [];
    });
}

/** What each class gets at its levels, from the class tables of the book. The section of a class has the slug of the class. */
export function classLevels(chapters: Record<BookLocale, readonly SourceChapter[]>): ClassLevels {
  const sectionsIn = (locale: BookLocale) => {
    const chapter = chapters[locale].find(({ id }) => id === classesChapter);
    if (!chapter) throw new Error(`The book has no chapter "${classesChapter}" in "${locale}".`);
    return new Map(chapter.sections.map((section) => [section.id, { ...section, file: chapter.file }]));
  };
  const german = sectionsIn('de');
  return new Map(
    [...sectionsIn('en').values()].flatMap((section) => {
      const en = levelRows(section);
      if (!en.length) return [];
      const other = german.get(section.id);
      const de = other ? levelRows(other) : [];
      if (en.map(({ level }) => level).join() !== de.map(({ level }) => level).join()) {
        failAt(section.file, section.line, `the class table of "${section.id}" has other levels in German`);
      }
      return [[section.id, { en, de }] as const];
    }),
  );
}
