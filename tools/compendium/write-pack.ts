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
import { chapters } from './book-files.ts';
import { parseAliases } from './book-links.ts';
import { checkData } from './check-data.ts';
import { classLevels } from './class-levels.ts';
import { packEntriesOf } from './pack-entries.ts';

type PackInput = {
  version: ContentPackManifest['version'];
  attribution: string;
  entries: readonly Entry[];
  books: BookContent[];
};

const root = join(import.meta.dirname, '../..');
const srd = 'srd-5-2-1';
const name = { en: 'SRD 5.2.1', de: 'SRD 5.2.1' };

function compendiumPack({ version, attribution, entries, books }: PackInput): ContentPack {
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
    entries: entries.map((entry) => ({ sources: [{ source: srd }], ...entry })),
    books,
  };
}

function read<T>(path: string): T {
  return JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
}

const entries = readdirSync(join(root, 'srd/entries'))
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap((file) => read<Entry[]>(`srd/entries/${file}`));

const book = { en: chapters('en'), de: chapters('de') };
const { attribution, loot } = read<PluginPack>('pack.json');

const pack = compendiumPack({
  version: read<PluginManifest>('manifest.json').version,
  attribution: attribution!.en,
  entries: packEntriesOf(entries, loot!.entryTypes, classLevels(book)),
  books: [
    srdBook({
      source: srd,
      chapters: book,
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
