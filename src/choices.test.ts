import { describe, expect, it } from 'vitest';

import type { CharacterDraft } from '@lorewyrm/plugin-api';

import { validateChoices } from './choices';
import { fighter, testHost } from './test/characters';

const skills = 'dnd-2024:class:fighter#skills';
const feat = 'dnd-2024:class:fighter#feat-4';

function issuesOf(draft: CharacterDraft, key: string) {
  return validateChoices(draft, testHost()).filter(({ choice }) => choice === key);
}

describe('validateChoices', () => {
  it('reports a missing skill pick of the class at level 1', () => {
    expect(issuesOf(fighter(), skills)).toEqual([{ choice: skills, code: 'missing' }]);
  });

  it('accepts two skills from the class list', () => {
    const draft = fighter({
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception'] } },
    });

    expect(issuesOf(draft, skills)).toEqual([]);
  });

  it('reports too many skills', () => {
    const draft = fighter({
      choices: {
        [skills]: {
          entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception', 'dnd-2024:skill:history'],
        },
      },
    });

    expect(issuesOf(draft, skills)).toEqual([{ choice: skills, code: 'count-mismatch', params: { min: 2, max: 2 } }]);
  });

  it('reports a skill outside the class list', () => {
    const draft = fighter({
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:arcana'] } },
    });

    expect(issuesOf(draft, skills)).toEqual([
      { choice: skills, code: 'not-allowed', params: { entries: 'dnd-2024:skill:arcana' } },
    ]);
  });

  it('asks for the feat once the class reaches level 4', () => {
    const draft = fighter({
      level: 4,
      choices: { [skills]: { entries: ['dnd-2024:skill:athletics', 'dnd-2024:skill:perception'] } },
    });

    expect(issuesOf({ ...draft, level: 3 }, feat)).toEqual([]);
    expect(issuesOf(draft, feat)).toEqual([{ choice: feat, code: 'missing' }]);
  });
});
