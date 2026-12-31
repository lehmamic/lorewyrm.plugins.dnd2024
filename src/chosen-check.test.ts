import type { Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { chosenProblems } from './test/chosen-check';
import { packEntries } from './test/pack';

const text = (en: string, de = 'Tu es.') => ({ en, de });

function invented(slug: string, actions: unknown[], rest: Partial<Entry> = {}): Entry {
  return { id: `dnd-2024:feature:${slug}`, type: 'feature', name: text(slug), data: { actions }, ...rest };
}

const pick = (id: string) => ({ id, type: 'pick' as const, count: 1, options: [{ id: 'one' }] });
const withChoice = { choices: [pick('glass')] };

describe('the check of the choices that actions name', () => {
  it('passes for every entry of the SRD pack', () => {
    expect(chosenProblems(packEntries)).toEqual([]);
  });

  it.each([
    { why: 'an entry with a choice', action: { id: 'use', text: text('Use.') }, rest: withChoice },
    {
      why: 'a choice of a later level',
      action: { id: 'use', text: text('Use.') },
      rest: { progression: { track: 'level', max: 20, steps: [{ at: 2, choices: [pick('glass')] }] } },
    },
    { why: 'an English text of a choice', action: { id: 'use', text: text('Cast the Chosen spell.') }, rest: {} },
    { why: 'a German condition of a choice', action: { id: 'use', text: text('Use.'), condition: text('x', 'Gewählt') }, rest: {} },
  ])('fails when an action of $why states nothing', ({ action, rest }) => {
    expect(chosenProblems([invented('glass', [action], rest)])).toEqual([
      'dnd-2024:feature:glass#use: states no chosen',
    ]);
  });

  it('fails when the option of an action brings a further choice', () => {
    const options = [{ id: 'one', grants: [{ type: 'choice' as const, choice: pick('inner') }] }, { id: 'two' }];
    const actions = options.map(({ id }) => ({ id, text: text('Use.'), option: { choice: 'glass', option: id } }));
    const entry = invented('glass', actions, { choices: [{ ...pick('glass'), options }] });

    expect(chosenProblems([entry])).toEqual(['dnd-2024:feature:glass#one: states no chosen']);
  });

  it('fails for a choice whose picks have no name', () => {
    const roll = { id: 'glass', type: 'roll' as const, dice: '1d4', targets: ['str'] };
    const entry = invented('glass', [{ id: 'use', text: text('Use.'), chosen: [{ choice: 'glass' }] }], {
      choices: [roll],
    });

    expect(chosenProblems([entry])).toEqual(['dnd-2024:feature:glass#use: dnd-2024:feature:glass has no choice glass']);
  });

  it('fails for a reference that leads nowhere', () => {
    const entry = invented('glass', [
      { id: 'id', text: text('Use.'), chosen: [{ choice: 'sand' }] },
      { id: 'entry', text: text('Use.'), chosen: [{ choice: 'glass', entry: 'dnd-2024:feature:none' }] },
      { id: 'shape', text: text('Use.'), chosen: 'glass' },
    ], withChoice);

    expect(chosenProblems([entry])).toEqual([
      'dnd-2024:feature:glass#id: dnd-2024:feature:glass has no choice sand',
      'dnd-2024:feature:glass#entry: dnd-2024:feature:none has no choice glass',
      'dnd-2024:feature:glass#shape: chosen is invalid',
    ]);
  });

  it('passes for a stated choice, a nested one, a choice made in play, and an action of one option', () => {
    const nested = {
      choices: [
        {
          ...pick('glass'),
          options: [{ id: 'one', grants: [{ type: 'choice' as const, choice: pick('inner') }] }, { id: 'two' }],
        },
      ],
    };
    const entry = invented(
      'glass',
      [
        { id: 'named', text: text('Use.'), chosen: [{ choice: 'inner' }] },
        { id: 'played', text: text('Use the chosen one.'), chosen: [] },
        { id: 'option', text: text('Use.'), option: { choice: 'glass', option: 'two' } },
      ],
      nested,
    );
    const other = invented('user', [{ id: 'use', text: text('Use.'), chosen: [{ choice: 'inner', entry: entry.id }] }]);

    expect(chosenProblems([entry, other])).toEqual([]);
  });
});
