import { describe, expect, it } from 'vitest';

import type { CharacterDraft, ChoiceSelection, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';

const scoresOnly: Entry = {
  id: 'dnd-2024:background:test-plain',
  type: 'background',
  name: { en: 'Test Plain' },
  choices: [
    { id: 'scores', type: 'assign', targets: ['str', 'dex', 'con'], patterns: [[2, 1]], mode: 'add' },
    {
      id: 'kit',
      type: 'pick',
      count: 1,
      options: [{ id: 'a', grants: [{ type: 'entry', entry: 'dnd-2024:tool:thieves-tools' }] }],
    },
  ],
};

const picker: Entry = {
  id: 'dnd-2024:background:test-picker',
  type: 'background',
  name: { en: 'Test Picker' },
  choices: [{ id: 'feat', type: 'pick', count: 1, from: { types: ['feat'], tags: ['origin'] } }],
  grants: [{ type: 'entry', entry: 'dnd-2024:skill:history', as: 'proficiency' }],
};

const texts = (ids: string[], choices: Record<string, ChoiceSelection> = {}, overrides: Partial<CharacterDraft> = {}) =>
  deriveStats(
    fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, ...ids.map((id) => ({ id }))], choices, ...overrides }),
    testHost({ extra: [scoresOnly, picker] }),
  ).texts!;

const ofBackground = (all: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key.startsWith('background')));

const soldier = 'dnd-2024:background:soldier';

describe('the texts of the background', () => {
  it.each([
    [
      'acolyte',
      ['int', 'wis'],
      'Intelligence +2, Wisdom +1',
      'Magic Initiate (Cleric)',
      'Insight, Religion',
      'Calligrapher’s Supplies',
    ],
    ['criminal', ['dex', 'con'], 'Dexterity +2, Constitution +1', 'Alert', 'Sleight of Hand, Stealth', 'Thieves’ Tools'],
    [
      'sage',
      ['con', 'int'],
      'Constitution +2, Intelligence +1',
      'Magic Initiate (Wizard)',
      'Arcana, History',
      'Calligrapher’s Supplies',
    ],
  ])('list what the %s gives', (name, [two, one], scores, feat, skills, tool) => {
    const id = `dnd-2024:background:${name}`;

    const shown = texts([id], { [`${id}#ability-scores`]: { assign: { [one!]: 1, [two!]: 2 } } });

    expect(ofBackground(shown)).toMatchObject({
      backgroundScores: { en: scores },
      backgroundFeat: { en: feat },
      backgroundSkills: { en: skills },
      backgroundTools: { en: tool },
    });
  });

  it('list the picked tool of the soldier once, in both languages', () => {
    const shown = texts([soldier], {
      [`${soldier}#ability-scores`]: { assign: { con: 1, str: 2 } },
      [`${soldier}#tool`]: { entries: ['dnd-2024:tool:dice'] },
      [`${soldier}#equipment`]: { options: ['a'] },
    });

    expect(ofBackground(shown)).toEqual({
      backgroundScores: { en: 'Strength +2, Constitution +1', de: 'Stärke +2, Konstitution +1' },
      backgroundFeat: { en: 'Savage Attacker', de: 'Wilder Angreifer' },
      backgroundSkills: { en: 'Athletics, Intimidation', de: 'Athletik, Einschüchtern' },
      backgroundTools: { en: 'Dice', de: 'Würfel' },
    });
  });

  it('list every raised ability of three', () => {
    const shown = texts([soldier], { [`${soldier}#ability-scores`]: { assign: { con: 1, dex: 1, str: 1 } } });

    expect(shown.backgroundScores?.en).toBe('Strength +1, Dexterity +1, Constitution +1');
  });

  it('leave out the lines of open picks', () => {
    const shown = texts([soldier], { [`${soldier}#equipment`]: { options: ['a'] } });

    expect(Object.keys(ofBackground(shown))).toEqual(['backgroundFeat', 'backgroundSkills']);
  });

  it('are missing without a background', () => {
    expect(ofBackground(texts([]))).toEqual({});
  });

  it('have no tool that is only equipment', () => {
    const id = scoresOnly.id;

    const shown = texts([id], { [`${id}#scores`]: { assign: { str: 2, dex: 1 } }, [`${id}#kit`]: { options: ['a'] } });

    expect(ofBackground(shown)).toEqual({
      backgroundScores: { en: 'Strength +2, Dexterity +1', de: 'Stärke +2, Geschicklichkeit +1' },
    });
  });

  it('keep a skill that the class gives too', () => {
    const shown = texts([soldier], { 'dnd-2024:class:fighter#skills': { entries: ['dnd-2024:skill:athletics'] } });

    expect(shown.backgroundSkills?.en).toBe('Athletics, Intimidation');
  });

  it('list a picked feat and leave out what the feat gives', () => {
    const shown = texts([picker.id], {
      [`${picker.id}#feat`]: { entries: ['dnd-2024:feat:skilled'] },
      'dnd-2024:feat:skilled#skills-or-tools': {
        entries: ['dnd-2024:skill:arcana', 'dnd-2024:skill:stealth', 'dnd-2024:tool:dice'],
      },
    });

    expect(ofBackground(shown)).toEqual({
      backgroundFeat: { en: 'Skilled', de: 'Begabt' },
      backgroundSkills: { en: 'History', de: 'Geschichte' },
    });
  });
});
