import { describe, expect, it } from 'vitest';

import type { DamageRoll, Entry } from '@lorewyrm/plugin-api';

import { damageExpression } from './expressions';
import { packEntries } from './test/pack';

const spells = packEntries.filter(({ type }) => type === 'spell');
const higherSlot = '***Using a Higher-Level Spell Slot.***';
const englishOf = ({ description }: Entry) => (description as { en: string }).en;

function damageRolls({ rolls = [] }: Entry): DamageRoll[] {
  return rolls.flatMap((roll) => (roll.type === 'attack' ? (roll.damage ?? []) : roll.type === 'damage' ? [roll] : []));
}

function atSlot(id: string, rollId: string, slotLevel: number): string {
  const spell = spells.find((entry) => entry.id === `dnd-2024:spell:${id}`)!;
  const roll = damageRolls(spell).find((found) => found.id === rollId)!;
  const { count, sides } = damageExpression(roll, { options: { slotLevel } });
  return `${count}d${sides}`;
}

describe('the damage of a spell with a higher slot', () => {
  it.each([
    ['heal', 6, { healing: ['70d1', '80d1'] }],
    ['flame-strike', 5, { fire: ['5d6', '6d6'], radiant: ['5d6', '6d6'] }],
    ['wall-of-ice', 6, { cold: ['10d6', '12d6'], 'cold-2': ['5d6', '6d6'] }],
    ['conjure-celestial', 7, { healing: ['4d12', '5d12'], radiant: ['6d12', '7d12'] }],
    ['conjure-elemental', 5, { damage: ['8d8', '9d8'], 'damage-2': ['4d8', '5d8'] }],
    ['melfs-acid-arrow', 2, { acid: ['4d4', '5d4'], 'acid-2': ['2d4', '3d4'] }],
    ['spirit-guardians', 3, { radiant: ['3d8', '4d8'], necrotic: ['3d8', '4d8'] }],
    ['wall-of-fire', 4, { fire: ['5d8', '6d8'], 'fire-2': ['5d8', '6d8'] }],
    ['wall-of-thorns', 6, { piercing: ['7d8', '8d8'], slashing: ['7d8', '8d8'] }],
    ['ice-knife', 1, { piercing: ['1d10', '1d10'], cold: ['2d6', '3d6'] }],
    ['bigbys-hand', 5, { force: ['5d8', '7d8'], bludgeoning: ['4d6', '6d6'] }],
    ['ice-storm', 4, { bludgeoning: ['2d10', '3d10'], cold: ['4d6', '4d6'] }],
    ['vitriolic-sphere', 4, { acid: ['10d4', '12d4'], 'acid-2': ['5d4', '5d4'] }],
    ['searing-smite', 1, { fire: ['1d6', '2d6'], 'fire-2': ['1d6', '2d6'] }],
  ])('grows in every roll of %s that its text names', (id, level, rolls) => {
    for (const [roll, [base, higher]] of Object.entries(rolls)) {
      expect([roll, atSlot(id, roll, level), atSlot(id, roll, level + 1)]).toEqual([roll, base, higher]);
    }
  });

  it('has the dice of the text, on as many rolls as the text says', () => {
    const problems = spells.flatMap((spell) => {
      const own = englishOf(spell).split(higherSlot)[1]?.split('\n')[0] ?? '';
      const flat = [...own.matchAll(/The healing increases by (\d+) for each/g)].map(([, amount]) => `${amount}d1`);
      const named: string[] = [...(own.match(/\d+d\d+/g) ?? []), ...flat];
      const rolls = damageRolls(spell);
      const scaled = rolls.flatMap(({ data }) => {
        const { scaling } = (data ?? {}) as { scaling?: { kind: string; dice: string; baseLevel?: number } };
        return scaling?.kind === 'slot' ? [scaling] : [];
      });
      if (rolls.length === 0) {
        return [];
      }
      const isOneOfSeveral = /\b(The (Cold|Bludgeoning) damage|The initial damage) increases/.test(own);
      const expected = named.length === 0 ? 0 : isOneOfSeveral ? 1 : rolls.length;
      const isRight =
        scaled.length === expected &&
        named.every((dice) => scaled.some((scaling) => scaling.dice === dice)) &&
        scaled.every(({ dice }) => named.includes(dice)) &&
        scaled.every(({ baseLevel }) => baseLevel === (spell.data as { level: number }).level);
      return isRight ? [] : [`${spell.id}: ${own}`];
    });

    expect(problems).toEqual([]);
  });

  it('has only dice that the text of the spell names', () => {
    const missing = spells.flatMap((spell) =>
      damageRolls(spell)
        .map(({ dice }) => /^\d+d\d+/.exec(dice)![0])
        .filter((dice) => {
          // Why: a flat amount has dice with one side, and the text of the spell names the number.
          const [, flat] = /^(\d+)d1$/.exec(dice) ?? [];
          return !englishOf(spell).includes(flat ? `${flat} Hit Points` : dice);
        })
        .map((dice) => `${spell.id} ${dice}`),
    );

    expect(missing).toEqual([]);
  });
});
