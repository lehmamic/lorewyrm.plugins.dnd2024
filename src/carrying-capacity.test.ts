import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';

const strong = { str: 17, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };

function glassSpecies(data: Entry['data']): Entry {
  return { id: 'dnd-2024:species:glass-folk', type: 'species', name: { en: 'Glass Folk' }, data };
}

function capacityOf(species: string | Entry | undefined, overrides: Partial<CharacterDraft> = {}): number {
  const extra = typeof species === 'object' ? [species] : [];
  const id = typeof species === 'object' ? species.id : species && `dnd-2024:species:${species}`;
  const entries = [{ id: 'dnd-2024:class:fighter' }, ...(id ? [{ id }] : [])];
  return deriveStats(fighter({ values: strong, entries, ...overrides }), testHost({ extra })).values.carryingCapacity!;
}

const larger = (steps: unknown, rest: object = {}) => ({ valueRules: [{ kind: 'carrying-size', steps, ...rest }] });

describe('the carrying capacity', () => {
  it.each([
    { species: 'orc', pounds: 255 },
    { species: 'halfling', pounds: 255 },
    { species: 'goliath', pounds: 510 },
    { species: undefined, pounds: 255 },
  ])('of Strength 17 is $pounds lb. for the species $species', ({ species, pounds }) => {
    expect(capacityOf(species)).toBe(pounds);
  });

  it.each([
    { size: 'tiny', pounds: 127 },
    { size: 'small', pounds: 255 },
    { size: 'medium', pounds: 255 },
    { size: 'large', pounds: 510 },
    { size: 'huge', pounds: 1020 },
    { size: 'gargantuan', pounds: 2040 },
    { size: ['small', 'medium'], pounds: 255 },
    { size: 'glassy', pounds: 255 },
  ])('of Strength 17 is $pounds lb. in size $size', ({ size, pounds }) => {
    expect(capacityOf(glassSpecies({ size }))).toBe(pounds);
  });

  it.each([
    { size: 'tiny', pounds: 255 },
    { size: 'small', pounds: 255 },
    { size: 'medium', pounds: 510 },
    { size: 'gargantuan', pounds: 2040 },
  ])('counts a creature of size $size as one size larger with a rule', ({ size, pounds }) => {
    expect(capacityOf(glassSpecies({ size, ...larger(1) }))).toBe(pounds);
  });

  it.each([
    { level: 2, pounds: 255 },
    { level: 3, pounds: 510 },
  ])('is $pounds lb. at level $level with a rule from level 3', ({ level, pounds }) => {
    expect(capacityOf(glassSpecies({ size: 'medium', ...larger(1, { from: 3 }) }), { level })).toBe(pounds);
  });

  it.each([0, -1, 1.5, '1', undefined])('ignores a rule with %s steps', (steps) => {
    expect(capacityOf(glassSpecies({ size: 'medium', ...larger(steps) }))).toBe(255);
  });

  it('follows a changed Strength, a bonus, and a value of its own', () => {
    const bonus = {
      valueRules: [{ kind: 'bonus', targets: ['carryingCapacity'], amount: { value: 'proficiencyBonus' } }],
    };

    expect(capacityOf('orc', { play: { overrides: { str: 10 } } })).toBe(150);
    expect(capacityOf(glassSpecies({ size: 'medium', ...bonus }))).toBe(257);
    expect(capacityOf('orc', { play: { overrides: { carryingCapacity: 99 } } })).toBe(99);
  });
});
