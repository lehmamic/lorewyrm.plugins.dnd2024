import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack, Entry, PluginManifest, PluginPack } from '@lorewyrm/plugin-api';

import { chapters } from '../tools/compendium/book-files';
import { classLevels } from '../tools/compendium/class-levels';
import { packEntriesOf } from '../tools/compendium/pack-entries';

const root = join(import.meta.dirname, '..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
const srdPack = read<ContentPack>('dist/compendium/dnd-2024-srd/pack.json');
const pluginPack = read<PluginPack>('dist/pack.json');
const maintained = readdirSync(join(root, 'srd/entries'))
  .sort()
  .flatMap((file) => read<Entry[]>(`srd/entries/${file}`));
const packEntries = srdPack.entries;
const book = { en: chapters('en'), de: chapters('de') };
const withoutSources = (entries: Entry[]) => entries.map(({ sources: _, ...entry }) => entry);

describe('the SRD pack of the built plugin', () => {
  it('holds every maintained entry, with the data derived from it', () => {
    expect(maintained).not.toEqual([]);
    const built = packEntriesOf(maintained, pluginPack.loot!.entryTypes, classLevels(book));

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
    const onlyInContentPacks = ['hazard.conditions', 'curse.conditions', 'blessing.spells', 'charm.spells'];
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
      expect(named.length === 0, `${type}.${key}`).toBe(onlyInContentPacks.includes(`${type}.${key}`));
      return named.filter((value) => !known.has(String(value))).map((value) => `${type}.${key} ${String(value)}`);
    });

    expect(missing).toEqual([]);
  });

  it('says of every class with spell slots how its levels count, and of no other', () => {
    const hasSlots = ({ progression }: Entry) =>
      !!progression?.steps.some(({ values = {} }) => Object.keys(values).some((key) => key.startsWith('spellSlots.')));
    const kindOf = ({ data }: Entry) => (data as { casterLevels?: string } | undefined)?.casterLevels;
    const found = packEntries.filter((entry) => hasSlots(entry) || kindOf(entry) !== undefined);

    expect(found.every(hasSlots)).toBe(true);
    expect(Object.fromEntries(found.map((entry) => [entry.name.en, kindOf(entry)]))).toEqual({
      Bard: 'full',
      Cleric: 'full',
      Druid: 'full',
      Paladin: 'half',
      Ranger: 'half',
      Sorcerer: 'full',
      Wizard: 'full',
    });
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
