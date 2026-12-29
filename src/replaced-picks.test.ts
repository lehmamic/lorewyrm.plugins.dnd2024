import { describe, expect, it } from 'vitest';

import type { CharacterDraft, ChoiceSelection } from '@lorewyrm/plugin-api';

import { testHost } from './test/characters';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const host = testHost();

function character(level: number, entries: string[], choices: Record<string, ChoiceSelection>): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level,
    values: { str: 13, dex: 14, con: 12, int: 14, wis: 12, cha: 16 },
    choices: Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection])),
    entries: entries.map((local) => ({ id: id(local) })),
  };
}

type Case = {
  name: string;
  step: string;
  level: number;
  entries: string[];
  before: Record<string, ChoiceSelection>;
  change: Record<string, ChoiceSelection>;
  key: string;
  gone: string;
  reason: string;
};

const cases: Case[] = [
  {
    name: 'the cantrip of an invocation',
    step: 'spells',
    level: 2,
    entries: ['class:warlock'],
    before: {
      'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:chill-touch'),
      'class:warlock#eldritch-invocations-2': picks('feature:warlock-agonizing-blast'),
      'feature:warlock-agonizing-blast#cantrip': picks('spell:eldritch-blast'),
    },
    change: { 'class:warlock#cantrips-1': picks('spell:mage-hand', 'spell:chill-touch') },
    key: 'feature:warlock-agonizing-blast#cantrip',
    gone: 'spell:eldritch-blast',
    reason: 'You don’t know this cantrip.',
  },
  {
    name: 'the cantrip that an option of the species gave',
    step: 'spells',
    level: 2,
    entries: ['class:warlock', 'species:tiefling'],
    before: {
      'species:tiefling#legacy': { options: ['chthonic'] },
      'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:mage-hand'),
      'class:warlock#eldritch-invocations-2': picks('feature:warlock-agonizing-blast'),
      'feature:warlock-agonizing-blast#cantrip': picks('spell:chill-touch'),
    },
    change: { 'species:tiefling#legacy': { options: ['infernal'] } },
    key: 'feature:warlock-agonizing-blast#cantrip',
    gone: 'spell:chill-touch',
    reason: 'You don’t know this cantrip.',
  },
  {
    name: 'the skill of an Expertise',
    step: 'class',
    level: 1,
    entries: ['class:rogue'],
    before: {
      'class:rogue#skills': picks('skill:stealth', 'skill:acrobatics', 'skill:athletics', 'skill:insight'),
      'feature:rogue-expertise#expertise': picks('skill:stealth', 'skill:insight'),
    },
    change: {
      'class:rogue#skills': picks('skill:deception', 'skill:acrobatics', 'skill:athletics', 'skill:insight'),
    },
    key: 'feature:rogue-expertise#expertise',
    gone: 'skill:stealth',
    reason: 'You are not proficient in this skill.',
  },
];

describe('a finished character', () => {
  const requestOf = (workflow: string, { step }: Case, draft: CharacterDraft, before: CharacterDraft) => ({
    workflow,
    step,
    character: draft,
    kept: { choices: before.choices, entries: before.entries.map((entry) => entry.id) },
  });

  for (const workflow of ['change-choices', 'create']) {
    it.each(cases)(`reports in ${workflow} that the player took $name away`, (found) => {
      const before = character(found.level, found.entries, found.before);
      const after = character(found.level, found.entries, { ...found.before, ...found.change });
      const issuesOf = (draft: CharacterDraft) =>
        validateStep(requestOf(workflow, found, draft, before), host).filter(({ choice }) => choice === id(found.key));
      const { choices, states } = options(requestOf(workflow, found, after, before), host);

      expect(issuesOf(before)).toEqual([]);
      expect(issuesOf(after)).toMatchObject([{ code: 'not-allowed' }]);
      expect(choices?.map(({ key }) => key)).toContain(id(found.key));
      expect(states?.[id(found.key)]?.limits).toContainEqual({
        options: [id(found.gone)],
        max: 0,
        sparesKept: false,
        reason: found.reason,
      });
    });
  }

  it('keeps a pick that did not fit before either', () => {
    const [found] = cases;
    const stored = { ...found!.before, 'feature:warlock-agonizing-blast#cantrip': picks('spell:poison-spray') };
    const before = character(2, found!.entries, stored);
    const after = character(2, found!.entries, { ...stored, ...found!.change });

    expect(
      validateStep(requestOf('change-choices', found!, after, before), host).map(({ choice }) => choice),
    ).not.toContain(id(found!.key));
  });
});
