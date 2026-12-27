import { describe, expect, it } from 'vitest';

import { pack } from './test/pack';

const sections = pack.sheet!.sections.filter(({ tab }) => tab === 'background');
const step = pack.workflows!.find(({ id }) => id === 'create')!.steps.find(({ id }) => id === 'details')!;

describe('the background tab', () => {
  it('has its sections and fields in order', () => {
    expect(sections.map(({ id, fields }) => [id, fields.map((field) => field.id)])).toEqual([
      ['background', ['background', 'scores', 'feat', 'skills', 'tools']],
      [
        'person',
        ['alignment', 'faith', 'gender', 'age', 'height', 'weight', 'eyes', 'hair', 'skin', 'aliases', 'size'],
      ],
      ['personality', ['personality']],
      ['appearance', ['appearance']],
      ['backstory', ['backstory']],
    ]);
  });

  it('groups every detail of the step except the alignment in a section that lists it', () => {
    const [alignment, ...grouped] = step.fields!;
    const unlisted = grouped.filter(
      ({ id, section }) =>
        !sections.find((other) => other.id === section)?.fields.some(({ bind }) => bind === `data.details.${id}`),
    );

    expect([alignment!.id, alignment!.section]).toEqual(['alignment', undefined]);
    expect(unlisted).toEqual([]);
  });

  it('keeps the ids and lengths of the stored texts', () => {
    const lengths = Object.fromEntries(step.fields!.map(({ id, maxLength }) => [id, maxLength]));

    expect(lengths).toMatchObject({ appearance: 2000, personality: 2000, backstory: 10000 });
    expect(Object.keys(lengths)).toContain('alignment');
  });
});
