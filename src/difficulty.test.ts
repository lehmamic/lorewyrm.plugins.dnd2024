import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { difficulty } from './difficulty';
import { xpBudgetByLevel } from './tables';
import { testHost } from './test/characters';

const party = [{ level: 1 }, { level: 1 }, { level: 1 }, { level: 1 }];

describe('difficulty', () => {
  it.each([
    [200, 'low'],
    [201, 'moderate'],
    [300, 'moderate'],
    [301, 'high'],
    [400, 'high'],
    [401, 'extreme'],
  ])('rates %i XP against a budget of 200/300/400 as %s', (xp, rating) => {
    expect(difficulty({ party, opponents: [{ data: { xp } }] }, testHost()).rating).toBe(rating);
  });

  it('reads the data of an opponent entry when the host passes none', () => {
    const toad: Entry = { id: 'dnd-2024:monster:toad', type: 'monster', name: { en: 'Toad' }, data: { cr: '1/8' } };

    const result = difficulty({ party, opponents: [{ entry: toad.id, quantity: 2 }] }, testHost({ extra: [toad] }));

    expect(result.value).toBe(50);
  });

  it('prefers the XP of the stat block over the challenge rating', () => {
    expect(difficulty({ party, opponents: [{ data: { cr: 12, xp: 8000 } }] }, testHost()).value).toBe(8000);
  });

  it('rates a creature without a challenge rating as 0 XP', () => {
    const opponents = [{ data: { cr: '1' } }, { data: { cr: 'none' }, quantity: 3 }, { data: { xp: 0 } }, { data: { cr: '0-without-xp' } }];

    expect(difficulty({ party, opponents }, testHost())).toMatchObject({ value: 200, details: { opponents: 6 } });
  });

  it('names the position of an opponent without an entry that cannot be rated', () => {
    const opponents = [{ data: { cr: '1' } }, { data: { ac: 12 } }];

    expect(() => difficulty({ party, opponents }, testHost())).toThrow(
      'Opponent 2 has no XP and no known challenge rating.',
    );
  });

  it('adds up the XP of many opponents without a multiplier', () => {
    const result = difficulty({ party, opponents: [{ data: { cr: '1/8' }, quantity: 8 }] }, testHost());

    expect(result).toMatchObject({ rating: 'low', value: 200, details: { opponents: 8 } });
  });

  it('adds up the budget of mixed levels', () => {
    const mixed = [{ level: 1 }, { level: 5 }, { level: 20 }];

    expect(difficulty({ party: mixed, opponents: [] }, testHost()).thresholds).toEqual({
      low: 50 + 500 + 6400,
      moderate: 75 + 750 + 13200,
      high: 100 + 1100 + 22000,
    });
  });

  it('has a growing budget for each of the 20 levels', () => {
    expect(xpBudgetByLevel).toHaveLength(20);
    xpBudgetByLevel.forEach(([low, moderate, high], index) => {
      const [previousLow, previousModerate, previousHigh] = xpBudgetByLevel[index - 1] ?? [0, 0, 0];
      expect(low).toBeLessThan(moderate);
      expect(moderate).toBeLessThan(high);
      expect(low).toBeGreaterThan(previousLow);
      expect(moderate).toBeGreaterThan(previousModerate);
      expect(high).toBeGreaterThan(previousHigh);
    });
  });
});
