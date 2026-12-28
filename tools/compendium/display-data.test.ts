import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { withDisplayData } from './display-data.ts';

const itemTypes = ['item'];

function entry(data?: Entry['data'], type = 'item'): Entry {
  return { id: `dnd-2024:${type}:glass-test`, type, name: { en: 'Glass Test' }, ...(data ? { data } : {}) };
}

describe('withDisplayData', () => {
  it('repeats the properties, the mastery and the two-handed damage of a weapon as flags', () => {
    const data = { properties: ['versatile'], mastery: 'sap', versatileDice: '1d10' };

    expect(withDisplayData(entry(data), itemTypes).data).toEqual({
      ...data,
      display: { properties: { versatile: true }, mastery: { sap: true }, versatileDice: { '1d10': true } },
    });
  });

  it.each([
    { dice: '2d6', key: '2d6-slashing' },
    { dice: '1d1', key: '1-slashing' },
  ])('repeats the damage $dice of a weapon as a flag', ({ dice, key }) => {
    const damage = [{ id: 'damage', type: 'damage' as const, dice, damageType: 'slashing' }];
    const weapon: Entry = { ...entry({}, 'weapon'), rolls: [{ id: 'attack', type: 'attack', stat: 'str', damage }] };

    expect(withDisplayData(weapon, itemTypes).data?.display).toEqual({ damage: { [key]: true } });
  });

  it('repeats several rarities as flags', () => {
    expect(withDisplayData(entry({ rarity: ['uncommon', 'rare'] }), itemTypes).data?.display).toEqual({
      rarities: { uncommon: true, rare: true },
    });
  });

  it('repeats a varying rarity as a flag', () => {
    expect(withDisplayData(entry({ rarity: 'rarity-varies' }), itemTypes).data?.display).toEqual({
      rarities: { 'rarity-varies': true },
    });
  });

  it('repeats the abilities that a background can raise as flags', () => {
    const choices: Entry['choices'] = [
      { id: 'raise', type: 'assign', label: { en: 'Raise' }, targets: ['str', 'wis'], patterns: [[2, 1]], mode: 'add' },
    ];

    expect(withDisplayData({ ...entry(undefined, 'background'), choices }, itemTypes).data).toEqual({
      display: { abilities: { str: true, wis: true } },
    });
  });

  it.each([
    ['one rarity', { rarity: 'rare' }],
    ['one rarity in a list', { rarity: ['rare'] }],
    ['no properties', { properties: [] }],
  ])('leaves an entry with %s as it is', (_, data) => {
    const given = entry(data);

    expect(withDisplayData(given, itemTypes)).toBe(given);
  });

  it('gives an item without data an empty object', () => {
    expect(withDisplayData(entry(), itemTypes)).toEqual(entry({}));
  });

  it('leaves an entry of another type without data as it is', () => {
    const given = entry(undefined, 'feat');

    expect(withDisplayData(given, itemTypes)).toBe(given);
  });

  it('does not change the entry that is passed in', () => {
    const given = entry({ properties: ['light'] });

    withDisplayData(given, itemTypes);

    expect(given).toEqual(entry({ properties: ['light'] }));
  });
});
