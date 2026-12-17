import { describe, expect, it } from 'vitest';

import { validateChoices } from './choices';
import { fighter, testHost } from './test/characters';

const skills = 'dnd-2024:class:fighter#skills';

describe('validateChoices', () => {
  it('reports a missing skill pick of the class at level 1', () => {
    expect(validateChoices(fighter(), testHost())).toEqual([{ choice: skills, code: 'missing' }]);
  });

  it('accepts two skills from the class list', () => {
    const draft = fighter({
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception'] } },
    });

    expect(validateChoices(draft, testHost())).toEqual([]);
  });

  it('reports too many skills', () => {
    const draft = fighter({
      choices: {
        [skills]: {
          entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception', 'dnd-2024:skill:history'],
        },
      },
    });

    expect(validateChoices(draft, testHost())).toEqual([
      { choice: skills, code: 'count-mismatch', params: { min: 2, max: 2 } },
    ]);
  });

  it('reports a skill outside the class list', () => {
    const draft = fighter({
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:arcana'] } },
    });

    expect(validateChoices(draft, testHost())).toEqual([
      { choice: skills, code: 'not-allowed', params: { entries: 'dnd-2024:skill:arcana' } },
    ]);
  });

  it('asks for the feat once the class reaches level 4', () => {
    const draft = fighter({
      level: 4,
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception'] } },
    });

    expect(validateChoices(draft, testHost())).toEqual([{ choice: 'dnd-2024:class:fighter#feat-4', code: 'missing' }]);
  });
});
