import { expect, it } from 'vitest';

import { type EntryFilter, matchesFilter } from '@lorewyrm/plugin-api';

import { fitsFilter } from './entry-filter';
import { pack, packEntries } from './test/pack';

function filtersOf(value: unknown): EntryFilter[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const { from } = value as { from?: EntryFilter };
  return [...(from ? [from] : []), ...Object.values(value).flatMap(filtersOf)];
}

it('takes the same entries as the API for every filter of the pack', () => {
  const some = packEntries.filter((_, index) => index % 7 === 0);
  const declared = new Map([pack, ...packEntries].flatMap(filtersOf).map((filter) => [JSON.stringify(filter), filter]));
  const filters: (EntryFilter | undefined)[] = [
    ...declared.values(),
    undefined,
    {},
    { tags: [] },
    { anyTags: [] },
    { ids: [] },
    { types: ['spell'], exceptIds: some.map(({ id }) => id) },
  ];
  const wrong = filters.flatMap((filter) =>
    some
      .filter((entry) => fitsFilter(entry, filter) !== matchesFilter(entry, filter))
      .map(({ id }) => `${JSON.stringify(filter)} ${id}`),
  );

  expect(declared.size).toBeGreaterThan(20);
  expect(wrong).toEqual([]);
});
