import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;
const rule = (slug: string) => id(`rule:${slug}`);

type Built = Partial<Armored> & {
  conditions?: Record<string, number>;
  extra?: Entry[];
  locale?: string;
};

function invented(slug: string, rest: Partial<Entry>): Entry {
  return { id: id(`feature:glass-${slug}`), type: 'feature', name: { en: `Glass ${slug}` }, ...rest };
}

function condition(slug: string, conditionRules: unknown): Entry {
  return { id: rule(`glass-${slug}`), type: 'rule', name: { en: `Glass ${slug}` }, data: { conditionRules } };
}

const bySlug = (conditions: Record<string, number>) =>
  Object.fromEntries(Object.entries(conditions).map(([slug, level]) => [rule(slug), level]));

function play({ conditions = {}, extra = [], locale, classId = 'fighter', ...character }: Built = {}) {
  const built = armored({ classId, weapons: ['longsword'], ...character });
  const draft: CharacterDraft = { ...built, play: { ...built.play, conditions: bySlug(conditions) } };
  const host = testHost({ extra, locale });
  const rolls = describeRolls({ character: draft }, host);
  const roll = (rollId: string) => rolls.find((candidate) => candidate.id === rollId)!;
  const stats = deriveStats(draft, host);
  return {
    draft,
    host,
    stats,
    rolls,
    values: stats.values,
    roll,
    dice: (rollId: string) => roll(rollId).dice,
    mark: (rollId: string) => roll(rollId).circumstance,
    resolve: (asked: Roll) => resolveRoll({ roll: asked, character: draft }, host),
  };
}

const wizard = { classId: 'wizard', abilities: { int: 16 } };
const d20Rolls = ['initiative', 'save-str', 'skill-perception', 'check-str', 'longsword-attack', 'unarmed-strike'];
const dicesOf = (sheet: ReturnType<typeof play>) => d20Rolls.map(sheet.dice);
const climber = invented('claws', { grants: [{ type: 'value', target: 'speed.climb', amount: 20, mode: 'set' }] });

describe('Exhaustion', () => {
  it.each([
    { level: 0, dice: ['1d20+3', '1d20+4', '1d20+2', '1d20+2', '1d20+4', '1d20+4'], speed: 30, climb: 20 },
    { level: 1, dice: ['1d20+1', '1d20+2', '1d20', '1d20', '1d20+2', '1d20+2'], speed: 25, climb: 15 },
    { level: 3, dice: ['1d20-3', '1d20-2', '1d20-4', '1d20-4', '1d20-2', '1d20-2'], speed: 15, climb: 5 },
    { level: 5, dice: ['1d20-7', '1d20-6', '1d20-8', '1d20-8', '1d20-6', '1d20-6'], speed: 5, climb: 0 },
    { level: 6, dice: ['1d20-9', '1d20-8', '1d20-10', '1d20-10', '1d20-8', '1d20-8'], speed: 0, climb: 0 },
  ])('lowers every D20 Test and speed at level $level', ({ level, dice, speed, climb }) => {
    const sheet = play({ conditions: { exhaustion: level }, owned: ['feature:glass-claws'], extra: [climber] });
    expect(dicesOf(sheet)).toEqual(dice);
    expect([sheet.values['speed.walk'], sheet.values['speed.climb']]).toEqual([speed, climb]);
  });

  it('lowers the values of the sheet that are rolled', () => {
    const { values } = play({ conditions: { exhaustion: 3 } });
    expect([values.initiative, values['save.str'], values['save.cha'], values['skill.stealth']]).toEqual([-3, -2, -6, -3]);
  });

  it('lowers spell attacks, but not the save DC', () => {
    const sheet = play({ ...wizard, conditions: { exhaustion: 3 }, owned: ['spell:fire-bolt'] });
    expect([sheet.values.spellAttack, sheet.values.spellSaveDc]).toEqual([-1, 13]);
    expect([sheet.dice('spell-attack'), sheet.dice('fire-bolt-attack')]).toEqual(['1d20-1', '1d20-1']);
  });

  it('keeps Armor Class, ability modifiers, passive values, and damage', () => {
    const sheet = play({ conditions: { exhaustion: 3 } });
    expect([sheet.values.armorClass, sheet.values.strModifier, sheet.values['passive.perception']]).toEqual([13, 2, 12]);
    expect(sheet.roll('longsword-attack').damage![0]!.dice).toBe('1d8+2');
  });

  it('lowers the result of a roll', () => {
    const sheet = play({ conditions: { exhaustion: 2 } });
    const result = sheet.resolve({ id: 'x', type: 'save', stat: 'str' });
    expect(result.total).toBe((result.details!.natural as number) + 0);
  });

  it('lowers a fixed attack bonus of a character', () => {
    const sheet = play({ conditions: { exhaustion: 1 } });
    const result = sheet.resolve({ id: 'x', type: 'attack', stat: 'attack', bonus: 7 } as Roll);
    expect(result.total).toBe((result.details!.natural as number) + 5);
  });
});

describe('a condition that stops', () => {
  it.each(['grappled', 'paralyzed', 'petrified', 'restrained', 'unconscious'])('%s sets every speed to 0', (slug) => {
    const { values } = play({ conditions: { [slug]: 1 }, owned: ['feature:glass-claws'], extra: [climber] });
    expect([values['speed.walk'], values['speed.climb']]).toEqual([0, 0]);
  });
});

describe('the SRD conditions', () => {
  const plain = { speed: 30, initiative: '1d20+3', attack: '1d20+4', check: '1d20+2', dex: '1d20+3', fails: [] as string[] };
  const failing = ['save-str', 'save-dex'];
  const helpless = { ...plain, speed: 0, initiative: '2d20kl1+3', fails: failing };
  const rows: Record<string, Omit<typeof plain, 'fails'> & { fails: string[] }> = {
    blinded: { ...plain, attack: '2d20kl1+4' },
    charmed: plain,
    deafened: plain,
    exhaustion: { ...plain, speed: 25, initiative: '1d20+1', attack: '1d20+2', check: '1d20', dex: '1d20+1' },
    frightened: plain,
    grappled: { ...plain, speed: 0 },
    incapacitated: { ...plain, initiative: '2d20kl1+3' },
    invisible: { ...plain, initiative: '2d20kh1+3', attack: '2d20kh1+4' },
    paralyzed: helpless,
    petrified: helpless,
    poisoned: { ...plain, initiative: '2d20kl1+3', attack: '2d20kl1+4', check: '2d20kl1+2' },
    prone: { ...plain, attack: '2d20kl1+4' },
    restrained: { ...plain, speed: 0, attack: '2d20kl1+4', dex: '2d20kl1+3' },
    stunned: { ...plain, initiative: '2d20kl1+3', fails: failing },
    unconscious: { ...helpless, attack: '2d20kl1+4' },
  };

  it.each(Object.entries(rows))('%s', (slug, expected) => {
    const sheet = play({ conditions: { [slug]: 1 } });
    expect({
      speed: sheet.values['speed.walk'],
      initiative: sheet.dice('initiative'),
      attack: sheet.dice('longsword-attack'),
      check: sheet.dice('check-str'),
      dex: sheet.dice('save-dex'),
      fails: failing.filter((rollId) => sheet.mark(rollId)?.label === 'Automatic failure'),
    }).toEqual(expected);
  });

  it.each(Object.keys(rows))('%s leaves nothing behind when it is removed', (slug) => {
    const before = play();
    const after = play({ conditions: { [slug]: 0 } });
    expect([after.stats, after.rolls]).toEqual([before.stats, before.rolls]);
  });
});

describe('the reason of a condition', () => {
  it.each([
    { locale: 'en', attack: 'Prone (Unconscious)', initiative: 'Incapacitated (Unconscious)', label: 'Disadvantage' },
    { locale: 'de', attack: 'Liegend (Bewusstlos)', initiative: 'Kampfunfähig (Bewusstlos)', label: 'Nachteil' },
  ])('names the condition and what brings it in $locale', ({ locale, attack, initiative, label }) => {
    const sheet = play({ conditions: { unconscious: 1 }, locale });
    expect(sheet.mark('longsword-attack')).toMatchObject({ tone: 'unfavorable', label, reason: attack });
    expect(sheet.mark('initiative')).toMatchObject({ reason: initiative });
  });

  it('names a condition that the player set without what also brings it', () => {
    const sheet = play({ conditions: { unconscious: 1, prone: 1 } });
    expect(sheet.mark('longsword-attack')!.reason).toBe('Prone');
  });

  it('names every condition that brings an included one, once', () => {
    const sheet = play({ conditions: { paralyzed: 1, stunned: 1 } });
    expect(sheet.mark('initiative')!.reason).toBe('Incapacitated (Paralyzed, Stunned)');
    expect(sheet.mark('save-str')!.reason).toBe('Paralyzed; Stunned');
  });

  it('names every cause of one disadvantage', () => {
    const sheet = play({ conditions: { blinded: 1, poisoned: 1 } });
    expect(sheet.dice('longsword-attack')).toBe('2d20kl1+4');
    expect(sheet.mark('longsword-attack')!.reason).toBe('Blinded; Poisoned');
  });

  it('names a condition that gives advantage', () => {
    const sheet = play({ conditions: { invisible: 1 } });
    expect(sheet.mark('initiative')).toMatchObject({ tone: 'favorable', label: 'Advantage', reason: 'Invisible' });
  });
});

describe('advantage and disadvantage of conditions', () => {
  it.each<{ conditions: Record<string, number>; rollId: string; dice: string }>([
    { conditions: { invisible: 1, poisoned: 1 }, rollId: 'longsword-attack', dice: '1d20+4' },
    { conditions: { invisible: 1, incapacitated: 1 }, rollId: 'initiative', dice: '1d20+3' },
  ])('cancel each other on $rollId', ({ conditions, rollId, dice }) => {
    const sheet = play({ conditions });
    expect([sheet.dice(rollId), sheet.mark(rollId)]).toEqual([dice, undefined]);
  });

  it('cancel what the player asks for', () => {
    const sheet = play({ conditions: { prone: 1 } });
    const asked = { id: 'x', type: 'attack', stat: 'str' } as Roll;
    const roll = (advantage: string) =>
      resolveRoll({ roll: asked, character: sheet.draft, options: { advantage } }, sheet.host).dice.length;
    expect([roll('advantage'), roll('none')]).toEqual([1, 2]);
  });
});

describe('an automatic failure', () => {
  it.each([
    { locale: 'en', label: 'Automatic failure', reason: 'Paralyzed' },
    { locale: 'de', label: 'Misslingt automatisch', reason: 'Gelähmt' },
  ])('is shown on the roll in $locale', ({ locale, label, reason }) => {
    const sheet = play({ conditions: { paralyzed: 1 }, locale });
    expect(sheet.mark('save-dex')).toEqual({ tone: 'impossible', label, short: 'X', reason });
    expect(sheet.mark('save-con')).toBeUndefined();
  });

  it('rolls no dice', () => {
    const sheet = play({ conditions: { stunned: 1 } });
    expect(sheet.resolve({ id: 'x', type: 'save', stat: 'str' })).toEqual({
      type: 'save',
      total: null,
      dice: [],
      outcome: 'failure',
    });
    expect(sheet.resolve({ id: 'x', type: 'save', stat: 'con' }).dice).toHaveLength(1);
  });
});

describe('passive values', () => {
  const passives = ({ values }: ReturnType<typeof play>) =>
    ['perception', 'investigation', 'insight'].map((skill) => values[`passive.${skill}`]);
  const eyes = invented('eyes', { data: { valueRules: [{ kind: 'advantage', targets: ['skill.perception'] }] } });

  it('are 5 lower with disadvantage on the check', () => {
    expect(passives(play())).toEqual([12, 11, 12]);
    expect(passives(play({ conditions: { poisoned: 1 } }))).toEqual([7, 6, 7]);
  });

  it('are unchanged with advantage and disadvantage', () => {
    const sheet = play({ conditions: { poisoned: 1 }, owned: ['feature:glass-eyes'], extra: [eyes] });
    expect(sheet.values['passive.perception']).toBe(12);
  });

  it('take a skill set by hand as it is', () => {
    const { values } = play({ conditions: { exhaustion: 2 }, overrides: { 'skill.perception': 6 } });
    expect([values['passive.perception'], values['passive.insight']]).toEqual([16, 12]);
  });
});

describe('values set by hand', () => {
  it('win over the conditions', () => {
    const overrides = { 'speed.walk': 30, initiative: 7, 'save.str': 9 };
    const sheet = play({ conditions: { grappled: 1, exhaustion: 3 }, overrides });
    expect([sheet.values['speed.walk'], sheet.values.initiative, sheet.values['save.str']]).toEqual([30, 7, 9]);
    expect([sheet.dice('initiative'), sheet.dice('save-str')]).toEqual(['1d20+7', '1d20+9']);
  });
});

describe('immunity to a condition', () => {
  const immune = (slug: string) =>
    invented('ward', { grants: [{ type: 'value', target: `conditionImmunity.${slug}`, amount: 1, mode: 'set' }] });
  const warded = (slug: string, conditions: Record<string, number>) =>
    play({ conditions, owned: ['feature:glass-ward'], extra: [immune(slug)] });

  it('leaves the condition without effect', () => {
    const sheet = warded('poisoned', { poisoned: 1 });
    expect([sheet.dice('check-str'), sheet.dice('longsword-attack')]).toEqual(['1d20+2', '1d20+4']);
  });

  it('also leaves out what the condition would bring', () => {
    const sheet = warded('unconscious', { unconscious: 1 });
    expect([sheet.dice('initiative'), sheet.values['speed.walk']]).toEqual(['1d20+3', 30]);
  });

  it('removes only the included condition that it names', () => {
    const sheet = warded('prone', { unconscious: 1 });
    expect([sheet.dice('longsword-attack'), sheet.dice('initiative')]).toEqual(['1d20+4', '2d20kl1+3']);
  });

  it('can be set by hand', () => {
    const sheet = play({ conditions: { prone: 1 }, overrides: { 'conditionImmunity.prone': 1 } });
    expect(sheet.dice('longsword-attack')).toBe('1d20+4');
  });

  it('is gone when the player sets it to 0 by hand, also when Petrified gives it', () => {
    const sheet = play({ conditions: { poisoned: 1, petrified: 1 }, overrides: { 'conditionImmunity.poisoned': 0 } });
    expect(sheet.mark('check-str')).toMatchObject({ tone: 'unfavorable', reason: 'Poisoned' });
  });

  it('comes from another condition: Petrified keeps Poisoned away and resists all damage', () => {
    const sheet = play({ conditions: { poisoned: 1, petrified: 1 } });
    expect([sheet.dice('check-str'), sheet.dice('longsword-attack')]).toEqual(['1d20+2', '1d20+4']);
    expect(Object.keys(sheet.values).filter((key) => key.startsWith('resistance.'))).toHaveLength(13);
    expect(sheet.values['conditionImmunity.poisoned']).toBe(1);
    expect(play().values['resistance.fire']).toBeUndefined();
  });
});

describe('a condition of a content pack', () => {
  const at = (slug: string, level: number) => ({ [`glass-${slug}`]: level });

  it('counts an effect that two conditions give only once', () => {
    const tired = condition('tired', [{ kind: 'd20-tests', perLevel: 2 }, { kind: 'speed', perLevel: 5 }]);
    const sheet = play({ conditions: { exhaustion: 3, ...at('tired', 1) }, extra: [tired] });
    expect([sheet.dice('initiative'), sheet.values['speed.walk']]).toEqual(['1d20-3', 15]);
  });

  it('can include itself in a circle', () => {
    const extra = [
      condition('sand', [{ kind: 'includes', conditions: [rule('glass-salt')] }, { kind: 'no-speed' }]),
      condition('salt', [
        { kind: 'includes', conditions: [rule('glass-sand'), rule('glass-none')] },
        { kind: 'advantage', targets: ['check.all'] },
      ]),
    ];
    const sheet = play({ conditions: at('sand', 1), extra });
    expect([sheet.values['speed.walk'], sheet.dice('check-str')]).toEqual([0, '2d20kh1+2']);
    expect(sheet.mark('check-str')!.reason).toBe('Glass salt (Glass sand)');
  });

  it.each([
    { name: 'no list of rules', rules: 'all' },
    { name: 'a rule of another kind', rules: [{ kind: 'aura' }, null] },
    { name: 'an amount that is text', rules: [{ kind: 'speed', perLevel: '5' }] },
    { name: 'a target that is unknown', rules: [{ kind: 'disadvantage', targets: ['check.str'] }] },
  ])('is ignored with $name', ({ rules }) => {
    const sheet = play({ conditions: at('dust', 1), extra: [condition('dust', rules)] });
    expect([sheet.stats, sheet.rolls]).toEqual([play().stats, play().rolls]);
  });

  it('is skipped when no entry has its id', () => {
    expect(play({ conditions: at('nowhere', 1) }).stats).toEqual(play().stats);
  });
});
