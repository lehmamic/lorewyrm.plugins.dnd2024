import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseChapter } from './book-source.ts';
import type { BookLocale, SourceChapter } from './book-source.ts';

const root = join(import.meta.dirname, '../..');

export function chapters(locale: BookLocale): SourceChapter[] {
  const folder = `srd/book/${locale}`;
  return readdirSync(join(root, folder))
    .filter((file) => !file.startsWith('.'))
    .sort()
    .map((file) => {
      const path = `${folder}/${file}`;
      const id = /^\d{2}-(.+)\.md$/.exec(file)?.[1];
      if (!id) throw new Error(`${path}:1: a chapter file is named <nn>-<chapter>.md`);
      return parseChapter({ id, file: path, markdown: readFileSync(join(root, path), 'utf8') });
    });
}
