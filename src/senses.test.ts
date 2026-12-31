import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';

function widening(slug: string, amount: number, mode: 'add' | 'set'): Entry {
  return {
    id: `dnd-2024:feature:glass-${slug}`,
    type: 'feature',
    name: { en: `Glass ${slug}` },
    grants: [{ type: 'value', target: 'senses.darkvision', amount, mode }],
  };
}

const invented = [widening('short', 30, 'set'), widening('long', 90, 'set'), widening('lens', 60, 'add')];

function sensesOf(ids: string[], rest: Partial<CharacterDraft> = {}) {
  const entries = [{ id: 'dnd-2024:class:fighter' }, ...ids.map((local) => ({ id: `dnd-2024:${local}` }))];
  const { values } = deriveStats(fighter({ entries, ...rest }), testHost({ extra: invented }));
  return Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('senses.')));
}

describe('the ranges of senses', () => {
  it('has none without a special sense', () => {
    expect(sensesOf(['species:human'])).toEqual({});
  });

  it('has the range of the species', () => {
    expect(sensesOf(['species:elf'])).toEqual({ 'senses.darkvision': 60 });
  });

  it('takes the longer range of the Drow', () => {
    const lineage = { 'dnd-2024:species:elf#lineage': { options: ['drow'] } };

    expect(sensesOf(['species:elf'], { choices: lineage })).toEqual({ 'senses.darkvision': 120 });
  });

  it.each([
    ['feature:warlock-witch-sight', 'feat:boon-of-truesight'],
    ['feat:boon-of-truesight', 'feature:warlock-witch-sight'],
  ])('takes the longest Truesight of %s and %s', (first, second) => {
    expect(sensesOf([first, second])).toEqual({ 'senses.truesight': 60 });
  });

  it.each([
    ['lens', 'short', 'long'],
    ['long', 'short', 'lens'],
    ['short', 'lens', 'long'],
  ])('adds to the longest range in the order %s, %s, %s', (...slugs) => {
    expect(sensesOf(slugs.map((slug) => `feature:glass-${slug}`))).toEqual({ 'senses.darkvision': 150 });
  });

  it('keeps a change by hand', () => {
    const play = { overrides: { 'senses.darkvision': 45 } };

    expect(sensesOf(['feature:glass-long', 'feature:glass-lens'], { play })).toEqual({ 'senses.darkvision': 45 });
  });
});

describe('Devil’s Sight', () => {
  it('stands beside Darkvision', () => {
    expect(sensesOf(['species:elf', 'feature:warlock-devils-sight'])).toEqual({
      'senses.darkvision': 60,
      'senses.devilsSight': 120,
    });
  });
});
