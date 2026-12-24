import type { EntryId, Slug } from '@lorewyrm/plugin-api';

export type BookLocale = 'en' | 'de';

export type Block =
  | { kind: 'markdown'; text: string }
  | { kind: 'entry' | 'text'; id: EntryId; line: number; level: number };

export type SourceSection = { id: Slug; title: string; line: number; blocks: Block[] };
export type SourceChapter = { id: Slug; file: string; title: string; sections: SourceSection[] };

const slug = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/;
const entryId = /^(?=.{1,200}$)[a-z0-9]+(-[a-z0-9]+)*(:[a-z0-9]+(-[a-z0-9]+)*){2}$/;
const sectionLevel = 2;

export function failAt(file: string, line: number, message: string): never {
  throw new Error(`${file}:${line}: ${message}`);
}

export function parseChapter({ id, file, markdown }: { id: Slug; file: string; markdown: string }): SourceChapter {
  if (!slug.test(id)) failAt(file, 1, `"${id}" is not a chapter id`);

  let title: string | undefined;
  let level = sectionLevel;
  let entryLevel = sectionLevel;
  let belowHeading = false;
  let pending: string[] = [];
  const sections: SourceSection[] = [];

  const flush = () => {
    const text = pending.join('\n').replace(/^\s*\n/, '').trimEnd();
    if (text) sections.at(-1)!.blocks.push({ kind: 'markdown', text });
    pending = [];
  };

  for (const [index, source] of markdown.split(/\r?\n/).entries()) {
    const line = index + 1;

    if (title === undefined) {
      if (!source.trim()) continue;
      title = /^# (.*\S)\s*$/.exec(source)?.[1] ?? failAt(file, line, 'a chapter starts with "# Title"');
      sections.push({ id: 'introduction', title, line, blocks: [] });
      continue;
    }

    if (source.includes('{{') || source.includes('}}')) {
      const [, kind, target = ''] = /^\{\{(entry|text) ([^\s{}]+)\}\}\s*$/.exec(source) ?? [];
      if ((kind !== 'entry' && kind !== 'text') || !entryId.test(target)) {
        failAt(file, line, 'a directive is "{{entry <id>}}" or "{{text <id>}}", alone on its line');
      }
      flush();
      sections.at(-1)!.blocks.push({ kind, id: target, line, level: kind === 'text' ? level : entryLevel });
      if (kind === 'text' && belowHeading) entryLevel = level - 1;
      belowHeading = false;
      continue;
    }

    const heading = /^( {0,3})(#{1,6})(?:\s|$)/.exec(source);
    if (!heading) {
      if (source.trim()) belowHeading = false;
      pending.push(source);
      continue;
    }
    const [, indent, marks = ''] = heading;
    if (indent) failAt(file, line, 'a heading starts in the first column');
    if (marks.length === 1) failAt(file, line, 'a chapter has only one "#" title');

    if (marks.length === sectionLevel) {
      const [, name, section = ''] =
        /^## (.*\S) \{#([^}]*)\}\s*$/.exec(source) ?? failAt(file, line, 'a section is "## Title {#id}"');
      if (!slug.test(section)) failAt(file, line, `"${section}" is not a section id`);
      flush();
      const introduction = sections[0];
      if (sections.length === 1 && introduction?.id === 'introduction' && !introduction.blocks.length) sections.pop();
      if (sections.some((other) => other.id === section)) failAt(file, line, `section "${section}" is there twice`);
      sections.push({ id: section, title: name!, line, blocks: [] });
      level = sectionLevel;
      entryLevel = sectionLevel;
      belowHeading = false;
      continue;
    }

    if (source.includes('{#')) failAt(file, line, 'only a "##" section has an id');
    level = marks.length;
    entryLevel = level;
    belowHeading = true;
    pending.push(source);
  }

  if (title === undefined) failAt(file, 1, 'a chapter starts with "# Title"');
  flush();
  const empty = sections.find((section) => !section.blocks.length);
  if (empty) failAt(file, empty.line, `section "${empty.id}" has no text`);

  return { id, file, title, sections };
}
