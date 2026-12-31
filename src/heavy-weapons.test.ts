import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const fighter = (weapon: string, str: number, dex: number, more: Partial<Armored> = {}): Armored => ({
  classId: 'fighter',
  abilities: { str, dex },
  weapons: [weapon],
  ...more,
});

function rollOf(character: Armored, id: string, { extra = [], locale }: { extra?: Entry[]; locale?: string } = {}) {
  const draft = armored(character);
  const entries = [...draft.entries, ...extra.map((entry) => ({ id: entry.id, as: 'equipped' }))];
  const rolls = describeRolls({ character: { ...draft, entries } }, testHost({ extra, locale }));
  return rolls.find((roll) => roll.id === id)!;
}

describe('a Heavy weapon', () => {
  it.each([
    ['greatsword', 'Greatsword is Heavy: Strength below 13', 12, 18],
    ['glaive', 'Glaive is Heavy: Strength below 13', 8, 12],
    ['longbow', 'Longbow is Heavy: Dexterity below 13', 18, 12],
  ])('gives Disadvantage with a %s and a low score', (weapon, reason, str, dex) => {
    const roll = rollOf(fighter(weapon, str, dex), `${weapon}-attack`);

    expect(roll.dice).toMatch(/^2d20kl1/);
    expect(roll.circumstance).toEqual({ tone: 'unfavorable', label: 'Disadvantage', short: 'D', reason });
  });

  it.each([
    ['greatsword', 13, 8],
    ['longbow', 8, 13],
    ['longsword', 8, 8],
  ])('does not change the attack of a %s with Strength %i and Dexterity %i', (weapon, str, dex) => {
    const roll = rollOf(fighter(weapon, str, dex), `${weapon}-attack`);

    expect(roll.dice).toMatch(/^1d20/);
    expect(roll.circumstance).toBeUndefined();
  });

  it('asks for Strength in melee whatever ability the attack uses', () => {
    const blade: Entry = {
      id: 'demo:weapon:glass-greatblade',
      type: 'weapon',
      name: { en: 'Glass Greatblade', de: 'Glasklinge' },
      tags: ['martial', 'melee'],
      data: { category: 'martial', properties: ['heavy', 'finesse'] },
      rolls: [
        {
          id: 'attack',
          type: 'attack',
          stat: 'str',
          data: { weapon: 'demo:weapon:glass-greatblade', category: 'martial', finesse: true },
        },
      ],
    };
    const roll = rollOf({ classId: 'fighter', abilities: { str: 10, dex: 18 } }, 'glass-greatblade-attack', {
      extra: [blade],
    });

    expect(roll.stat).toBe('DEX');
    expect(roll.circumstance!.reason).toBe('Glass Greatblade is Heavy: Strength below 13');
  });

  it('is named in German', () => {
    expect(rollOf(fighter('longbow', 10, 10), 'longbow-attack', { locale: 'de' }).circumstance).toMatchObject({
      label: 'Nachteil',
      reason: 'Langbogen ist schwer: Geschicklichkeit unter 13',
    });
    expect(rollOf(fighter('greatsword', 10, 10), 'greatsword-attack', { locale: 'de' }).circumstance!.reason).toBe(
      'Zweihandschwert ist schwer: Stärke unter 13',
    );
  });

  it('cancels out with Advantage', () => {
    const boon: Entry = {
      id: 'demo:rule:lucky-star',
      type: 'rule',
      name: { en: 'Lucky Star' },
      data: { conditionRules: [{ kind: 'advantage', targets: ['attack.all'] }] },
    };
    const character = { ...armored(fighter('greatsword', 10, 10)), play: { conditions: { [boon.id]: 1 } } };
    const [roll] = describeRolls({ character }, testHost({ extra: [boon] })).filter(
      ({ id }) => id === 'greatsword-attack',
    );

    expect(roll!.dice).toMatch(/^1d20/);
    expect(roll!.circumstance).toBeUndefined();
  });

  it('keeps the range of a critical hit', () => {
    const champion = fighter('greatsword', 12, 10, { level: 3, owned: ['subclass:champion'] });

    expect(rollOf(champion, 'greatsword-attack').circumstance).toEqual({
      tone: 'unfavorable',
      label: 'Disadvantage, Critical Hit on 19–20',
      short: 'D 19–20',
      reason: 'Greatsword is Heavy: Strength below 13; 19–20 (Improved Critical)',
    });
  });

  it('does not change spell attacks or the Unarmed Strike', () => {
    const wizard = { classId: 'wizard', abilities: { str: 8, dex: 8 }, weapons: ['greatsword'] };

    expect(rollOf(wizard, 'spell-attack').circumstance).toBeUndefined();
    expect(rollOf(wizard, 'unarmed-strike').circumstance).toBeUndefined();
  });

  it('counts at a single roll too', () => {
    const attack = { id: 'attack', type: 'attack', stat: 'str', data: { weapon: 'dnd-2024:weapon:greatsword' } } as Roll;
    const result = resolveRoll({ roll: attack, character: armored(fighter('greatsword', 12, 10)) }, testHost());

    expect(result.dice).toHaveLength(2);
  });
});
