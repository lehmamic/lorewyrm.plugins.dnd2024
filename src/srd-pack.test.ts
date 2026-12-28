import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack, Entry, PluginManifest, PluginPack } from '@lorewyrm/plugin-api';

import { withDisplayData } from '../tools/compendium/display-data';
import { withItemFacts } from '../tools/compendium/item-facts';
import { withRelationData } from '../tools/compendium/relation-data';

const root = join(import.meta.dirname, '..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
const srdPack = read<ContentPack>('dist/compendium/dnd-2024-srd/pack.json');
const pluginPack = read<PluginPack>('dist/pack.json');
const maintained = readdirSync(join(root, 'srd/entries'))
  .sort()
  .flatMap((file) => read<Entry[]>(`srd/entries/${file}`));
const withoutSources = (entries: Entry[]) => entries.map(({ sources: _, ...entry }) => entry);

describe('the SRD pack of the built plugin', () => {
  it('holds every maintained entry, with the data derived from it', () => {
    expect(maintained).not.toEqual([]);
    const built = withRelationData(
      withItemFacts(maintained).map((entry) => withDisplayData(entry, pluginPack.loot!.entryTypes)),
    );

    expect(withoutSources(srdPack.entries)).toEqual(withoutSources(built));
  });

  it('names the SRD as the only source of every entry', () => {
    const others = srdPack.entries.filter(
      ({ sources }) => sources?.length !== 1 || sources[0]!.source !== 'srd-5-2-1',
    );

    expect(others.map(({ id }) => id)).toEqual([]);
  });

  it('has the version of the plugin and the attribution of the SRD', () => {
    const name = { en: 'SRD 5.2.1', de: 'SRD 5.2.1' };

    expect(srdPack.manifest).toEqual({
      id: 'dnd-2024-srd',
      system: 'dnd-2024',
      version: read<PluginManifest>('manifest.json').version,
      schemaVersion: 1,
      name,
      originalLanguage: 'en',
      languages: ['en', 'de'],
      sources: [
        { id: 'srd-5-2-1', kind: 'srd', name, license: 'CC-BY-4.0', attribution: pluginPack.attribution!.en },
      ],
    });
  });

  it('names only entries that it holds in every relationship between entries', () => {
    const referring = pluginPack.facets!.filter(({ entryType }) => entryType);
    const missing = referring.flatMap(({ type, key, entryType }) => {
      const known = new Set(
        srdPack.entries
          .filter((entry) => entry.type === entryType)
          .flatMap(({ id }) => [id, id.slice(id.lastIndexOf(':') + 1)]),
      );
      const named = srdPack.entries
        .filter((entry) => entry.type === type)
        .flatMap(({ data }) => [data?.[key] ?? []].flat());
      expect(named, `${type}.${key}`).not.toEqual([]);
      return named.filter((value) => !known.has(String(value))).map((value) => `${type}.${key} ${String(value)}`);
    });

    expect(missing).toEqual([]);
  });

  it('leaves the category line of spells and feats to the book', () => {
    const lineOf = (entries: Entry[]) =>
      entries
        .filter(({ type }) => type === 'spell' || type === 'feat')
        .flatMap(({ id, description }) =>
          Object.values(description!).flatMap((text) => (/^\*[^*\n]+\*\n/.test(text) ? [{ id, text }] : [])),
        );
    const book = JSON.stringify(srdPack.books);
    const lines = lineOf(maintained).map(({ text }) => JSON.stringify(text.split('\n')[0]).slice(1, -1));

    expect(lines).not.toEqual([]);
    expect(lineOf(srdPack.entries)).toEqual([]);
    expect(lines.filter((line) => !book.includes(line))).toEqual([]);
  });

  it('leaves no entry in the pack of the plugin', () => {
    expect(pluginPack.entries).toEqual([]);
  });
});
