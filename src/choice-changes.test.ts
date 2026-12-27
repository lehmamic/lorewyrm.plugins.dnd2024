import { describe, expect, it } from 'vitest';

import { changesFor } from './choice-changes';

const by = 'dnd-2024:feature:glass-study';
const other = 'dnd-2024:feature:glass-recall';
const list = 'glassmage-prepared-spells';
const allowed = (change: string, changeCount?: number, feature = by) => ({
  by: feature as typeof by,
  change: {
    list,
    change,
    ...(changeCount === undefined ? {} : { changeCount }),
  },
});

describe('the changes of a choice and of the entries that allow one for its list', () => {
  it('name the entry that allows a change', () => {
    expect(changesFor([], [allowed('short-rest', 1)])).toEqual([
      { at: 'short-rest', count: 1, feature: by },
      { at: 'long-rest', count: 1, feature: by },
    ]);
  });

  it('keep all picks of one rule against a number of another, per rest', () => {
    expect(changesFor([{ change: 'long-rest' }], [allowed('short-rest', 1)])).toEqual([
      { at: 'short-rest', count: 1, feature: by },
      { at: 'long-rest' },
    ]);
    expect(changesFor([{ change: 'long-rest', changeCount: 1 }], [allowed('long-rest')])).toEqual([
      { at: 'long-rest', feature: by },
    ]);
  });

  it('take the higher of two numbers, whatever comes first', () => {
    const higher = [{ at: 'long-rest', count: 2, feature: other }];

    expect(changesFor([], [allowed('long-rest', 1), allowed('long-rest', 2, other)])).toEqual(higher);
    expect(changesFor([], [allowed('long-rest', 2, other), allowed('long-rest', 1)])).toEqual(higher);
  });

  it('ignore a change that they do not know, and a rule about one option', () => {
    expect(changesFor([{ change: 'level' }, { option: 'glass', change: 'long-rest' }], [allowed('nap')])).toEqual([]);
  });
});
