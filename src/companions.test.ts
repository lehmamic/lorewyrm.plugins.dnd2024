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

type FeatureData = { actions: object[] };

const withData = (change: (data: FeatureData) => object) =>
  entries.map((found) =>
    found.id === feature ? { ...found, data: { ...found.data, ...change(found.data as unknown as FeatureData) } } : found,
  );

describe('a companion', () => {
  it.each([
    [3, 'AC 12, HP 32, PB +2', '1d20+5'],
    [5, 'AC 12, HP 46, PB +3', '1d20+6'],
  ])('shows the numbers and rolls the attack at level %i', (level, numbers, attack) => {
    const { row, attack: rolled } = sheetOf({ level });

    expect(row.properties?.en).toBe(numbers);
    expect(rolled.text).toBe(attack);
  });

  it('counts a negative modifier', () => {
    const { row, attack } = sheetOf({ int: 8 });

    expect(row.properties?.en).toBe('AC 8, HP 32, PB +2');
    expect(attack.text).toBe('1d20+1');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['2d10 acid, poison or thunder']);
  });

  it('names the numbers in German', () => {
    const { row, attack } = sheetOf({ locale: 'de' });

    expect(row.properties?.de).toBe('RK 12, TP 32, ÜB +2');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['2d10+4 Säure, Gift oder Schall']);
  });

  it('puts the condition of the action behind the numbers', () => {
    const condition = { en: 'While the lamp burns', de: 'Solange die Lampe brennt' };
    const packed = withData(({ actions }) => ({ actions: actions.map((action) => ({ ...action, condition })) }));

    expect(sheetOf({ packed }).row.properties?.en).toBe('AC 12, HP 32, PB +2 · While the lamp burns');
  });

  it.each(['brass-newt', 'lamp-moth'])('lists only the picked %s and opens its stat block', (helper) => {
    const { helpers } = sheetOf({ helper });

    expect(helpers.map(({ entry }) => entry)).toEqual([monster(helper)]);
  });

  it('gives each companion its own numbers', () => {
    const { row, attack } = sheetOf({ helper: 'lamp-moth' });

    expect(row.properties?.en).toBe('AC 13, HP 15, PB +2');
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['3d4+10 radiant']);
  });

  it('forces a saving throw against the spell save DC', () => {
    const { rowRolls } = sheetOf({ helper: 'glass-snail' });

    expect(rowRolls.map(({ text }) => text)).toEqual(['1d20+5', 'DC 13 STR']);
  });

  it('takes the level of the class and the ability of the class that gives it, not of the first class', () => {
    const { row, attack, rowRolls } = sheetOf({ firstClass: 'fighter', helper: 'glass-snail' });

    expect(row.properties?.en).toBe('AC 19, HP 35, PB +2');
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
    expect(attack.damage?.map((damage) => damage.text)).toEqual(['2d10+4 acid, poison or thunder']);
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

  it('attacks with a bonus for the spells of its class, as its save DC has it', () => {
    const bonus = {
      kind: 'spell-bonus',
      targets: ['spellAttack', 'spellSaveDc'],
      spells: { by: 'class', class: 'dnd-2024:class:wizard' },
      amount: 2,
    };
    const { rowRolls, roll } = sheetOf({ helper: 'glass-snail', packed: withData(() => ({ valueRules: [bonus] })) });

    expect(rowRolls.map(({ text }) => text)).toEqual(['1d20+7', 'DC 15 STR']);
    expect(roll('spell-attack').text).toBe('1d20+7');
  });

  it('is not hindered with an ability that only its feature names', () => {
    const { attack } = sheetOf({ ...hindered, packed: withData(() => ({ spellcastingAbility: 'wis' })) });

    expect(attack.text).toBe('1d20+4');
  });

  it('opens the stat block also when the action names another entry', () => {
    const packed = withData(({ actions }) => ({
      actions: actions.map((action) => ({ ...action, feature: 'dnd-2024:subclass:brass-lamplighter' })),
    }));

    expect(sheetOf({ packed }).row.entry).toBe(monster('brass-newt'));
  });
});
