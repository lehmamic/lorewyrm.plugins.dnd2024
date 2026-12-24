import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { type Entry, type PluginPack, rarityOf } from '@lorewyrm/plugin-api';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown;
const pack = read('../pack.json') as PluginPack;
const magicItems = read('../srd/entries/magic-item.json') as Entry[];

const levelOf = (rarity: string | string[]) => rarityOf(pack, { data: { rarity } })?.level ?? null;

describe('the rarity of magic items', () => {
  it.each([
    ['common', 1],
    ['uncommon', 2],
    ['rare', 3],
    ['very-rare', 4],
    ['legendary', 5],
    ['artifact', 6],
    ['rarity-varies', null],
  ])('maps %s to %s', (rarity, level) => {
    expect(levelOf(rarity)).toBe(level);
  });

  it('takes the lowest level of a list', () => {
    expect(levelOf(['legendary', 'rare', 'very-rare'])).toBe(3);
  });

  it('knows every rarity of the srd', () => {
    const unknown = magicItems.filter((item) => !rarityOf(pack, item) && item.data?.rarity !== 'rarity-varies');

    expect(unknown.map(({ id }) => id)).toEqual([]);
  });
});
