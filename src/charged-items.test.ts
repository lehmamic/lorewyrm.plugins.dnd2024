import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { actionsOf } from './action-rules';
import { pack, packEntries } from './test/pack';

const items = packEntries.filter(({ type }) => type === 'magic-item');
const namesCharges = ({ description }: Entry) =>
  /\bcharges?\b/i.test(description?.en ?? '') || /\bLadung(en)?\b/.test(description?.de ?? '');
const charged = items.filter(namesCharges);

const countersOf = (entry: Entry) => {
  const { actions, uses } = actionsOf(entry);
  return uses.filter(({ resource }) => actions.some((action) => action.resource === resource && action.charges));
};
const isShownByForms = ({ id }: Entry) => {
  const forms = charged.filter(({ data }) => data?.base === id);
  return forms.length > 0 && forms.every((form) => countersOf(form).length > 0);
};
const withCounter = charged.filter((entry) => countersOf(entry).length > 0);

/** The highest number of charges in the text, such as 9 for "1d8 + 1 charges". */
function mostCharges({ description }: Entry): number {
  const named = description!.en!.matchAll(/(\d+)(?:d(\d+)(?:\s*\+\s*(\d+))?)?\s+charges?\b/gi);
  return Math.max(...[...named].map(([, count, sides = '1', plus = '0']) => Number(count) * Number(sides) + Number(plus)));
}

describe('the magic items of the SRD whose text names charges', () => {
  it('are found', () => {
    expect(charged.length).toBeGreaterThan(50);
  });

  it('all have a counter that an action spends', () => {
    const missing = charged.filter((entry) => !withCounter.includes(entry) && !isShownByForms(entry));

    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('have the maximum of their text', () => {
    const wrong = withCounter.flatMap((entry) =>
      countersOf(entry)
        .filter(({ max }) => max.kind !== 'fixed' || max.amount !== mostCharges(entry))
        .map(({ max }) => `${entry.id}: ${JSON.stringify(max)}, the text says ${mostCharges(entry)}`),
    );

    expect(wrong).toEqual([]);
  });

  it('come back by hand and not with a rest', () => {
    const rested = withCounter.filter((entry) => countersOf(entry).some(({ regains }) => !regains?.en || !regains.de));

    expect(rested.map(({ id }) => id)).toEqual([]);
  });

  it('have a name for the counters of four copies', () => {
    const resources = [...new Set(withCounter.flatMap((entry) => countersOf(entry).map(({ resource }) => resource)))];
    const keys = resources.flatMap((resource) => [resource, ...[2, 3, 4].map((copy) => `${resource}.copy${copy}`)]);
    const unnamed = keys.filter((key) => !pack.values?.[key]?.label.en || !pack.values[key].label.de);

    expect(unnamed).toEqual([]);
  });
});
