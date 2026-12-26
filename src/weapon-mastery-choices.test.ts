import { describe, expect, it } from 'vitest';

import { changesOf, type CharacterDraft } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { offeredChoices } from './choices';
import { deriveStats } from './stats';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { validateStep } from './workflow';

const host = testHost();
const { playToLevel20 } = createAutoPlayer(packEntries, host);
const creationSteps = ['class', 'background', 'species', 'abilities', 'skills', 'equipment', 'spells'];
const withMastery = ['barbarian', 'fighter', 'paladin', 'ranger', 'rogue'];

const characters = ofType(packEntries, 'subclass').map((subclass) => ({
  classId: classOf(subclass).split(':').pop()!,
  draft: playToLevel20({
    classId: classOf(subclass),
    subclassId: subclass.id,
    backgroundId: 'dnd-2024:background:sage',
    speciesId: 'dnd-2024:species:human',
  }).draft,
}));

function offered(draft: CharacterDraft) {
  return offeredChoices(activeCharacter(draft, host));
}

function masteryChoices(draft: CharacterDraft) {
  return offered(draft).filter(({ choice }) => choice.type === 'pick' && choice.grantAs === 'mastery');
}

const of = (classId: string) => characters.find((character) => character.classId === classId)!.draft;
const issuesOf = (character: CharacterDraft) =>
  creationSteps.flatMap((step) => validateStep({ workflow: 'create', step, character }, host));

describe('weapon mastery choices', () => {
  it.each([1, 4, 10, 16])('can be changed after a Long Rest at level %i', (level) => {
    for (const { classId, draft } of characters) {
      const marked = offered({ ...draft, level }).filter(
        ({ choice }) => choice.type === 'pick' && choice.grantAs === 'mastery' && changesOf(choice).length > 0,
      );
      const masteries = masteryChoices({ ...draft, level });

      expect(marked.map(({ key }) => key)).toEqual(masteries.map(({ key }) => key));
      expect(masteries.length > 0).toBe(withMastery.includes(classId));
      expect(masteries.map(({ choice }) => changesOf(choice).map(({ at }) => at))).toEqual(
        masteries.map(() => ['long-rest']),
      );
    }
  });

  it.each([
    { classId: 'barbarian', level: 1, labels: ['Weapon Mastery'] },
    { classId: 'barbarian', level: 4, labels: ['Weapon Mastery', 'Weapon Mastery (Level 4)'] },
    {
      classId: 'fighter',
      level: 16,
      labels: ['Weapon Mastery', ...[4, 10, 16].map((level) => `Weapon Mastery (Level ${level})`)],
    },
    { classId: 'paladin', level: 16, labels: ['Weapon Mastery'] },
    { classId: 'ranger', level: 16, labels: ['Weapon Mastery'] },
    { classId: 'rogue', level: 16, labels: ['Weapon Mastery'] },
  ])('of a $classId of level $level are told apart by their labels', ({ classId, level, labels }) => {
    const choices = masteryChoices({ ...of(classId), level });

    expect(choices.map(({ choice }) => choice.label!.en)).toEqual(labels);
  });

  it('names the level in German too', () => {
    const [first] = masteryChoices({ ...of('fighter'), level: 4 });

    expect(first!.choice.label!.de).toBe('Waffenbeherrschung');
    expect(masteryChoices({ ...of('fighter'), level: 4 })[1]!.choice.label!.de).toBe('Waffenbeherrschung (Stufe 4)');
  });

  function swapped(draft: CharacterDraft, howMany: number) {
    const choices = { ...draft.choices };
    const [first] = masteryChoices(draft);
    const taken = new Set(masteryChoices(draft).flatMap(({ key }) => draft.choices[key]!.entries!));
    const free = ofType(packEntries, 'weapon')
      .filter(({ id }) => !taken.has(id))
      .filter(({ tags }) => tags?.includes('simple'))
      .map(({ id }) => id);
    const picked = draft.choices[first!.key]!.entries!;
    choices[first!.key] = { entries: picked.map((id, index) => (index < howMany ? free[index]! : id)) };
    return { draft: { ...draft, choices }, key: first!.key };
  }

  it.each([
    { classId: 'barbarian', howMany: 1 },
    { classId: 'fighter', howMany: 1 },
    { classId: 'fighter', howMany: 3 },
    { classId: 'paladin', howMany: 2 },
    { classId: 'ranger', howMany: 1 },
    { classId: 'rogue', howMany: 2 },
  ])('pass every step of create after $howMany swaps of a $classId', ({ classId, howMany }) => {
    const before = of(classId);
    const { draft, key } = swapped(before, howMany);

    expect(issuesOf(before)).toEqual([]);
    expect(issuesOf(draft)).toEqual([]);
    const text = deriveStats(draft, host).texts!.weaponMasteries!.en!;
    for (const id of draft.choices[key]!.entries!) {
      expect(text).toContain(packEntries.find((entry) => entry.id === id)!.name.en);
    }
  });

  it('refuse a weapon that another choice already has', () => {
    const draft = of('fighter');
    const [first, second] = masteryChoices(draft);
    const taken = draft.choices[second!.key]!.entries![0]!;
    const choices = {
      ...draft.choices,
      [first!.key]: { entries: [taken, ...draft.choices[first!.key]!.entries!.slice(1)] },
    };

    expect(issuesOf({ ...draft, choices }).map(({ code }) => code)).toContain('not-allowed');
  });
});
