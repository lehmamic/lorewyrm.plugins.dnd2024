import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { testHost } from './test/characters';
import { leveled } from './test/leveled';
import { isRefusedByLimits, issuesAt } from './test/swaps';
import { options } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const text = (en: string) => ({ en, de: en });
const forms = (choice: string) => `${id('feature:druid-wild-shape')}#${choice}`;

const [wolf, rat, bear, pteranodon, boar, whale, elephant] = [
  'wolf',
  'rat',
  'brown-bear',
  'pteranodon',
  'giant-boar',
  'killer-whale',
  'elephant',
].map((slug) => id(`monster:${slug}`)) as [string, string, string, string, string, string, string];

const glassCircle: Entry = {
  id: id('subclass:glass-circle'),
  type: 'subclass',
  name: text('Glass Circle'),
  data: {
    class: 'druid',
    listLimits: [
      {
        list: 'druid-known-forms',
        byLevel: { '4': { maxChallengeRating: '2' }, '7': { maxChallengeRating: '4' } },
      },
    ],
  },
};

const paneWings: Entry = {
  id: id('feature:pane-wings'),
  type: 'feature',
  name: text('Pane Wings'),
  data: { listLimits: [{ list: 'druid-known-forms', byLevel: { '4': { maxChallengeRating: '1', flySpeed: true } } }] },
};

const paneCircle: Entry = {
  id: id('subclass:pane-circle'),
  type: 'subclass',
  name: text('Pane Circle'),
  tags: ['druid'],
  data: { class: 'druid' },
  progression: {
    track: 'level',
    max: 20,
    steps: [{ at: 3, grants: [{ type: 'entry', entry: paneWings.id }] }],
  },
};

const host = testHost({ extra: [glassCircle, paneWings, paneCircle] });

function druid(level: number, entries: Entry[] = [], others = 0): CharacterDraft {
  const blocks: [string, number][] = [['druid', level]];
  const draft = leveled(others > 0 ? [...blocks, ['fighter', others]] : blocks);
  return { ...draft, entries: [...draft.entries, ...entries.map((entry) => ({ id: entry.id }))] };
}

function reasonsFor(character: CharacterDraft, ids: string[], key = forms('known-forms'), on = host) {
  const { states } = options({ workflow: 'change-choices', step: 'class', character }, on);
  const locks = (states?.[key]?.limits ?? []).filter(({ max }) => max === 0);
  return ids.map((wanted) => locks.find((lock) => lock.options.includes(wanted))?.reason);
}

const above = (rating: string) => expect.stringMatching(new RegExp(`Challenge Rating.* ${rating}\\b`));

describe('the limits that another entry replaces', () => {
  it('leave the limits of the choice alone without the entry', () => {
    expect(reasonsFor(druid(4), [wolf, bear, boar])).toEqual([undefined, above('1/2'), above('1/2')]);
  });

  it('allow what the entry allows, and lock what is still above it', () => {
    expect(reasonsFor(druid(4, [glassCircle]), [bear, boar, whale])).toEqual([undefined, undefined, above('2')]);
    expect(reasonsFor(druid(7, [glassCircle]), [whale, elephant])).toEqual([undefined, undefined]);
  });

  it('leave the limits of the choice below the first level of the entry', () => {
    expect(reasonsFor(druid(3, [glassCircle]), [wolf, bear])).toEqual([undefined, above('1/4')]);
  });

  it('keep a limit that the entry leaves out', () => {
    expect(reasonsFor(druid(4, [glassCircle]), [pteranodon])).toEqual([expect.stringMatching(/Fly Speed/)]);
  });

  it('count the level of the class of the choice in a multiclass character', () => {
    expect(reasonsFor(druid(3, [glassCircle], 4), [bear])).toEqual([above('1/4')]);
    expect(reasonsFor(druid(4, [glassCircle], 4), [boar, whale])).toEqual([undefined, above('2')]);
  });

  it.each([
    ['the higher rating first', [glassCircle, paneWings]],
    ['the higher rating last', [paneWings, glassCircle]],
  ])('take the least strict value of several entries, with %s', (_, entries) => {
    expect(reasonsFor(druid(4, entries), [pteranodon, boar, whale])).toEqual([undefined, undefined, above('2')]);
  });

  it.each([
    ['refuse', 'without', [], ['not-allowed']],
    ['accept', 'with', [glassCircle], []],
  ])('%s the form at a level-up %s the entry', (_, __, entries, codes) => {
    const before = druid(3, entries);
    const key = forms('known-forms-4');
    const request = {
      workflow: 'level-up',
      step: 'features',
      character: { ...druid(4, entries), choices: { [key]: { entries: [bear, rat] } } },
      kept: { choices: before.choices, entries: [] },
    };

    expect(issuesAt(request, key, host)).toEqual(codes);
    expect(isRefusedByLimits(request, key, host)).toBe(codes.length > 0);
  });

  it.each([
    ['refuse', 'without the subclass', {}, ['not-allowed']],
    ['accept', 'with a subclass whose feature allows it', { [`${id('class:druid')}#subclass`]: { entries: [paneCircle.id] } }, []],
  ])('%s a form changed after a rest %s', (_, __, subclass, codes) => {
    const key = forms('known-forms');
    const others = ['cat', 'spider', 'riding-horse'].map((slug) => id(`monster:${slug}`));
    const before = { ...subclass, [key]: { entries: [rat, ...others] } };
    const request = {
      workflow: 'change-choices',
      step: 'class',
      character: { ...druid(4), choices: { ...before, [key]: { entries: [bear, ...others] } } },
      kept: { choices: before, entries: [] },
    };

    expect(issuesAt(request, key, host)).toEqual(codes);
  });

  it('change nothing at a choice without byLevel', () => {
    const menagerie: Entry = {
      id: id('feature:glass-menagerie'),
      type: 'feature',
      name: text('Glass Menagerie'),
      data: { listLimits: [{ list: 'glass-forms', byLevel: { '1': { maxChallengeRating: '0' } } }] },
      choices: [
        {
          id: 'shapes',
          type: 'pick',
          count: 1,
          list: 'glass-forms',
          from: { types: ['monster'], tags: ['beast'] },
        },
      ],
    };

    expect(
      reasonsFor(druid(4, [menagerie]), [bear], `${menagerie.id}#shapes`, testHost({ extra: [menagerie] })),
    ).toEqual([undefined]);
  });
});
