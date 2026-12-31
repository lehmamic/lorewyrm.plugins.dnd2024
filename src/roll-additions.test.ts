import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const champion = (level: number, more: Partial<Armored> = {}): Armored => ({
  classId: 'fighter',
  level,
  weapons: ['longsword'],
  ...more,
  owned: ['subclass:champion', ...(more.owned ?? [])],
});
const rogue = (level: number): Armored => ({
  classId: 'rogue',
  level,
  choices: { 'dnd-2024:class:rogue#skills': { entries: ['dnd-2024:skill:stealth', 'dnd-2024:skill:perception'] } },
});
const poisoned = { play: { conditions: { 'dnd-2024:rule:poisoned': 1 } } };

const marked = (character: Armored, id: string) => sheetOf(character).roll(id)!.circumstance;

function invented(valueRules: unknown[]): Entry {
  return { id: 'demo:feature:glass-eye', type: 'feature', name: { en: 'Glass Eye' }, data: { valueRules } };
}

function markedWith(valueRules: unknown[], character: Armored, id: string) {
  const extra = invented(valueRules);
  const host = testHost({ extra: [extra] });
  const draft = armored(character);
  const owned = { ...draft, entries: [...draft.entries, { id: extra.id }] };
  return describeRolls({ character: owned }, host).find((roll) => roll.id === id)!.circumstance;
}

describe('the range of a critical hit', () => {
  it.each(['longsword-attack', 'unarmed-strike'])('is at %s of a Champion', (id) => {
    expect(marked(champion(3), id)).toEqual({
      tone: 'favorable',
      label: 'Critical Hit on 19–20',
      short: '19–20',
      reason: '19–20 (Improved Critical)',
    });
  });

  it('is 18 to 20 from level 15', () => {
    expect(marked(champion(14), 'longsword-attack')!.short).toBe('19–20');
    expect(marked(champion(15), 'longsword-attack')).toEqual({
      tone: 'favorable',
      label: 'Critical Hit on 18–20',
      short: '18–20',
      reason: '18–20 (Superior Critical)',
    });
  });

  it('is not there before the feature, nor for another Fighter', () => {
    expect(marked(champion(2), 'longsword-attack')).toBeUndefined();
    expect(marked({ classId: 'fighter', level: 15, weapons: ['longsword'] }, 'longsword-attack')).toBeUndefined();
  });

  it('keeps the disadvantage of the roll', () => {
    const character = { ...armored(champion(3)), ...poisoned };
    const described = describeRolls({ character }, testHost()).find(({ id }) => id === 'longsword-attack')!;

    expect(described.dice).toMatch(/^2d20kl1/);
    expect(described.circumstance).toEqual({
      tone: 'unfavorable',
      label: 'Disadvantage, Critical Hit on 19–20',
      short: 'D 19–20',
      reason: 'Poisoned; 19–20 (Improved Critical)',
    });
  });

  it('keeps the advantage under a condition of an attack', () => {
    const roll = {
      id: 'attack',
      type: 'attack',
      stat: 'str',
      data: { weapon: 'dnd-2024:weapon:longsword', conditionalAdvantage: { en: 'The target is dazzled' } },
    } as Roll;
    const [described] = describeRolls({ character: armored(champion(3)), rolls: [roll] }, testHost());

    expect(described!.circumstance).toMatchObject({ short: 'A? 19–20', reason: 'The target is dazzled; 19–20 (Improved Critical)' });
  });

  it('is in German too', () => {
    const [roll] = describeRolls({ character: armored(champion(3)) }, testHost({ locale: 'de' })).filter(
      ({ id }) => id === 'longsword-attack',
    );

    expect(roll!.circumstance).toMatchObject({ label: 'Kritischer Treffer bei 19–20', short: '19–20' });
  });

  it('is not at an attack that cannot be made', () => {
    const rules = [{ kind: 'critical-range', lowest: 19 }];
    const monk = { classId: 'monk', level: 1, wear: ['chain-mail'] };

    expect(markedWith(rules, monk, 'bonus-unarmed-strike')!.tone).toBe('impossible');
    expect(markedWith(rules, monk, 'bonus-unarmed-strike')!.label).toBe('Not possible');
  });

  it('is at the Unarmed Strike of Alter Self', () => {
    const draft = leveled([
      ['fighter', 3],
      ['wizard', 3],
    ]);
    const entries = [
      ...draft.entries,
      { id: 'dnd-2024:subclass:champion' },
      { id: 'dnd-2024:spell:alter-self', as: 'prepared' },
    ];
    const rolls = describeRolls({ character: { ...draft, entries } }, testHost());
    const attack = rolls.find(({ entry, type }) => entry === 'dnd-2024:spell:alter-self' && type === 'attack')!;

    expect(attack.circumstance!.short).toBe('19–20');
  });

  it('is not at a spell attack', () => {
    const rules = [{ kind: 'critical-range', lowest: 19 }];
    const wizard = { classId: 'wizard', level: 3, weapons: ['quarterstaff'] };

    expect(markedWith(rules, wizard, 'quarterstaff-attack')!.short).toBe('19–20');
    expect(markedWith(rules, wizard, 'spell-attack')).toBeUndefined();
  });

  it('takes the widest range of several rules', () => {
    const rules = [
      { kind: 'critical-range', lowest: 19 },
      { kind: 'critical-range', lowest: 17 },
    ];

    expect(markedWith(rules, champion(3), 'longsword-attack')!.short).toBe('17–20');
  });

  it.each([1, 20, 18.5, '19', undefined])('ignores a range that starts at %s', (lowest) => {
    const rules = [{ kind: 'critical-range', lowest }];

    expect(markedWith(rules, { classId: 'fighter', weapons: ['longsword'] }, 'longsword-attack')).toBeUndefined();
  });

  const attack = {
    id: 'attack',
    type: 'attack',
    stat: 'str',
    data: { weapon: 'dnd-2024:weapon:longsword', category: 'martial' },
  } as Roll;

  function rolled(natural: number, armorClass?: number) {
    for (let seed = 1; seed < 500; seed++) {
      const result = resolveRoll(
        { roll: attack, character: armored(champion(3)), ...(armorClass ? { target: { armorClass } } : {}) },
        testHost({ seed }),
      );
      if (result.details!.natural === natural) {
        return result.outcome;
      }
    }
    throw new Error(`No seed rolls ${natural}`);
  }

  it.each([
    [20, 40, 'critical-success'],
    [19, 10, 'critical-success'],
    [19, undefined, 'critical-success'],
    [19, 40, 'failure'],
    [18, 10, 'success'],
    [18, undefined, null],
    [1, 2, 'critical-failure'],
  ])('resolves a natural %s against an Armor Class of %s as %s', (natural, armorClass, outcome) => {
    expect(rolled(natural, armorClass)).toBe(outcome);
  });
});

describe('the smallest d20 of a check', () => {
  const minimum = { label: 'A d20 roll below 10 counts as 10', short: '≥10', reason: '≥10 (Reliable Talent)' };

  it('is at a proficient skill of a Rogue from level 7', () => {
    expect(marked(rogue(7), 'skill-stealth')).toEqual({ tone: 'favorable', ...minimum });
    expect(marked(rogue(6), 'skill-stealth')).toBeUndefined();
  });

  it('is not at other checks, saves, or initiative', () => {
    for (const id of ['skill-arcana', 'check-dex', 'save-dex', 'initiative']) {
      expect(marked(rogue(7), id)).toBeUndefined();
    }
  });

  it('does not change a passive value', () => {
    expect(sheetOf(rogue(7)).values['passive.perception']).toBe(sheetOf(rogue(6)).values['passive.perception']);
  });

  it('keeps the disadvantage of the roll', () => {
    const character = { ...armored(rogue(7)), ...poisoned };
    const described = describeRolls({ character }, testHost()).find(({ id }) => id === 'skill-stealth')!;

    expect(described.circumstance).toEqual({
      tone: 'unfavorable',
      label: 'Disadvantage, A d20 roll below 10 counts as 10',
      short: 'D ≥10',
      reason: 'Poisoned; ≥10 (Reliable Talent)',
    });
  });

  it('is in German too', () => {
    const roll = describeRolls({ character: armored(rogue(7)) }, testHost({ locale: 'de' })).find(
      ({ id }) => id === 'skill-stealth',
    )!;

    expect(roll.circumstance).toMatchObject({ label: 'Ein W20-Wurf unter 10 zählt als 10', short: '≥10' });
  });

  it('needs full proficiency, not half', () => {
    const rules = [{ kind: 'check-minimum', minimum: 10 }, { kind: 'half-proficiency' }];

    expect(markedWith(rules, { classId: 'fighter' }, 'skill-arcana')).toBeUndefined();
  });

  it.each([1, 21, 9.5, '10', undefined])('ignores a minimum of %s', (value) => {
    const rules = [{ kind: 'check-minimum', minimum: value }];

    expect(markedWith(rules, rogue(1), 'skill-stealth')).toBeUndefined();
  });

  const check = (skill: string) => ({ id: 'check', type: 'check', stat: 'dex', skill }) as Roll;

  function rolled(skill: string, seed: number) {
    return resolveRoll({ roll: check(skill), character: armored(rogue(7)) }, testHost({ seed }));
  }

  const lowSeed = Array.from({ length: 200 }, (_, index) => index + 1).find(
    (seed) => Number(rolled('dnd-2024:skill:stealth', seed).details!.natural) < 10,
  )!;

  it.each(['dnd-2024:skill:stealth', 'dnd-2024:tool:thieves-tools'])(
    'counts a lower d20 of %s as 10 in the total only',
    (skill) => {
      const natural = Number(rolled(skill, lowSeed).details!.natural);
      const bonus = 3 + 3;

      expect(natural).toBeLessThan(10);
      expect(rolled(skill, lowSeed).total).toBe(10 + bonus);
    },
  );

  it('does not count without the proficiency', () => {
    const result = rolled('dnd-2024:skill:arcana', lowSeed);

    expect(result.total).toBe(Number(result.details!.natural) + 3);
  });
});
