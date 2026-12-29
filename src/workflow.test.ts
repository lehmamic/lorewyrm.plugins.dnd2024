import { describe, expect, it } from 'vitest';

import type { Choice } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { pack } from './test/pack';
import { options, validateStep } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;

const skills = 'dnd-2024:class:fighter#skills';
const languages = 'create#languages';
const soldierScores = 'dnd-2024:background:soldier#ability-scores';
const soldierTool = 'dnd-2024:background:soldier#tool';
const weaponMastery = 'dnd-2024:class:fighter#weapon-mastery-1';
const fightingStyle = 'dnd-2024:feature:fighter-fighting-style#fighting-style';

function soldier(picked: string[] = []) {
  return fighter({
    entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:background:soldier' }],
    choices: {
      [soldierScores]: { assign: { str: 2, con: 1 } },
      ...(picked.length > 0 ? { [skills]: { entries: picked.map((slug) => `dnd-2024:skill:${slug}`) } } : {}),
    },
  });
}

function request(step: string, character = soldier()) {
  return { workflow: 'create', step, character };
}

describe('options', () => {
  it('leaves out class skills the background already grants', () => {
    const offered = options(request('class'), testHost()).choices!;

    const ids = (offered[0]!.choice as PickChoice).from!.ids!;
    expect(offered[0]!.key).toBe(skills);
    expect(ids).not.toContain('dnd-2024:skill:athletics');
    expect(ids).not.toContain('dnd-2024:skill:intimidation');
    expect(ids).toContain('dnd-2024:skill:perception');
  });

  it('keeps the skills picked in the same choice', () => {
    const offered = options(request('class', soldier(['perception'])), testHost()).choices!;

    expect((offered[0]!.choice as PickChoice).from!.ids).toContain('dnd-2024:skill:perception');
  });

  it('shows each choice in its step', () => {
    const keysOf = (step: string) => options(request(step), testHost()).choices!.map(({ key }) => key);

    expect(keysOf('class')).toEqual([skills, weaponMastery, fightingStyle]);
    expect(keysOf('background')).toEqual([soldierTool]);
    expect(keysOf('species')).toEqual([languages]);
    expect(keysOf('abilities')).toEqual(['create#ability-method', soldierScores]);
    expect(keysOf('details')).toEqual(['create#alignment']);
  });

  it('asks the class choices of its features in the step of the class, also those that need proficiencies', () => {
    const picked = ['dnd-2024:skill:stealth', 'dnd-2024:skill:perception'];
    const rogue = fighter({
      entries: [{ id: 'dnd-2024:class:rogue' }],
      choices: { 'dnd-2024:class:rogue#skills': { entries: picked } },
    });

    const { states } = options(request('class', rogue), testHost());

    const [lock] = states!['dnd-2024:feature:rogue-expertise#expertise']!.limits!;
    expect(lock).toMatchObject({ max: 0, reason: 'You are not proficient in this skill.' });
    expect(lock!.options).toContain('dnd-2024:skill:arcana');
    expect(lock!.options.filter((id) => picked.includes(id))).toEqual([]);
  });
});

describe('the states of species options', () => {
  const species = (id: string) =>
    fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id: `dnd-2024:species:${id}` }] });

  it('explains the options of the choices offered in the species step', () => {
    const { choices, states } = options(request('species', species('elf')), testHost({ locale: 'de' }));

    expect(Object.keys(states!)).toEqual(['dnd-2024:species:elf#lineage', 'dnd-2024:species:elf#keen-senses', languages]);
    expect(choices!.map(({ key }) => key)).toEqual(expect.arrayContaining(Object.keys(states!)));
    const spells = options(request('spells', species('elf')), testHost({ locale: 'de' }));
    expect(Object.keys(spells.states!)).toContain('dnd-2024:species:elf#spellcasting-ability');
    expect(Object.keys(states!['dnd-2024:species:elf#lineage']!.options!)).toEqual(['drow', 'wood-elf']);
  });

  it('says in the species step that a picked skill gives proficiency', () => {
    const { states } = options(request('species', species('human')), testHost());

    expect(states!['dnd-2024:species:human#skillful']).toMatchObject({
      description: 'You gain proficiency in what you pick.',
    });
    expect(Object.keys(states!)).toContain(languages);
  });

  it('explains the open choices of the species at a level up', () => {
    const character = { ...species('dragonborn'), level: 2 };

    const { states } = options({ workflow: 'level-up', step: 'features', character }, testHost());

    expect(Object.keys(states!).filter((key) => key.startsWith('dnd-2024:species:'))).toEqual([
      'dnd-2024:species:dragonborn#draconic-ancestry',
    ]);
  });
});

describe('validateStep', () => {
  it('asks for a class, a background and a species in the language of the host', () => {
    const empty = fighter({ entries: [] });

    expect(validateStep(request('class', empty), testHost())).toEqual([
      { code: 'missing-class', message: 'Choose a class.' },
    ]);
    expect(validateStep(request('background', empty), testHost({ locale: 'de' }))).toEqual([
      { code: 'missing-background', message: 'Wähle einen Hintergrund.' },
    ]);
    expect(validateStep(request('species', empty), testHost())).toContainEqual({
      code: 'missing-species',
      message: 'Choose a species.',
    });
  });

  it('refuses a skill the background grants after a change of background', () => {
    const issues = validateStep(request('class', soldier(['athletics', 'perception'])), testHost());

    expect(issues.filter(({ choice }) => choice === skills)).toEqual([
      {
        code: 'not-allowed',
        choice: skills,
        message: 'Skills: one of the picks is not available or you already have it.',
      },
    ]);
  });

  it('accepts a complete character', () => {
    const complete = soldier(['history', 'perception']);
    complete.entries.push({ id: 'dnd-2024:species:orc' });
    complete.choices[languages] = { entries: ['dnd-2024:language:elvish', 'dnd-2024:language:giant'] };
    complete.choices['create#ability-method'] = { options: ['standard-array'] };
    complete.choices['create#standard-array'] = { assign: { str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12 } };

    complete.choices[soldierTool] = { entries: ['dnd-2024:tool:dice'] };
    complete.choices['dnd-2024:background:soldier#equipment'] = { options: ['b'] };
    complete.choices['dnd-2024:class:fighter#equipment'] = { options: ['a'] };
    complete.choices[fightingStyle] = { entries: ['dnd-2024:feat:defense'] };
    complete.choices['create#alignment'] = { options: ['neutral'] };
    complete.choices[weaponMastery] = {
      entries: ['dnd-2024:weapon:greatsword', 'dnd-2024:weapon:flail', 'dnd-2024:weapon:javelin'],
    };

    const steps = ['class', 'background', 'species', 'abilities', 'equipment', 'spells', 'details', 'review'];
    for (const step of steps) {
      expect(validateStep(request(step, complete), testHost()), step).toEqual([]);
    }
  });
});

describe('the review steps', () => {
  const reviews = pack.workflows!.map(({ id, steps }) => ({
    id,
    review: steps.find(({ kind }) => kind === 'review')!,
  }));

  it.each(reviews)('lists only labelled values the character has ($id)', ({ review }) => {
    const { values, texts, resources } = deriveStats(fighter(), testHost());
    const known = { level: 1, ...values, ...texts, ...resources };

    expect(review.values).toContain('hitDice');
    for (const key of review.values!) {
      expect(known, key).toHaveProperty([key]);
      expect(pack.values, key).toHaveProperty([key]);
    }
  });
});
