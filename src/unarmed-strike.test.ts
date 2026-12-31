import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';
import { unarmedAttacks, unarmedSave } from './unarmed-strike';
import { buildSheet } from './stats';

const kicks: Entry = {
  id: 'dnd-2024:feature:glass-kicks',
  type: 'feature',
  name: { en: 'Glass Kicks' },
  data: {
    actions: [{ id: 'kick', group: 'bonus-action', strike: 'attack', text: { en: 'A glass kick.' } }],
    armorRules: [{ kind: 'feature', while: { armor: ['none'], shield: false } }],
  },
};

const monk: Armored = { classId: 'monk', abilities: { str: 12, dex: 16 } };
const kicking: Armored = { ...monk, owned: ['feature:glass-kicks'] };

function strikeOf(character: Armored, rollId = 'unarmed-strike') {
  const sheet = sheetOf(character, [kicks]);
  const attack = sheet.roll(rollId);
  const save = sheet.roll('unarmed-strike-save');
  return { dice: attack.dice, damage: attack.damage![0]!.text, difficulty: save.difficulty };
}

function definitions(character: Armored) {
  const sheet = buildSheet(armored(character), testHost({ extra: [kicks] }));
  return { attacks: unarmedAttacks(sheet), save: unarmedSave(sheet) };
}

describe('Unarmed Strike', () => {
  it('attacks with Strength and the Proficiency Bonus and does 1 plus the modifier', () => {
    const fighter: Armored = { classId: 'fighter', abilities: { str: 16 } };
    const sheet = sheetOf(fighter);

    expect(sheet.roll('unarmed-strike')).toMatchObject({
      type: 'attack',
      label: 'Unarmed Strike',
      stat: 'STR',
      text: '1d20+5',
      damage: [{ text: '4 bludgeoning', dice: '1d1+3', modifier: 3 }],
    });
    expect(sheet.roll('unarmed-strike-save')).toMatchObject({
      type: 'save',
      difficulty: 13,
      text: 'DC 13 STR or DEX',
    });
    expect(sheet.roll('unarmed-strike').entry).toBeUndefined();
    expect(sheet.roll('bonus-unarmed-strike')).toBeUndefined();
  });

  it('is described in German', () => {
    const rolls = describeRolls(
      { character: armored({ classId: 'fighter', abilities: { str: 16 } }) },
      testHost({ locale: 'de' }),
    );

    expect(rolls.find(({ id }) => id === 'unarmed-strike-save')).toMatchObject({
      label: 'Packen oder Stoßen',
      text: 'SG 13 STÄ oder GES',
    });
  });

  it.each([
    { level: 1, die: 6 },
    { level: 5, die: 8 },
    { level: 11, die: 10 },
    { level: 17, die: 12 },
  ])('uses Dexterity and 1d$die for a monk of level $level', ({ level, die }) => {
    const bonus = 2 + Math.floor((level - 1) / 4);

    expect(strikeOf({ ...monk, level })).toEqual({
      dice: `1d20+${3 + bonus}`,
      damage: `1d${die}+3 bludgeoning`,
      difficulty: 8 + 3 + bonus,
    });
  });

  it.each([
    { worn: 'armor', wear: ['leather'] },
    { worn: 'a shield', wear: ['shield'] },
    { worn: 'armor and a shield', wear: ['leather', 'shield'] },
  ])('falls back to Strength without a die with $worn, and the bonus strike is not possible', ({ wear }) => {
    const expected = { damage: '2 bludgeoning', difficulty: 11 };

    expect(strikeOf({ ...kicking, wear })).toMatchObject(expected);
    const bonus = sheetOf({ ...kicking, wear }, [kicks]).roll('bonus-unarmed-strike');
    expect(bonus.modifier).toBe(3);
    expect(bonus.circumstance!.tone).toBe('impossible');
    expect(bonus.circumstance!.reason).toContain('only without armor and shield');
  });

  it('gives the bonus strike again once armor and shield are off', () => {
    const bonus = sheetOf(kicking, [kicks]).roll('bonus-unarmed-strike');

    expect(strikeOf(kicking, 'bonus-unarmed-strike')).toEqual({
      dice: '1d20+5',
      damage: '1d6+3 bludgeoning',
      difficulty: 13,
    });
    expect(bonus.circumstance).toBeUndefined();
  });

  it('never does negative damage', () => {
    const weak: Armored = { classId: 'wizard', abilities: { str: 6 } };

    expect(strikeOf(weak).damage).toBe('0 bludgeoning');
  });

  it('gives damage without a die as dice that the host can roll', () => {
    const [damage] = sheetOf({ classId: 'fighter' }).roll('unarmed-strike').damage!;

    expect(damage).toMatchObject({ text: '3 bludgeoning', modifier: 2 });
    expect(testHost().dice.roll(damage!.dice!).total).toBe(3);
  });

  it.each([
    { wear: ['leather'], tone: undefined },
    { wear: ['leather', 'shield'], tone: 'impossible' },
  ])('needs only one source of the bonus strike whose conditions are met, wearing $wear', ({ wear, tone }) => {
    const shieldless: Entry = {
      ...kicks,
      id: 'dnd-2024:feature:glass-elbows',
      data: { ...kicks.data, armorRules: [{ kind: 'feature', while: { shield: false } }] },
    };
    const character: Armored = {
      classId: 'fighter',
      wear,
      owned: ['feature:glass-kicks', 'feature:glass-elbows'],
    };

    const { circumstance } = sheetOf(character, [kicks, shieldless]).roll('bonus-unarmed-strike');

    expect(circumstance?.tone).toBe(tone);
    expect(circumstance?.reason).toBe(tone && 'only without armor and shield');
  });

  it('resolves with the numbers that it is described with', () => {
    for (const character of [kicking, { ...monk, level: 11 }, { classId: 'fighter' }]) {
      const described = sheetOf(character, [kicks]);
      const { attacks, save } = definitions(character);
      for (const attack of attacks) {
        const roll = described.roll(attack.id);
        const damage = { ...attack.damage![0]!, id: 'damage' };

        const hit = resolveWith(character, attack);
        const harm = resolveWith(character, damage);
        const sides = Number(/d(\d+)/.exec(roll.damage![0]!.dice!)![1]);
        const rolled = harm.dice[0]?.value ?? 1;

        expect(hit.total).toBe(hit.details!.natural! as number + roll.modifier!);
        expect(harm.dice.map((die) => die.sides)).toEqual(sides > 1 ? [sides] : []);
        expect(harm.total).toBe(rolled + roll.damage![0]!.modifier!);
      }
      expect(described.roll(save.id).difficulty).toBe(save.difficulty);
    }
  });

  it('cannot resolve the bonus strike in armor', () => {
    const character = { ...kicking, wear: ['leather'] };
    const bonus = definitions(character).attacks.find(({ id }) => id === 'bonus-unarmed-strike')!;

    expect(resolveWith(character, bonus).total).toBeNull();
  });

  it.each([
    { name: 'the 1 of a strike without a die', character: { classId: 'fighter' }, sides: [] },
    { name: 'the die of a monk', character: monk, sides: [6, 6] },
  ])('counts $name correctly on a critical hit', ({ character, sides }) => {
    const damage = { ...definitions(character).attacks[0]!.damage![0]!, id: 'damage' };

    const result = resolveWith(character, damage, { critical: true });

    expect(result.dice.map((die) => die.sides)).toEqual(sides);
  });

  it('does not double the 1 of a strike without a die on a critical hit', () => {
    const character = { classId: 'fighter' };
    const damage = { ...definitions(character).attacks[0]!.damage![0]!, id: 'damage' };

    expect(resolveWith(character, damage, { critical: true }).total).toBe(resolveWith(character, damage).total);
  });

  function resolveWith(character: Armored, roll: Roll, options?: Record<string, boolean>) {
    const request = { roll, character: armored(character), ...(options ? { options } : {}) };
    return resolveRoll(request, testHost({ extra: [kicks] }));
  }
});
