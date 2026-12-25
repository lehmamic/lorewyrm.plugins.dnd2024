import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { Entry, PluginPack } from '@lorewyrm/plugin-api';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown;
const pack = read('../pack.json') as PluginPack;
const spells = read('../srd/entries/spell.json') as Entry[];
const monsters = read('../srd/entries/monster.json') as Entry[];

const labelsOf = (type: string, key: string) =>
  pack.facets!.find((facet) => facet.type === type && facet.key === key)!.values!;
const valuesOf = (entries: Entry[], key: string) => [...new Set(entries.map(({ data }) => String(data?.[key])))];

describe('the facets of the compendium', () => {
  it('cover the level and school of spells and the challenge rating of monsters', () => {
    expect(pack.facets!.map(({ type, key }) => `${type}.${key}`)).toEqual([
      'spell.level',
      'spell.school',
      'monster.cr',
    ]);
  });

  it.each(['level', 'school'])('label exactly the values of the srd for the %s of a spell', (key) => {
    expect(valuesOf(spells, key).sort()).toEqual(Object.keys(labelsOf('spell', key)).sort());
  });

  it('find a number as challenge rating in every monster and label exactly the fractions', () => {
    const ratings = valuesOf(monsters, 'cr');

    expect(ratings.filter((rating) => !Number.isFinite(Number(rating)))).toEqual([]);
    expect(ratings.filter((rating) => rating.includes('.')).sort()).toEqual(
      Object.keys(labelsOf('monster', 'cr')).sort(),
    );
  });
});
