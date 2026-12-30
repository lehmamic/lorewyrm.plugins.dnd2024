import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;

const boon = (local: string, ...targets: string[]): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: `Glass ${local.split('-').at(-1)}`, de: `Glass ${local.split('-').at(-1)}` },
  data: { valueRules: [{ kind: 'bonus', targets, amount: 2 }] },
});

const fighter: Armored = { classId: 'fighter' };
const modifiersOf = (character: Armored, extra: Entry[] = []) => {
  const { roll } = sheetOf(character, extra);
  return Object.fromEntries(
    ['check-cha', 'check-str', 'initiative', 'skill-persuasion', 'save-cha'].map((key) => [key, roll(key).modifier]),
  );
};

describe('a bonus on the checks of one ability', () => {
  const extra = [boon('feature:glass-charm', 'check.cha')];
  const owner: Armored = { ...fighter, owned: ['feature:glass-charm'] };

  it('counts for the plain check and for neither skills, saves, nor Initiative', () => {
    const before = modifiersOf(fighter);

    expect(modifiersOf(owner, extra)).toEqual({ ...before, 'check-cha': before['check-cha']! + 2 });
    expect(Object.keys(sheetOf(owner, extra).values).filter((key) => key.startsWith('check.'))).toEqual([]);
  });

  it('counts for a skill that is used with this ability', () => {
    const athletics = { id: 'push', type: 'check', stat: 'cha', skill: id('skill:athletics') } as Roll;
    const modifierOf = (character: Armored) =>
      describeRolls({ character: armored(character), rolls: [athletics] }, testHost({ extra }))[0]!.modifier;

    expect(modifierOf(owner)! - modifierOf(fighter)!).toBe(2);
  });

  it('of an item is named with its ability, and check.all as one line', () => {
    const items = [boon('magic-item:glass-mask', 'check.cha'), boon('magic-item:glass-stone', 'check.all')];
    const equipped = ['magic-item:glass-mask', 'magic-item:glass-stone'];

    expect(sheetOf({ ...fighter, equipped: [equipped[0]!] }, items).texts.itemEffects).toEqual({
      en: 'Ability Checks (Charisma): +2 (Glass mask)',
      de: 'Attributswürfe (Charisma): +2 (Glass mask)',
    });
    expect(sheetOf({ ...fighter, equipped: [equipped[1]!] }, items).texts.itemEffects?.en).toBe(
      'Ability Checks: +2 (Glass stone)',
    );
    expect(modifiersOf({ ...fighter, equipped }, items)['check-cha']).toBe(4);
    expect(modifiersOf({ ...fighter, equipped }, items)['check-str']).toBe(4);
  });
});
