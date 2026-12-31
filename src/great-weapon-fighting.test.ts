import { describe, expect, it } from 'vitest';

import type { CharacterDraft, DamageRoll, Entry, Roll } from '@lorewyrm/plugin-api';

import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const style = 'dnd-2024:feat:great-weapon-fighting';

const fighter = (weapons: string[], owned = ['feat:great-weapon-fighting']): Armored => ({
  classId: 'fighter',
  abilities: { str: 16, dex: 14 },
  weapons,
  owned,
});

function marks(character: Armored, actionId: string, extra: Entry[] = []) {
  const draft = armored(character);
  const entries = [...draft.entries, ...extra.map(({ id }) => ({ id, as: 'equipped' }))];
  const { actions } = deriveStats({ ...draft, entries }, testHost({ extra }));
  const found = actions!.find(({ id }) => id === actionId)!.marks ?? [];
  return found.map((mark) => ('entry' in mark ? mark.entry : undefined));
}

function rolled(character: CharacterDraft, weapon: string, seed: number, data: Entry[] = []) {
  const roll = {
    id: 'damage',
    type: 'damage',
    dice: '2d6',
    stat: 'str',
    damageType: 'slashing',
    data: { weapon: `dnd-2024:weapon:${weapon}` },
  } as Roll & DamageRoll;
  return resolveRoll({ roll, character }, testHost({ seed, extra: data }));
}

const lowSeed = Array.from({ length: 200 }, (_, index) => index + 1).find((seed) =>
  rolled(armored(fighter([], [])), 'greatsword', seed).dice.every(({ value }) => value < 3),
)!;

describe('Great Weapon Fighting', () => {
  it.each(['greatsword', 'longsword', 'greatclub', 'quarterstaff'])('marks the row of a %s', (weapon) => {
    expect(marks(fighter([weapon]), weapon)).toContain(style);
  });

  it.each(['shortsword', 'longbow', 'light-crossbow', 'mace'])('does not mark the row of a %s', (weapon) => {
    expect(marks(fighter([weapon]), weapon)).not.toContain(style);
  });

  it('does not mark the row without the feat', () => {
    expect(marks(fighter(['greatsword'], []), 'greatsword')).not.toContain(style);
  });

  it.each([
    ['longsword', false],
    ['greatsword', true],
  ])('marks the extra attack only when the %s needs both hands: %s', (weapon, isMarked) => {
    const secondWeapon: Entry = {
      id: 'demo:magic-item:glass-sheath',
      type: 'magic-item',
      name: { en: 'Glass Sheath' },
      data: { valueRules: [{ kind: 'second-weapon' }] },
    };
    const character = fighter(['dagger', weapon]);

    expect(marks(character, weapon, [secondWeapon])).toContain(style);
    expect(marks(character, `${weapon}-extra-attack`, [secondWeapon]).includes(style)).toBe(isMarked);
  });

  it('counts a 1 or 2 on the damage dice of a Two-Handed weapon as 3', () => {
    const result = rolled(armored(fighter(['greatsword'])), 'greatsword', lowSeed);

    expect(result.dice.every(({ value }) => value < 3)).toBe(true);
    expect(result.total).toBe(3 + 3 + 3);
  });

  it.each([
    ['a Versatile weapon, whose grip a single roll does not know', 'longsword', ['feat:great-weapon-fighting']],
    ['a weapon without the feat', 'greatsword', []],
  ])('keeps the dice of %s', (_, weapon, owned) => {
    const result = rolled(armored(fighter([weapon], owned)), weapon, lowSeed);

    expect(result.total).toBe(result.dice.reduce((total, { value }) => total + value, 3));
  });

  it.each([1, 2.5, '3'])('ignores a rule with the smallest die %s', (minimumDie) => {
    const charm: Entry = {
      id: 'demo:magic-item:glass-charm',
      type: 'magic-item',
      name: { en: 'Glass Charm' },
      data: {
        valueRules: [{ kind: 'weapon', weapons: ['dnd-2024:weapon:greatsword'], minimumDie }],
      },
    };
    const character = armored(fighter(['greatsword'], []));
    const equipped = { ...character, entries: [...character.entries, { id: charm.id, as: 'equipped' }] };
    const result = rolled(equipped, 'greatsword', lowSeed, [charm]);

    expect(result.total).toBe(result.dice.reduce((total, { value }) => total + value, 3));
    expect(deriveStats(equipped, testHost({ extra: [charm] })).actions!.find(({ id }) => id === 'greatsword')!.marks ?? [])
      .not.toContainEqual(expect.objectContaining({ entry: charm.id }));
  });
});
