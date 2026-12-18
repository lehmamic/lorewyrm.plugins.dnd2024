import { describe, expect, it } from 'vitest';

import type { Choice } from '@dm-tool/system-api';

import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;

const skills = 'dnd-2024:class:fighter#skills';
const soldierScores = 'dnd-2024:background:soldier#ability-scores';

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
    const offered = options(request('choices'), testHost()).choices!;

    const ids = (offered.find(({ key }) => key === skills)!.choice as PickChoice).from!.ids!;
    expect(offered.map(({ key }) => key)).toEqual([skills, soldierScores]);
    expect(ids).not.toContain('dnd-2024:skill:athletics');
    expect(ids).not.toContain('dnd-2024:skill:intimidation');
    expect(ids).toContain('dnd-2024:skill:perception');
  });

  it('keeps the skills picked in the same choice', () => {
    const offered = options(request('choices', soldier(['perception'])), testHost()).choices!;

    expect((offered[0]!.choice as PickChoice).from!.ids).toContain('dnd-2024:skill:perception');
  });

  it('adds nothing to the other steps', () => {
    expect(options(request('class'), testHost())).toEqual({});
  });
});

describe('validateStep', () => {
  it('asks for a class and a background in the language of the host', () => {
    const empty = fighter({ entries: [] });

    expect(validateStep(request('class', empty), testHost())).toEqual([
      { code: 'missing-class', message: 'Choose a class.' },
    ]);
    expect(validateStep(request('background', empty), testHost({ locale: 'de' }))).toEqual([
      { code: 'missing-background', message: 'Wähle einen Hintergrund.' },
    ]);
  });

  it('names the ability that is out of range or missing', () => {
    const issues = validateStep(
      request('abilities', fighter({ values: { str: 21, dex: 3, con: 20, int: 2, wis: 10 } })),
      testHost(),
    );

    expect(issues.map(({ value }) => value)).toEqual(['str', 'int', 'cha']);
  });

  it('refuses a skill the background grants after a change of background', () => {
    expect(validateStep(request('choices', soldier(['athletics', 'perception'])), testHost())).toEqual([
      { code: 'not-allowed', choice: skills, message: 'Skills: one of the picks is not available.' },
    ]);
  });

  it('accepts a complete character', () => {
    const complete = soldier(['history', 'perception']);

    for (const step of ['class', 'background', 'abilities', 'choices', 'equipment', 'review']) {
      expect(validateStep(request(step, complete), testHost())).toEqual([]);
    }
  });
});
