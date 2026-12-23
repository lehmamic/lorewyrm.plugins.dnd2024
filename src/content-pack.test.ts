import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type ContentPack, type Entry, type EntryFilter, matchesFilter } from '@lorewyrm/plugin-api';
import { repositoryRoot } from '@lorewyrm/plugin-api/testing/repository';

import { pack } from './test/pack';
import { ofType, playEverySubclass } from './test/play-every-subclass';

const sample = join(repositoryRoot, 'src/packages/plugin-api/fixtures/character-packs/dnd-2024-classes');
const folder = process.env.CHARACTER_OPTIONS_PACK ?? sample;
const { entries } = JSON.parse(readFileSync(join(folder, 'pack.json'), 'utf8')) as ContentPack;
const all = [...new Map([...pack.entries, ...entries].map((entry) => [entry.id, entry])).values()];

const optionTypes = ['class', 'subclass', 'background', 'species', 'feat', 'spell', 'armor', 'weapon', 'tool', 'item'];

function filtersOf(value: unknown): EntryFilter[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const { from } = value as { from?: EntryFilter };
  return [...(from ? [from] : []), ...Object.values(value).flatMap(filtersOf)];
}

function grantedIds(value: unknown): string[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const { type, entry } = value as { type?: string; entry?: string };
  return [...(type === 'entry' && entry ? [entry] : []), ...Object.values(value).flatMap(grantedIds)];
}

describe('every class of a content pack', () => {
  playEverySubclass(entries);
});

describe('every option of a content pack', () => {
  const steps = pack.workflows!.flatMap(({ steps }) => steps.flatMap(({ entries: filter }) => filter ?? []));
  const sheets = filtersOf(pack.sheet);
  const inventory = [{ types: pack.loot?.entryTypes ?? [] }];
  const filters = [...steps, ...sheets, ...inventory, ...all.flatMap(filtersOf)];
  const granted = new Set(all.flatMap(grantedIds));

  it.each(optionTypes)('offers every %s in a step or a choice', (type) => {
    const missing = ofType(entries, type).filter(
      (entry: Entry) => !granted.has(entry.id) && !filters.some((filter) => matchesFilter(entry, filter)),
    );

    expect(missing.map(({ id }) => id)).toEqual([]);
  });
});
