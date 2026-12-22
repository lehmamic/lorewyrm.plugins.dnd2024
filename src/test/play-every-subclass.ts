import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from '../describe';
import { deriveStats } from '../stats';
import { createAutoPlayer } from './auto-player';
import { testHost } from './characters';
import { packEntries } from './pack';

export const ofType = (entries: readonly Entry[], type: string) => entries.filter((entry) => entry.type === type);
export const classOf = (subclass: Entry) => (subclass.data as { class: string }).class;

function numbersOf(value: unknown): number[] {
  if (typeof value === 'number') {
    return [value];
  }
  return value && typeof value === 'object' ? Object.values(value).flatMap(numbersOf) : [];
}

export function playEverySubclass(entries: Entry[]) {
  const host = testHost({ extra: entries });
  const all = [...new Map([...packEntries, ...entries].map((entry) => [entry.id, entry])).values()];
  const { playToLevel20 } = createAutoPlayer(all, host);
  const backgrounds = ofType(all, 'background');
  const species = ofType(all, 'species');

  describe.each(
    ofType(all, 'subclass').map((subclass, index) => ({
      name: subclass.name.en,
      subclassId: subclass.id,
      classId: classOf(subclass),
      backgroundId: backgrounds[index % backgrounds.length]!.id,
      speciesId: species[index % species.length]!.id,
    })),
  )('$name with $backgroundId and $speciesId', ({ name: _, ...plan }) => {
    it.each([0, 1, 5])('reaches level 20 in turn %i', (turn) => {
      const { draft, issues } = playToLevel20({ ...plan, turn });

      expect(issues).toEqual([]);
      const stats = deriveStats(draft, host);
      const rolls = describeRolls({ character: draft }, host);
      expect(stats.entries?.map(({ id }) => id)).toContain(plan.subclassId);
      expect(numbersOf([stats, rolls]).filter((value) => !Number.isInteger(value))).toEqual([]);
    });
  });
}
