import { describe, expect, it } from 'vitest';

import type { ChoiceSelection, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const feat = id('feat:glass-insight');
const sharpened: Entry = {
  id: feat,
  type: 'feat',
  name: { en: 'Glass Insight' },
  data: { choiceRules: [{ choice: 'skill', ifAlready: 'expertise' }] },
  choices: [{ id: 'skill', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'proficiency' }],
};
const host = testHost({ extra: [sharpened] });

function fighterPicking(skill: string) {
  return fighter({
    level: 5,
    entries: [{ id: id('class:fighter') }, { id: feat }],
    choices: {
      [`${id('class:fighter')}#skills`]: picks('skill:perception', 'skill:insight'),
      [`${feat}#skill`]: picks(skill),
    },
  });
}

describe('a pick whose rule gives expertise if the character is already proficient', () => {
  it('gives expertise in a skill the character is already proficient in', () => {
    const draft = fighterPicking('skill:perception');

    expect(deriveStats(draft, host).values['skill.perception']).toBe(6);
    const issues = validateStep({ workflow: 'create', step: 'class', character: draft }, host);

    expect(issues.filter(({ choice }) => choice === `${feat}#skill`)).toEqual([]);
  });

  it('gives proficiency in a skill the character is not proficient in yet', () => {
    expect(deriveStats(fighterPicking('skill:survival'), host).values['skill.survival']).toBe(3);
  });
});

describe('a pick whose rule gives expertise in a skill with expertise from elsewhere', () => {
  const keen: Entry = {
    id: id('feat:glass-keen-ear'),
    type: 'feat',
    name: { en: 'Glass Keen Ear' },
    grants: [{ type: 'entry', entry: id('skill:perception'), as: 'expertise' }],
  };
  const keenHost = testHost({ extra: [sharpened, keen] });
  const draft = (skill: string) => {
    const plain = fighterPicking(skill);
    return { ...plain, entries: [...plain.entries, { id: keen.id }] };
  };
  const request = (skill: string) => ({ workflow: 'create', step: 'class', character: draft(skill) });

  it('is not offered', () => {
    const offer = options(request('skill:insight'), keenHost).choices!.find(({ key }) => key === `${feat}#skill`)!;
    const { exceptIds = [] } = offer.choice.type === 'pick' ? (offer.choice.from ?? {}) : {};

    expect(exceptIds).toContain(id('skill:perception'));
    expect(exceptIds).not.toContain(id('skill:insight'));
  });

  it('is refused', () => {
    const issuesOf = (skill: string) =>
      validateStep(request(skill), keenHost).filter(({ choice }) => choice === `${feat}#skill`);

    expect(issuesOf('skill:perception')).not.toEqual([]);
    expect(issuesOf('skill:insight')).toEqual([]);
  });
});
