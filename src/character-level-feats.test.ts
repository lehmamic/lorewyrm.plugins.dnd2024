import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { changeWorkflow } from './step-character';
import { testHost } from './test/characters';
import { keptOf, keptOfLevelUp } from './test/kept';
import { leveled } from './test/leveled';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const spellPick = (choiceId: string) => ({
  id: choiceId,
  type: 'pick' as const,
  count: 1,
  from: { types: ['spell'], tags: ['level-1'] },
});
const rite: Entry = {
  id: id('feat:glass-rite'),
  type: 'feat',
  name: { en: 'Glass Rite', de: 'Glasritus' },
  tags: ['general'],
  data: { category: 'general' },
  choices: [spellPick('rite')],
  progression: {
    track: 'level',
    max: 20,
    steps: [5, 9, 13, 17].map((at) => ({ at, choices: [spellPick(`rite-${at}`)] })),
  },
};
const host = testHost({ extra: [rite] });
const riteKey = (choice: string) => `${rite.id}#${choice}`;
const alarm = { entries: [id('spell:alarm')] };

function fighterThenBarbarian(level: number, answered: readonly string[]): CharacterDraft {
  const full = leveled([
    ['fighter', 7],
    ['barbarian', 13],
  ]);
  const isReached = (key: string) => Number(/@(\d+)#/.exec(key)?.[1] ?? 0) <= level;
  const choices = Object.fromEntries(Object.entries(full.choices).filter(([key]) => isReached(key)));
  return {
    ...full,
    level,
    choices: {
      ...choices,
      [id('class:fighter#feat-4')]: { entries: [rite.id] },
      ...Object.fromEntries(answered.map((choice) => [riteKey(choice), alarm])),
    },
  };
}

const offeredRites = (request: Parameters<typeof options>[0]) =>
  (options(request, host).choices ?? []).map(({ key }) => key).filter((key) => key.startsWith(rite.id));

describe('a feat with choices by level', () => {
  it.each([
    { level: 13, offered: [riteKey('rite-13')] },
    { level: 17, offered: [riteKey('rite-17')] },
  ])('offers its choice of character level $level in the level-up to it', ({ level, offered }) => {
    const earlier = level === 13 ? ['rite', 'rite-5', 'rite-9'] : ['rite', 'rite-5', 'rite-9', 'rite-13'];
    const before = fighterThenBarbarian(level - 1, earlier);
    const after = fighterThenBarbarian(level, earlier);
    const { [`level-up@${level}#class`]: running, ...rest } = after.choices;
    const character = { ...after, choices: { ...rest, 'level-up#class': running! } };

    expect(offeredRites({ workflow: 'level-up', step: 'spells', character, kept: keptOfLevelUp(before) })).toEqual(
      offered,
    );
  });

  it('lets a character of level 20 make the choices it missed in the change of choices', () => {
    const missing = fighterThenBarbarian(20, ['rite', 'rite-5', 'rite-9']);
    const request = (character: CharacterDraft) => ({
      workflow: changeWorkflow,
      step: 'spells',
      character,
      kept: keptOf(missing),
    });
    const complete = {
      ...missing,
      choices: { ...missing.choices, [riteKey('rite-13')]: alarm, [riteKey('rite-17')]: alarm },
    };
    const riteIssues = (character: CharacterDraft) =>
      validateStep(request(character), host).filter(({ choice }) => choice?.startsWith(rite.id));

    expect(offeredRites(request(missing))).toEqual(
      ['rite', 'rite-5', 'rite-9', 'rite-13', 'rite-17'].map(riteKey),
    );
    expect(riteIssues(complete)).toEqual([]);
  });
});
