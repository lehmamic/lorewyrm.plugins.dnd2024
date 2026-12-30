import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { isRepeatable } from './repeated-entries';
import { deriveStats } from './stats';
import plugin from './system';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;

function invented(local: string, rest: Partial<Entry> = {}): Entry {
  return { id: id(local), type: local.split(':')[0]!, name: { en: local.split(':')[1]! }, ...rest };
}

const gives = (local: string) => ({ type: 'entry' as const, entry: id(local), as: 'always-prepared' });

const spell = (slug: string) =>
  invented(`spell:glass-${slug}`, {
    data: { level: 0, school: 'glass', classes: [] },
    rolls: [
      { id: 'hit', type: 'attack', stat: 'spellAttack' },
      { id: 'save', type: 'save', stat: 'dex' },
    ] as Roll[],
  });

const raise = {
  id: 'ability-score',
  type: 'assign' as const,
  targets: ['int', 'wis', 'cha'],
  patterns: [[1]],
  mode: 'add' as const,
};
const named = { category: 'general', spellcastingAbilityChoice: 'ability-score' };
const burst = [{ id: 'burst', type: 'save', stat: 'dex' }] as Roll[];

const adept = (data: Entry['data'] = named) =>
  invented('feat:glass-adept', { data, choices: [raise], grants: [gives('spell:glass-ray')], rolls: burst });
const mentor = invented('feat:glass-mentor', {
  data: named,
  choices: [raise],
  grants: [{ type: 'entry', entry: id('feature:glass-gift') }],
});
const gift = invented('feature:glass-gift', { grants: [gives('spell:glass-ray')] });
const voice = invented('feat:glass-voice', {
  data: { category: 'general', spellcastingAbilityChoice: 'voice' },
  choices: [{ id: 'voice', type: 'pick', count: 1, options: [{ id: 'wis' }, { id: 'cha' }] }],
  grants: [gives('spell:glass-ray')],
});
const folk = (choices: Entry['choices'] = []) =>
  invented('species:glass-folk', {
    data: { spellcastingAbility: 'cha' },
    grants: [gives('spell:glass-ray')],
    choices,
  });

type Built = {
  classId: 'fighter' | 'wizard';
  owned: string[];
  choices?: CharacterDraft['choices'];
  extra?: Entry[];
};

function play({ classId, owned, choices = {}, extra = [] }: Built) {
  const character: CharacterDraft = {
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 15, dex: 14, con: 13, int: 16, wis: 14, cha: 17 },
    choices,
    entries: [classId, ...owned].map((local, index) => ({ id: id(index === 0 ? `class:${local}` : local) })),
  };
  const host = testHost({ extra: [spell('ray'), spell('own'), gift, ...extra] });
  const stats = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const roll = (rollId: string) => rolls.find((candidate) => candidate.id === rollId);
  const attackAndDc = (entry: string) => ({
    attack: roll(`${entry}-hit`)?.modifier,
    dc: roll(`${entry}-save`)?.difficulty,
  });
  return { character, host, values: stats.values, texts: stats.texts!, roll, attackAndDc };
}

const raised = (feat: string, ability: string) => ({
  [id(`feat:${feat}#ability-score`)]: { assign: { [ability]: 1 } },
});

describe('the spellcasting ability that a choice of a feat gives', () => {
  it('is the raised ability for the spells of the feat, and the class keeps its other spells', () => {
    const wizard = play({
      classId: 'wizard',
      owned: ['feat:glass-adept', 'spell:glass-own'],
      choices: raised('glass-adept', 'cha'),
      extra: [adept()],
    });

    expect(wizard.values.cha).toBe(18);
    expect(wizard.attackAndDc('glass-ray')).toEqual({ attack: 6, dc: 14 });
    expect(wizard.attackAndDc('glass-own')).toEqual({ attack: 5, dc: 13 });
    expect(wizard.values.spellSaveDc).toBe(13);
  });

  it('also counts for a class without spellcasting, and for the own save of the feat', () => {
    const fighter = play({
      classId: 'fighter',
      owned: ['feat:glass-adept'],
      choices: raised('glass-adept', 'cha'),
      extra: [adept()],
    });

    expect(fighter.attackAndDc('glass-ray')).toEqual({ attack: 6, dc: 14 });
    expect(fighter.roll('glass-adept-burst')?.difficulty).toBe(14);
  });

  it('counts for a spell that a feature of the feat gives', () => {
    const wizard = play({
      classId: 'wizard',
      owned: ['feat:glass-mentor'],
      choices: raised('glass-mentor', 'cha'),
      extra: [mentor],
    });

    expect(wizard.attackAndDc('glass-ray')).toEqual({ attack: 6, dc: 14 });
  });

  it('is the picked option of a choice', () => {
    const fighter = play({
      classId: 'fighter',
      owned: ['feat:glass-voice'],
      choices: { [id('feat:glass-voice#voice')]: { options: ['cha'] } },
      extra: [voice],
    });

    expect(fighter.attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
  });

  it('leaves everything as without the field while nothing is raised', () => {
    const built = { classId: 'wizard' as const, owned: ['feat:glass-adept'], extra: [adept()] };

    expect(play(built).attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
    expect(play({ ...built, classId: 'fighter' }).roll('glass-ray-hit')).toBeUndefined();
  });

  it('is not read from the raise without the field', () => {
    const wizard = play({
      classId: 'wizard',
      owned: ['feat:glass-adept'],
      choices: raised('glass-adept', 'cha'),
      extra: [adept({ category: 'general' })],
    });

    expect(wizard.attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
    expect(wizard.roll('glass-adept-burst')?.difficulty).toBe(13);
  });

  it('applies to a stored character without a change of it', () => {
    const { character, host, values } = play({
      classId: 'wizard',
      owned: ['feat:glass-adept'],
      choices: raised('glass-adept', 'cha'),
      extra: [adept()],
    });

    expect(plugin.migrate!(character, '1.32.0', host).choices).toEqual(character.choices);
    expect(values.cha).toBe(18);
  });

  it('makes the feat one that cannot be repeated', () => {
    expect(isRepeatable(adept({ ...named, repeatable: true }))).toBe(false);
    expect(isRepeatable(adept({ category: 'general', repeatable: true }))).toBe(true);
  });
});

describe('the spellcasting ability of a species', () => {
  it('counts for its spells and never for the sheet', () => {
    const owned = ['species:glass-folk', 'spell:glass-own'];
    const wizard = play({ classId: 'wizard', owned, extra: [folk()] });
    const fighter = play({ classId: 'fighter', owned, extra: [folk()] });

    expect(wizard.attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
    expect(wizard.attackAndDc('glass-own')).toEqual({ attack: 5, dc: 13 });
    expect(wizard.texts.spellcastingAbility?.en).toBe('Intelligence');
    expect(fighter.attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
    expect(fighter.texts.spellcastingAbility).toBeUndefined();
    expect(fighter.values.spellSaveDc).toBeUndefined();
  });

  it('does not count for a feat that is picked at the species', () => {
    const feats = [{ id: 'gift', type: 'pick' as const, count: 1, from: { types: ['feat'] } }];
    const wizard = play({
      classId: 'wizard',
      owned: ['species:glass-folk'],
      choices: { [id('species:glass-folk#gift')]: { entries: [id('feat:glass-adept')] } },
      extra: [
        { ...folk(feats), grants: [], data: { spellcastingAbility: 'wis' } },
        adept({ category: 'general' }),
      ],
    });

    expect(wizard.attackAndDc('glass-ray')).toEqual({ attack: 5, dc: 13 });
    expect(wizard.roll('glass-adept-burst')?.difficulty).toBe(13);
  });

  it('gives way to the ability that was picked at the species', () => {
    const pick = [{ id: 'spellcasting-ability', type: 'pick' as const, count: 1, options: [{ id: 'wis' }] }];
    const fighter = play({
      classId: 'fighter',
      owned: ['species:glass-folk'],
      choices: { [id('species:glass-folk#spellcasting-ability')]: { options: ['wis'] } },
      extra: [folk(pick)],
    });

    expect(fighter.attackAndDc('glass-ray')).toEqual({ attack: 4, dc: 12 });
  });
});
