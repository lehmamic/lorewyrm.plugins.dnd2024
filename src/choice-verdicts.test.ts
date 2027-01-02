import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { deriveStats } from './stats';
import { changeWorkflow } from './step-character';
import { testHost } from './test/characters';
import { keptOf, keptOfLevelUp } from './test/kept';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]) => ({ entries: locals.map(id) });

const sharpEye: Entry = {
  id: id('feat:glass-sharp-eye'),
  type: 'feat',
  name: { en: 'Glass Sharp Eye', de: 'Gläsernes scharfes Auge' },
  tags: ['general'],
  data: { category: 'general', choiceRules: [{ choice: 'expertise', requiresRole: 'proficiency' }] },
  choices: [{ id: 'expertise', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'expertise' }],
};
const steadyMind: Entry = {
  id: id('feat:glass-steady-mind'),
  type: 'feat',
  name: { en: 'Glass Steady Mind', de: 'Gläserner ruhiger Geist' },
  tags: ['general'],
  data: { category: 'general', choiceRules: [{ choice: 'save', lacksRole: 'proficiency' }] },
  choices: [
    {
      id: 'save',
      type: 'pick',
      count: 1,
      from: { types: ['proficiency'], ids: ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => id(`proficiency:save-${a}`)) },
      grantAs: 'proficiency',
    },
  ],
};
const host = testHost({ extra: [sharpEye, steadyMind] });

const rogue = (level: number, choices: CharacterDraft['choices']): CharacterDraft => ({
  systemId: 'dnd-2024',
  level,
  values: { str: 10, dex: 16, con: 13, int: 12, wis: 12, cha: 10 },
  entries: [{ id: id('class:rogue') }],
  choices: {
    [id('class:rogue#skills')]: picks('skill:stealth', 'skill:perception', 'skill:acrobatics', 'skill:insight'),
    ...choices,
  },
});

const wizard = (level: number, choices: CharacterDraft['choices']): CharacterDraft => ({
  systemId: 'dnd-2024',
  level,
  values: { str: 8, dex: 12, con: 13, int: 17, wis: 15, cha: 10 },
  entries: [{ id: id('class:wizard') }],
  choices: {
    [id('class:wizard#skills')]: picks('skill:arcana', 'skill:history'),
    [id('class:wizard#feat-4')]: picks('feat:skilled'),
    [id('feat:skilled#skills-or-tools')]: picks('skill:medicine', 'skill:nature', 'skill:religion'),
    ...choices,
  },
});

type Case = {
  name: string;
  build: (level: number, choices: CharacterDraft['choices']) => CharacterDraft;
  level: number;
  others: CharacterDraft['choices'];
  choice: string;
  answer: { entries: string[] };
  codes: string[];
};

const cases: Case[] = [
  {
    name: 'an early Expertise of a Rogue beside the same expertise from a later feat',
    build: rogue,
    level: 8,
    others: {
      [id('class:rogue#feat-4')]: { entries: [sharpEye.id] },
      [id('feat:glass-sharp-eye#expertise')]: picks('skill:stealth'),
    },
    choice: id('feature:rogue-expertise#expertise'),
    answer: picks('skill:stealth', 'skill:perception'),
    codes: [],
  },
  {
    name: 'an early saving throw that a later feature of the class also gives',
    build: rogue,
    level: 16,
    others: { [id('class:rogue#feat-4')]: { entries: [steadyMind.id] } },
    choice: id('feat:glass-steady-mind#save'),
    answer: picks('proficiency:save-wis'),
    codes: [],
  },
  {
    name: 'an expertise of a Wizard in a skill that a later feat teaches',
    build: wizard,
    level: 6,
    others: {},
    choice: id('feature:wizard-scholar#scholar'),
    answer: picks('skill:medicine'),
    codes: ['not-allowed'],
  },
  {
    name: 'an expertise of a Wizard in a skill of the class',
    build: wizard,
    level: 6,
    others: {},
    choice: id('feature:wizard-scholar#scholar'),
    answer: picks('skill:arcana'),
    codes: [],
  },
];

type Judge = (made: Case) => string[];

const codesOf = (request: Parameters<typeof validateStep>[0], choice: string) =>
  validateStep(request, host)
    .filter((issue) => issue.choice === choice)
    .map(({ code }) => code);

const withAnswer = ({ build, level, others, choice, answer }: Case, at = level) =>
  build(at, { ...others, [choice]: answer });

const workflows: [string, Judge][] = [
  ['create', (made) => codesOf({ workflow: 'create', step: 'class', character: withAnswer(made) }, made.choice)],
  [
    'create at level 20',
    (made) => codesOf({ workflow: 'create', step: 'class', character: withAnswer(made, 20) }, made.choice),
  ],
  [
    'change choices',
    (made) =>
      codesOf(
        {
          workflow: changeWorkflow,
          step: 'class',
          character: withAnswer(made),
          kept: keptOf(made.build(made.level, made.others)),
        },
        made.choice,
      ),
  ],
  [
    'level-up',
    (made) => {
      const before = made.build(made.level - 1, made.others);
      const after = withAnswer(made);
      const character = { ...after, choices: { ...after.choices, 'level-up#class': { entries: [after.entries[0]!.id] } } };
      return codesOf({ workflow: 'level-up', step: 'features', character, kept: keptOfLevelUp(before) }, made.choice);
    },
  ],
];

describe.each(workflows)('%s', (_, judge) => {
  it.each(cases)('judges $name by its own level', (made) => {
    expect(judge(made)).toEqual(made.codes);
  });
});

type Request = Parameters<typeof options>[0];

const pickable = (request: Request, choice: string, among: readonly string[]) => {
  const result = options(request, host);
  const offered = result.choices?.find(({ key }) => key === choice)?.choice;
  if (offered?.type !== 'pick') {
    return undefined;
  }
  const state = result.states?.[choice];
  const locked = new Set([
    ...(offered.from?.exceptIds ?? []),
    ...(state?.limits ?? []).filter(({ max }) => max === 0).flatMap(({ options }) => options),
    ...(state?.owned ?? []).filter(({ repeatable }) => !repeatable).map(({ id }) => id),
  ]);
  const listed = offered.from?.ids;
  return among.filter((option) => (!listed || listed.includes(option)) && !locked.has(option));
};

type Offer = {
  name: string;
  level: number;
  others: CharacterDraft['choices'];
  choice: string;
  among: string[];
  offered: string[];
};

const saves = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((ability) => id(`proficiency:save-${ability}`));
const rogueSkills = ['stealth', 'perception', 'acrobatics', 'insight'].map((skill) => id(`skill:${skill}`));

const offerCases: Offer[] = [
  {
    name: 'a saving throw of an early feat that a later feature of the class gives',
    level: 4,
    others: { [id('class:rogue#feat-4')]: { entries: [steadyMind.id] } },
    choice: id('feat:glass-steady-mind#save'),
    among: saves,
    offered: ['str', 'con', 'wis', 'cha'].map((ability) => id(`proficiency:save-${ability}`)),
  },
  {
    name: 'an early Expertise in a skill that a later feat also makes expert',
    level: 1,
    others: {
      [id('class:rogue#feat-4')]: { entries: [sharpEye.id] },
      [id('feat:glass-sharp-eye#expertise')]: picks('skill:stealth'),
    },
    choice: id('feature:rogue-expertise#expertise'),
    among: rogueSkills,
    offered: rogueSkills,
  },
];

const createAt = (level: number, made: Offer) =>
  pickable({ workflow: 'create', step: 'class', character: rogue(level, made.others) }, made.choice, made.among);

// Why: a level-up cannot reach level 1, so there create at level 1 stands for it.
const levelUpTo = (made: Offer) => {
  if (made.level === 1) {
    return createAt(1, made);
  }
  const after = rogue(made.level, made.others);
  const character = { ...after, choices: { ...after.choices, 'level-up#class': { entries: [id('class:rogue')] } } };
  const kept = keptOfLevelUp(rogue(made.level - 1, {}));
  return pickable({ workflow: 'level-up', step: 'features', character, kept }, made.choice, made.among);
};

const offerWorkflows: [string, (made: Offer) => string[] | undefined][] = [
  ['create at the level of the choice', (made) => createAt(made.level, made)],
  ['create at level 20', (made) => createAt(20, made)],
  [
    'change choices at level 20',
    (made) => {
      const character = rogue(20, made.others);
      const request = { workflow: changeWorkflow, step: 'class', character, kept: keptOf(character) };
      return pickable(request, made.choice, made.among);
    },
  ],
  ['level-up to the level of the choice', levelUpTo],
];

describe.each(offerWorkflows)('%s', (_, offered) => {
  it.each(offerCases)('offers $name as at its own level', (made) => {
    expect(offered(made)).toEqual(made.offered);
  });
});

describe('a stored pick of a choice that is no longer offered', () => {
  const knack: Entry = {
    id: id('feat:glass-knack'),
    type: 'feat',
    name: { en: 'Glass Knack', de: 'Glasgeschick' },
    tags: ['general'],
    data: { category: 'general', choiceRules: [{ choice: 'knack', onlyIf: { value: 'dex', min: 15 } }] },
    choices: [{ id: 'knack', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'proficiency' }],
  };
  const knackHost = testHost({ extra: [knack] });
  const knackKey = `${knack.id}#knack`;
  const fighter = (dex: number): CharacterDraft => ({
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 15, dex, con: 13, int: 10, wis: 12, cha: 8 },
    entries: [{ id: id('class:fighter') }, { id: knack.id }],
    choices: { [knackKey]: picks('skill:arcana') },
  });
  const arcana = (character: CharacterDraft) => deriveStats(character, knackHost).values!['skill.arcana'];
  const offered = (character: CharacterDraft) =>
    ['class', 'background', 'species', 'abilities', 'equipment', 'spells', 'details'].flatMap((step) =>
      (options({ workflow: changeWorkflow, step, character, kept: keptOf(character) }, knackHost).choices ?? []).map(
        ({ key }) => key,
      ),
    );

  it('counts while the choice is offered', () => {
    expect(offered(fighter(16))).toContain(knackKey);
    expect(arcana(fighter(16))).toBe(2);
  });

  it('no longer counts after a correction takes the choice away', () => {
    expect(offered(fighter(12))).not.toContain(knackKey);
    expect(arcana(fighter(12))).toBe(0);
  });

  const chain: Entry = {
    id: id('feat:glass-chain'),
    type: 'feat',
    name: { en: 'Glass Chain', de: 'Glaskette' },
    tags: ['general'],
    data: {
      category: 'general',
      choiceRules: [
        { choice: 'first', onlyIf: { value: 'dex', min: 15 } },
        { choice: 'second', onlyIf: { has: id('skill:arcana') } },
      ],
    },
    choices: [
      { id: 'first', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'proficiency' },
      { id: 'second', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'proficiency' },
    ],
  };
  const chainHost = testHost({ extra: [chain] });
  const chained = (dex: number): CharacterDraft => ({
    ...fighter(dex),
    entries: [{ id: id('class:fighter') }, { id: chain.id }],
    choices: { [`${chain.id}#first`]: picks('skill:arcana'), [`${chain.id}#second`]: picks('skill:history') },
  });
  const skill = (character: CharacterDraft, name: string) =>
    deriveStats(character, chainHost).values![`skill.${name}`];

  it('drops a pick whose choice only the pick of a dropped choice opened', () => {
    expect([skill(chained(16), 'arcana'), skill(chained(16), 'history')]).toEqual([2, 2]);
    expect([skill(chained(12), 'arcana'), skill(chained(12), 'history')]).toEqual([0, 0]);
  });

  it('drops a pick that only meets the rules of its own choice', () => {
    const loop: Entry = {
      ...chain,
      id: id('feat:glass-loop'),
      name: { en: 'Glass Loop', de: 'Glasschleife' },
      data: { category: 'general', choiceRules: [{ choice: 'first', onlyIf: { has: id('skill:arcana') } }] },
      choices: [chain.choices![0]!],
    };
    const character: CharacterDraft = {
      ...fighter(16),
      entries: [{ id: id('class:fighter') }, { id: loop.id }],
      choices: { [`${loop.id}#first`]: picks('skill:arcana') },
    };
    expect(deriveStats(character, testHost({ extra: [loop] })).values!['skill.arcana']).toBe(0);
  });
});
