import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';
import { valueRulesOf } from './value-rules';

const id = (local: string) => `dnd-2024:${local}`;

const melee = [
  { category: 'simple', range: 'melee' },
  { category: 'martial', range: 'melee' },
];

const single: Entry = {
  id: id('feature:glass-duel'),
  type: 'feature',
  name: { en: 'Glass duel' },
  data: { valueRules: [{ kind: 'weapon', weapons: melee, attack: 1, damage: 2, alone: true }] },
};

const fighter = (rest: Partial<Armored>): Armored => ({
  classId: 'fighter',
  abilities: { str: 16, dex: 16 },
  owned: ['feature:glass-duel'],
  ...rest,
});

function attackOf(character: Armored, slug: string) {
  const { roll } = sheetOf(character, [single]);
  const { modifier, damage = [] } = roll(`${slug}-attack`);
  return [modifier, ...damage.map(({ dice }) => dice)];
}

describe('a weapon rule that holds only for one weapon in one hand', () => {
  it('adds to the attack and the damage of this weapon, not to its two-handed damage', () => {
    expect(attackOf(fighter({ weapons: ['longsword'] }), 'longsword')).toEqual([6, '1d8+5', '1d10+3']);
  });

  it('holds with a shield', () => {
    expect(attackOf(fighter({ weapons: ['longsword'], wear: ['shield'] }), 'longsword')[0]).toBe(6);
  });

  it('does not hold with a second weapon', () => {
    const both = fighter({ weapons: ['longsword', 'dagger'] });

    expect(attackOf(both, 'longsword')).toEqual([5, '1d8+3', '1d10+3']);
    expect(attackOf(both, 'dagger')).toEqual([5, '1d4+3']);
  });

  it('does not hold with the same weapon twice', () => {
    const row = { entry: id('weapon:handaxe'), equipped: true };
    const axes = (...quantities: number[]): CharacterDraft => ({
      ...armored(fighter({})),
      play: {
        inventory: Object.fromEntries(quantities.map((quantity, index) => [`axe-${index}`, { ...row, quantity }])),
      },
    });
    const modifierOf = (character: CharacterDraft) =>
      describeRolls({ character }, testHost({ extra: [single] })).find(({ id }) => id === 'handaxe-attack')!.modifier;

    expect([axes(1), axes(1, 1), axes(2)].map(modifierOf)).toEqual([6, 5, 5]);
  });

  it('does not hold for a weapon with the property two-handed', () => {
    expect(attackOf(fighter({ weapons: ['greatsword'] }), 'greatsword')).toEqual([5, '2d6+3']);
  });

  it('is a mark at the weapon only while it holds', () => {
    const marksOf = (weapons: string[]) =>
      deriveStats(armored(fighter({ weapons })), testHost({ extra: [single] }))
        .actions!.find(({ id }) => id === 'longsword')!
        .marks?.map((mark) => ('entry' in mark ? mark.entry : undefined)) ?? [];

    expect(marksOf(['longsword'])).toContain(single.id);
    expect(marksOf(['longsword', 'dagger'])).not.toContain(single.id);
  });
});

describe('Archery', () => {
  const archer = (weapons: string[]): Armored => ({
    classId: 'fighter',
    abilities: { str: 16, dex: 16 },
    owned: ['feat:archery'],
    weapons,
  });

  it.each([
    ['longbow', [7, '1d8+3']],
    ['longsword', [5, '1d8+3', '1d10+3']],
    ['dagger', [5, '1d4+3']],
  ])('gives +2 to the attack of ranged weapons only: %s', (slug, expected) => {
    const { modifier, damage = [] } = sheetOf(archer([slug])).roll(`${slug}-attack`);

    expect([modifier, ...damage.map(({ dice }) => dice)]).toEqual(expected);
  });
});

describe('a weapon rule that the plugin cannot read', () => {
  it.each([
    { weapons: [] },
    { weapons: [{ category: 'martial' }] },
    { weapons: melee, attack: '2' },
    { weapons: melee, alone: 'yes' },
  ])('is ignored: %j', (rule) => {
    expect(valueRulesOf({ ...single, data: { valueRules: [{ kind: 'weapon', ...rule }] } })).toEqual([]);
  });
});
