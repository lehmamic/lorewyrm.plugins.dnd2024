import { describe, expect, it } from 'vitest';

import type { CharacterPlay, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { compendium } from './test/compendium';

const id = (local: string) => `dnd-2024:${local}`;

const pactmaker: Entry = {
  id: id('class:pactmaker'),
  type: 'class',
  name: { en: 'Pactmaker' },
  data: { hitDie: 8, savingThrows: ['wis', 'cha'], spellcastingAbility: 'cha' },
  progression: {
    track: 'level',
    steps: [
      { at: 1, values: { pactSlots: 1, pactSlotLevel: 1, 'spellSlots.level1': 0 } },
      {
        at: 3,
        values: { pactSlots: 2, pactSlotLevel: 2 },
        grants: [{ type: 'resource', resource: 'focus', max: 3, recharge: 'short-rest' }],
      },
      { at: 5, grants: [{ type: 'resource', resource: 'focus', max: 5, recharge: 'short-rest' }] },
    ],
  },
};
const ring: Entry = {
  id: id('magic-item:test-ring'),
  type: 'magic-item',
  name: { en: 'Test Ring' },
  grants: [{ type: 'value', target: 'armorClass', amount: 1 }],
};
const ringBearer: Entry = {
  id: id('background:ring-bearer'),
  type: 'background',
  name: { en: 'Ring Bearer' },
  grants: [{ type: 'entry', entry: ring.id }],
};
const host = testHost({ extra: [...compendium, pactmaker, ring, ringBearer] });

function guard(play?: CharacterPlay) {
  return fighter({
    entries: [{ id: id('class:guard') }, { id: id('feature:drill') }],
    choices: { [`${id('class:guard')}#equipment`]: { options: ['a'] } },
    ...(play ? { play } : {}),
  });
}

const armorClassOf = (play?: CharacterPlay) => deriveStats(guard(play), host).values.armorClass;
const item = (local: string, equipped?: boolean) => ({
  entry: id(local),
  quantity: 1,
  ...(equipped === undefined ? {} : { equipped }),
});

describe('resources', () => {
  it('turns pact slots into a short rest resource and takes the highest maximum of a class resource', () => {
    const at = (level: number) => deriveStats(fighter({ level, entries: [{ id: pactmaker.id }] }), host).resources;

    expect(at(1)).toEqual({
      hitPoints: { max: 9, recharge: 'long-rest' },
      hitDice: { max: 1, recharge: 'long-rest' },
      attunement: { max: 3 },
      'deathSaves.successes': { max: 3, recharge: 'short-rest' },
      'deathSaves.failures': { max: 3, recharge: 'short-rest' },
      pactSlots: { max: 1, recharge: 'short-rest' },
    });
    expect(at(5)).toMatchObject({
      hitDice: { max: 5 },
      pactSlots: { max: 2 },
      focus: { max: 5, recharge: 'short-rest' },
    });
  });
});

describe('hit points', () => {
  it('uses the rolls of past and current levels and the average otherwise', () => {
    const choices = {
      'level-up@2#hit-points': { options: ['roll'] },
      'level-up@2#hit-points-roll': { rolls: [3] },
      'level-up@3#hit-points': { options: ['average'] },
      'level-up@3#hit-points-roll': { rolls: [10] },
      'level-up#hit-points': { options: ['roll'] },
      'level-up#hit-points-roll': { rolls: [10] },
    };
    const maximum = (level: number) => deriveStats(fighter({ level, choices }), host).resources!.hitPoints!.max;

    expect(maximum(4)).toBe(11 + 4 + 7 + 11);
    expect(maximum(5)).toBe(11 + 4 + 7 + 7 + 11);
  });

  it('ignores a roll the hit die cannot show', () => {
    const choices = {
      'level-up#hit-points': { options: ['roll'] },
      'level-up#hit-points-roll': { rolls: [11] },
    };

    expect(deriveStats(fighter({ level: 2, choices }), host).resources!.hitPoints!.max).toBe(11 + 7);
  });
});

describe('inventory', () => {
  it('starts with the chosen package, worn armor and quantities', () => {
    const { inventory, entries } = deriveStats(guard(), host);

    expect(inventory).toEqual({
      'armor-chain-mail': { entry: id('armor:chain-mail'), quantity: 1, equipped: true, slot: 'armor' },
      'armor-shield': { entry: id('armor:shield'), quantity: 1, equipped: true, slot: 'shield' },
      'weapon-longsword': { entry: id('weapon:longsword'), quantity: 1, equipped: true },
    });
    expect(entries!.map((entry) => entry.id)).not.toContain(id('armor:chain-mail'));
    expect(armorClassOf()).toBe(18);
  });

  it('follows what is equipped and counts one armor and one shield', () => {
    expect(armorClassOf({ inventory: {} })).toBe(12);
    expect(armorClassOf({ inventory: { mail: item('armor:chain-mail', false) } })).toBe(12);
    expect(armorClassOf({ inventory: { leather: item('armor:leather', true) } })).toBe(13);
    expect(
      armorClassOf({
        inventory: {
          leather: item('armor:leather', true),
          mail: item('armor:chain-mail', true),
          one: item('armor:shield', true),
          two: item('armor:shield', true),
        },
      }),
    ).toBe(15);
  });

  it('applies the grants of an equipped item only and keeps items without rules', () => {
    const items = (equipped: boolean) => ({
      ring: item('magic-item:test-ring', equipped),
      gone: item('item:not-in-this-book'),
      map: { name: 'Old map', quantity: 1 },
    });

    expect(armorClassOf({ inventory: items(true) })).toBe(13);
    expect(armorClassOf({ inventory: items(false) })).toBe(12);
    expect(deriveStats(guard({ inventory: items(false) }), host).inventory).toEqual(items(false));
  });

  it('drops the grants of an item from the choices while it is not equipped', () => {
    const bearer = (equipped: boolean) =>
      fighter({
        entries: [{ id: id('class:guard') }, { id: ringBearer.id }],
        play: { inventory: { ring: item('magic-item:test-ring', equipped) } },
      });

    expect(deriveStats(bearer(true), host).values.armorClass).toBe(13);
    expect(deriveStats(bearer(false), host).values.armorClass).toBe(12);
  });

  it.each([
    ['the first', [true, false]],
    ['the second', [false, true]],
    ['both', [true, true]],
    ['none', [false, false]],
  ])('counts two equal items in rows of their own once, with %s equipped', (_, [first, second]) => {
    const rows = (local: string) => ({
      [`${local}-1`]: item(local, first),
      [`${local}-2`]: item(local, second),
    });
    const play = { inventory: { ...rows('armor:leather'), ...rows('armor:shield'), ...rows('weapon:longbow') } };
    const isAny = first || second;
    const { inventory, values } = deriveStats(guard(play), host);
    const equipped = Object.values(inventory!).filter((found) => 'entry' in found && found.equipped);
    const attacks = describeRolls({ character: guard(play) }, host).filter(({ entry, type }) => entry && type === 'attack');

    expect(values.armorClass).toBe(isAny ? 11 + 2 + 2 : 12);
    expect(equipped.map((found) => 'entry' in found && found.entry).sort()).toEqual(
      isAny
        ? [
            id('armor:leather'),
            id('armor:shield'),
            id('weapon:longbow'),
            ...(first && second ? [id('weapon:longbow')] : []),
          ]
        : [],
    );
    expect(attacks.map(({ entry }) => entry)).toEqual(isAny ? [id('weapon:longbow')] : []);
  });

  it('describes the attacks of equipped weapons with their entry', () => {
    const attacks = (play?: CharacterPlay) =>
      describeRolls({ character: guard(play) }, host).flatMap(({ entry, type }) =>
        entry && type === 'attack' ? [entry] : [],
      );

    expect(attacks()).toEqual([id('weapon:longsword')]);
    expect(attacks({ inventory: { bow: item('weapon:longbow', true) } })).toEqual([id('weapon:longbow')]);
    expect(attacks({ inventory: { bow: item('weapon:longbow', false) } })).toEqual([]);
  });
});

describe('overrides', () => {
  it('lets modifiers follow an overridden ability and rolls follow an overridden skill', () => {
    const character = guard({ overrides: { dex: 18, 'skill.perception': 7, 'hitPoints.max': 40 } });
    const { values, resources } = deriveStats(character, host);

    expect(values).toMatchObject({ dex: 18, dexModifier: 4, initiative: 4, 'skill.perception': 7 });
    expect(values['passive.perception']).toBe(17);
    expect(resources!.hitPoints!.max).toBe(40);
    expect(describeRolls({ character }, host).find((roll) => roll.id === 'skill-perception')?.text).toBe('1d20+7');
  });
});

describe('derived details', () => {
  it('lists the entries with their roles and the experience limits of the level', () => {
    const { entries, values } = deriveStats(
      fighter({
        level: 2,
        entries: [{ id: id('class:scribe-mage') }],
        choices: { [`${id('class:scribe-mage')}#spellbook-1`]: { entries: [id('spell:mist')] } },
      }),
      host,
    );

    expect(entries).toEqual([
      { id: id('language:common') },
      { id: id('class:scribe-mage') },
      { id: id('spell:mist'), roles: ['spellbook'] },
    ]);
    expect(values).toMatchObject({ 'experience.current': 300, 'experience.next': 900, 'hitDie.sides': 6 });
    expect(deriveStats(fighter({ level: 20 }), host).values).not.toHaveProperty(['experience.next']);
  });
});
