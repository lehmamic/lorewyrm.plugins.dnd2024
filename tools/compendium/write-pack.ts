import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
  BookContent,
  ContentPack,
  ContentPackManifest,
  Entry,
  PluginManifest,
  PluginPack,
} from '@lorewyrm/plugin-api';

import { srdBook } from './book.ts';
import { parseAliases } from './book-links.ts';
import { parseChapter } from './book-source.ts';
import { checkData } from './check-data.ts';
import type { BookLocale, SourceChapter } from './book-source.ts';
import { withDisplayData } from './display-data.ts';
import { withItemFacts } from './item-facts.ts';
import { withRelationData } from './relation-data.ts';

type PackInput = {
  version: ContentPackManifest['version'];
  attribution: string;
  itemTypes: readonly string[];
  entries: readonly Entry[];
  books: BookContent[];
};

const root = join(import.meta.dirname, '../..');
const srd = 'srd-5-2-1';
const name = { en: 'SRD 5.2.1', de: 'SRD 5.2.1' };

function compendiumPack({ version, attribution, itemTypes, entries, books }: PackInput): ContentPack {
  return {
    manifest: {
      id: 'dnd-2024-srd',
      system: 'dnd-2024',
      version,
      schemaVersion: 1,
      name,
      originalLanguage: 'en',
      languages: ['en', 'de'],
      sources: [{ id: srd, kind: 'srd', name, license: 'CC-BY-4.0', attribution }],
    },
    entries: withRelationData(withItemFacts(entries).map((entry) => withDisplayData(entry, itemTypes))).map((entry) => ({
      sources: [{ source: srd }],
      ...entry,
    })),
    books,
  };
}

function read<T>(path: string): T {
  return JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
}

function chapters(locale: BookLocale): SourceChapter[] {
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

const entries = readdirSync(join(root, 'srd/entries'))
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap((file) => read<Entry[]>(`srd/entries/${file}`));

const { attribution, loot } = read<PluginPack>('pack.json');

const pack = compendiumPack({
  version: read<PluginManifest>('manifest.json').version,
  attribution: attribution!.en,
  itemTypes: loot!.entryTypes,
  entries,
  books: [
    srdBook({
      source: srd,
      chapters: { en: chapters('en'), de: chapters('de') },
      entries,
      aliases: parseAliases(read('srd/book/aliases.json')),
    }),
  ],
});

checkData(pack.entries, read('schema/data.schema.json'));

const folder = join(root, 'compendium', pack.manifest.id);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, 'pack.json'), `${JSON.stringify(pack)}\n`);
