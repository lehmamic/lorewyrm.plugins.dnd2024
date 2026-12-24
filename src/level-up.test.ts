import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Choice, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { compendium } from './test/compendium';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const improvement = id('feat:ability-score-improvement');
const classId = id('class:warden');
const pick = (choiceId: string, types: string[], tags?: string[], grantAs?: string): Choice => ({
  id: choiceId,
  type: 'pick',
  count: 1,
  from: { types, ...(tags ? { tags } : {}) },
  ...(grantAs ? { grantAs } : {}),
});
const entry = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local },
  ...rest,
});
const grants = (...locals: string[]) => locals.map((local) => ({ type: 'entry' as const, entry: id(local) }));

const warden: Entry = {
  id: classId,
  type: 'class',
  name: { en: 'Warden' },
  data: { hitDie: 8, savingThrows: ['int', 'wis'], spellcastingAbility: 'wis' },
  progression: {
    track: 'level',
    max: 20,
    steps: [
      {
        at: 1,
        choices: [pick('skills', ['skill'], undefined, 'proficiency')],
        values: { 'spellSlots.level1': 2, maxSpellLevel: 1 },
      },
      {
        at: 2,
        grants: grants('feature:warden-sense'),
        choices: [pick('prepared-spells-2', ['spell'], ['leveled'], 'prepared')],
        values: { 'spellSlots.level1': 3 },
      },
      {
        at: 3,
        choices: [pick('subclass', ['subclass'], ['warden'])],
        values: { 'spellSlots.level2': 2, maxSpellLevel: 2 },
      },
      { at: 4, choices: [pick('feat-4', ['feat'])] },
      { at: 8, choices: [pick('feat-8', ['feat'])] },
    ],
  },
};
const extra = [
  ...compendium,
  warden,
  entry('feature:warden-sense'),
  entry('feature:grove-step'),
  entry('subclass:grove', {
    tags: ['warden'],
    progression: { track: 'level', steps: [{ at: 3, grants: grants('feature:grove-step') }] },
  }),
];
const host = testHost({ extra });

const skills = { [`${classId}#skills`]: { entries: [id('skill:nature')] } };

function wardenAt(level: number, choices: CharacterDraft['choices'] = {}): CharacterDraft {
  return fighter({ level, entries: [{ id: classId }], choices: { ...skills, ...choices } });
}

const request = (step: string, character: CharacterDraft) => ({ workflow: 'level-up', step, character });
const keysOf = (step: string, character: CharacterDraft) =>
  options(request(step, character), host).choices!.map(({ key }) => key.replace(`${classId}#`, ''));
const codesOf = (step: string, character: CharacterDraft) =>
  validateStep(request(step, character), host).map(({ code }) => code);

describe('level-up', () => {
  it('offers the average or a roll of the hit die', () => {
    const rolling = wardenAt(2, { 'level-up#hit-points': { options: ['roll'] } });

    expect(keysOf('hit-points', wardenAt(2))).toEqual(['level-up#hit-points']);
    expect(codesOf('hit-points', wardenAt(2))).toEqual(['missing']);
    expect(codesOf('hit-points', wardenAt(2, { 'level-up#hit-points': { options: ['average'] } }))).toEqual([]);
    expect(options(request('hit-points', rolling), host).choices![1]).toMatchObject({
      key: 'level-up#hit-points-roll',
      choice: { dice: '1d8' },
    });
    const rolled = (...rolls: number[]) => wardenAt(2, { ...rolling.choices, 'level-up#hit-points-roll': { rolls } });
    expect(codesOf('hit-points', rolled(8))).toEqual([]);
    expect(codesOf('hit-points', rolled(9))).toEqual(['missing']);
    expect(codesOf('hit-points', rolled(4, 4))).toEqual(['missing']);
  });

  it('offers only what is new on the level and names the gained features', () => {
    const second = wardenAt(2);

    expect(options(request('features', second), host)).toEqual({ choices: [], gains: [id('feature:warden-sense')] });
    expect(keysOf('spells', second)).toEqual(['prepared-spells-2']);
    expect(options(request('review', second), host)).toEqual({});
    expect(deriveStats(second, host).resources).toMatchObject({ 'spellSlots.level1': { max: 3 } });
  });

  it('asks for the subclass on level 3 and shows what it brings', () => {
    const before = { [`${classId}#prepared-spells-2`]: { entries: [id('spell:mist')] } };
    const chosen = wardenAt(3, { ...before, [`${classId}#subclass`]: { entries: [id('subclass:grove')] } });

    expect(keysOf('features', wardenAt(3, before))).toEqual(['subclass']);
    expect(codesOf('features', wardenAt(3, before))).toEqual(['missing']);
    expect(codesOf('features', chosen)).toEqual([]);
    expect(options(request('features', chosen), host).gains).toEqual([id('feature:grove-step')]);
  });

  it('asks again for a choice that was never made', () => {
    expect(keysOf('features', fighter({ level: 2, entries: [{ id: classId }] }))).toEqual(['skills']);
  });

  it('raises scores through the improvement or takes another feat', () => {
    const base = { [`${classId}#subclass`]: { entries: [id('subclass:grove')] } };
    const improved = { ...base, [`${classId}#feat-4`]: { entries: [improvement] } };
    const assigned = wardenAt(4, { ...improved, [`${improvement}#abilities`]: { assign: { wis: 2 } } });
    const tough = wardenAt(4, { ...base, [`${classId}#feat-4`]: { entries: [id('feat:tough')] } });

    expect(keysOf('features', wardenAt(4, improved))).toEqual(['feat-4', `${improvement}#abilities`]);
    expect(codesOf('features', assigned)).toEqual([]);
    expect(deriveStats(assigned, host).values.wis).toBe(12);
    expect(codesOf('features', tough)).toEqual([]);
    expect(deriveStats(tough, host).resources!.hitPoints!.max).toBe(9 + 3 * 6 + 2);
  });

  describe('a second improvement', () => {
    const choices = {
      [`${classId}#subclass`]: { entries: [id('subclass:grove')] },
      [`${classId}#feat-4`]: { entries: [improvement] },
      [`${improvement}#abilities`]: { assign: { wis: 2 } },
      [`${classId}#feat-8`]: { entries: [improvement] },
    };
    const second = `${classId}#feat-8-abilities`;

    it('has its own key and counts only while its pick is the improvement', () => {
      const improved = wardenAt(8, { ...choices, [second]: { assign: { wis: 1, con: 1 } } });
      const replaced = wardenAt(8, { ...improved.choices, [`${classId}#feat-8`]: { entries: [id('feat:tough')] } });

      expect(keysOf('features', wardenAt(8, choices))).toEqual(['feat-8', 'feat-8-abilities']);
      expect(codesOf('features', wardenAt(8, choices))).toEqual(['missing']);
      expect(codesOf('features', improved)).toEqual([]);
      expect(deriveStats(improved, host).values).toMatchObject({ wis: 13, con: 14 });
      expect(deriveStats(replaced, host).values).toMatchObject({ wis: 12, con: 13 });
    });

    it('keeps its own assignment when the first improvement is replaced', () => {
      const replaced = wardenAt(8, {
        ...choices,
        [second]: { assign: { con: 2 } },
        [`${classId}#feat-4`]: { entries: [id('feat:tough')] },
      });

      expect(keysOf('features', replaced)).toEqual(['feat-8', 'feat-8-abilities']);
      expect(codesOf('features', replaced)).toEqual([]);
      expect(deriveStats(replaced, host).values).toMatchObject({ wis: 10, con: 15 });
    });

    it('does not raise a score above the maximum of the feat', () => {
      const high = {
        ...wardenAt(8, { ...choices, [second]: { assign: { str: 2 } } }),
        values: { str: 19, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      };

      expect(codesOf('features', high)).toEqual(['score-too-high']);
    });
  });

  it('names a missing class instead of failing', () => {
    expect(codesOf('hit-points', fighter({ level: 2, entries: [] }))).toEqual(['missing-class']);
  });
});

describe('change-choices', () => {
  const locked = fighter({
    entries: [{ id: classId }, { id: id('background:from-a-closed-book') }, { id: id('armor:from-a-closed-book') }],
    choices: skills,
  });
  const issuesOf = (step: string) =>
    validateStep({ workflow: 'change-choices', step, character: locked }, host).map(({ code }) => code);

  it('reports a locked entry only at its own step', () => {
    expect(issuesOf('class')).toEqual([]);
    expect(issuesOf('background')).toEqual(['missing-background']);
    expect(issuesOf('equipment')).toEqual(['unavailable']);
    expect(issuesOf('spells')).toEqual([]);
    expect(() => deriveStats(locked, host)).toThrow('Unknown entry');
  });
});
