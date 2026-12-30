import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from '../describe';
import { deriveStats } from '../stats';
import { type AutoPlay, createAutoPlayer } from './auto-player';
import { testHost } from './characters';
import { packEntries } from './pack';

export const ofType = (entries: readonly Entry[], type: string) => entries.filter((entry) => entry.type === type);
export const classOf = (subclass: Entry) => (subclass.data as { class: string }).class;

/** Characters that together have levels in every class, each in three classes with a different share of the levels. */
export function severalClasses(entries: readonly Entry[]): Pick<AutoPlay, 'classId' | 'subclassId' | 'classAt' | 'everyScore'>[] {
  const subclasses = ofType(entries, 'subclass');
  const third = Math.floor(subclasses.length / 3);
  return subclasses.slice(0, third).map((subclass, index) => {
    const [second, last] = [subclasses[index + third]!, subclasses[index + 2 * third]!].map(classOf);
    const levels = Array.from({ length: 19 }, (_, at) => at + 2);
    const later = levels.flatMap((level) =>
      level % 3 === 0 ? [[level, second]] : level % 4 === 1 ? [[level, last]] : [],
    );
    return { classId: classOf(subclass), subclassId: subclass.id, classAt: Object.fromEntries(later), everyScore: 13 };
  });
}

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
