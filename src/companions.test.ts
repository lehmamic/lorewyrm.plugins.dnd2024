import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, ContentPack } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { armored } from './test/armored';
import { testHost } from './test/characters';

const { entries } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-companions/pack.json'), 'utf8'),
) as ContentPack;

const feature = 'dnd-2024:feature:brass-lamplighter-kindled-helper';
const monster = (slug: string) => `dnd-2024:monster:${slug}`;

type Lamplighter = {
  level?: number;
  int?: number;
  helper?: string;
  wear?: string[];
  conditions?: Record<string, number>;
  overrides?: Record<string, number>;
  firstClass?: 'fighter' | 'cleric';
  locale?: string;
  packed?: ContentPack['entries'];
};

function sheetOf({ level = 3, int = 16, helper = 'brass-newt', wear, conditions, overrides, firstClass, locale, packed = entries }: Lamplighter) {
  const hero = armored({
    classId: firstClass ?? 'wizard',
    level: firstClass ? level + 1 : level,
    abilities: { int, str: 16 },
    wear,
    choices: {
      'dnd-2024:class:wizard#subclass': { entries: ['dnd-2024:subclass:brass-lamplighter'] },
      [`${feature}#kindled-helper`]: { entries: [monster(helper)] },
    },
  });
  const laterLevels = Array.from({ length: level }, (_, index) => [
    `level-up@${index + 2}#class`,
    { entries: ['dnd-2024:class:wizard'] },
  ]);
  const character: CharacterDraft = {
    ...hero,
    ...(firstClass ? { choices: { ...hero.choices, ...Object.fromEntries(laterLevels) } } : {}),
    play: { ...(conditions ? { conditions } : {}), ...(overrides ? { overrides } : {}) },
  };
  const host = testHost({ extra: packed, locale });
  const { actions = [], values } = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const roll = (id: string) => rolls.find((found) => found.id === id)!;
  const helpers = actions.filter((action) => action.id.startsWith('brass-lamplighter-kindled-helper'));
  const row = helpers[0]!;
  const rowRolls = (row.rolls ?? []).map(roll);
  const attack = rowRolls.find((found) => found.type === 'attack')!;
  return { helpers, row, rowRolls, attack, roll, values };
}

describe('a companion', () => {
  it.each([
    [3, 'AC 15, HP 18, PB +2', '1d20+5'],
    [5, 'AC 15, HP 26, PB +3', '1d20+6'],
  ])('shows the numbers and rolls the attack at level %i', (level, numbers, attack) => {
    const { row, attack: rolled } = sheetOf({ level });

    expect(row.properties?.en).toBe(numbers);
    expect(rolled.text).toBe(attack);
  });

  it('counts a negative modifier', () => {
    const { row, attack } = sheetOf({ int: 8 });

    expect(row.properties?.en).toBe('AC 11, HP 18, PB +2');
    expect(attack.text).toBe('1d20+1');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['1d8+1 acid, cold or fire']);
  });

  it('names the numbers in German', () => {
    const { row, attack } = sheetOf({ locale: 'de' });

    expect(row.properties?.de).toBe('RK 15, TP 18, ÜB +2');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['1d8+5 Säure, Kälte oder Feuer']);
  });

  it('puts the condition of the action behind the numbers', () => {
    const packed = entries.map((found) => {
      const { actions = [] } = (found.data ?? {}) as { actions?: object[] };
      const condition = { en: 'While the lamp burns', de: 'Solange die Lampe brennt' };
      return found.id === feature
        ? { ...found, data: { ...found.data, actions: actions.map((action) => ({ ...action, condition })) } }
        : found;
    });

    expect(sheetOf({ packed }).row.properties?.en).toBe('AC 15, HP 18, PB +2; While the lamp burns');
  });

  it.each(['brass-newt', 'lamp-moth'])('lists only the picked %s and opens its stat block', (helper) => {
    const { helpers } = sheetOf({ helper });

    expect(helpers.map(({ entry }) => entry)).toEqual([monster(helper)]);
  });

  it('gives each companion its own numbers', () => {
    const { row, attack } = sheetOf({ helper: 'lamp-moth' });

    expect(row.properties?.en).toBe('AC 16, HP 13, PB +2');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['1d4+6 radiant']);
  });

  it('forces a saving throw against the spell save DC', () => {
    const { rowRolls } = sheetOf({ helper: 'glass-snail' });

    expect(rowRolls.map(({ text }) => text)).toEqual(['1d20+5', 'DC 13 STR']);
  });

  it('takes the level of the class and the ability of the class that gives it, not of the first class', () => {
    const { row, attack, rowRolls } = sheetOf({ firstClass: 'fighter', helper: 'glass-snail' });

    expect(row.properties?.en).toBe('AC 18, HP 23, PB +2');
    expect(attack.text).toBe('1d20+5');
    expect(rowRolls.at(-1)?.text).toBe('DC 13 STR');
  });

  const hindered = {
    wear: ['plate'],
    conditions: { 'dnd-2024:rule:poisoned': 1, 'dnd-2024:rule:exhaustion': 2 },
  };

  it('is not hindered by what hinders the character', () => {
    const { attack } = sheetOf(hindered);

    expect(attack.text).toBe('1d20+5');
    expect(attack.circumstance).toBeUndefined();
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['1d8+5 acid, cold or fire']);
  });

  it('leaves the spell attack of the character hindered', () => {
    const spellAttack = sheetOf(hindered).roll('spell-attack');

    expect(spellAttack.text).toBe('1d20+1');
    expect(spellAttack.circumstance?.tone).toBe('impossible');
  });

  it('attacks with a spell attack set by hand', () => {
    const { attack } = sheetOf({ ...hindered, overrides: { spellAttack: 9 } });

    expect(attack.text).toBe('1d20+9');
  });

  it('is not hindered with the ability of a second casting class', () => {
    const { attack } = sheetOf({ ...hindered, firstClass: 'cleric' });

    expect(attack.text).toBe('1d20+5');
  });

  it('attacks with the spell attack of its class set by hand', () => {
    const { attack } = sheetOf({ ...hindered, firstClass: 'cleric', overrides: { 'spellAttack.int': 9 } });

    expect(attack.text).toBe('1d20+9');
  });
});
