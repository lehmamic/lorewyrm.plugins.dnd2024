import type { Entry } from '@lorewyrm/plugin-api';

import { type ActiveEntry, progressionValues } from './character';
import { multiclassSpellSlots } from './tables';

const prefix = 'spellSlots.';

type CasterLevels = 'full' | 'half' | 'third';

export type SpellSlots = { values: Record<string, number>; withoutCasterLevels: Entry[] };

export function isSpellSlot(key: string): boolean {
  return key.startsWith(prefix);
}

function hasSlots({ entry, level }: ActiveEntry): boolean {
  return Object.entries(progressionValues(entry, level)).some(([key, value]) => isSpellSlot(key) && value > 0);
}

function casterLevelsOf({ entry }: ActiveEntry): CasterLevels | undefined {
  return (entry.data as { casterLevels?: CasterLevels } | undefined)?.casterLevels;
}

export function slotsOfSeveralClasses(entries: readonly ActiveEntry[]): SpellSlots | undefined {
  const casters = new Map<string, ActiveEntry>();
  for (const found of entries) {
    const { classId } = found;
    const known = classId === undefined ? undefined : casters.get(classId);
    if (classId !== undefined && !(known && casterLevelsOf(known)) && hasSlots(found)) {
      casters.set(classId, found);
    }
  }
  if (casters.size < 2) {
    return undefined;
  }
  const levels: Record<CasterLevels, number> = { full: 0, half: 0, third: 0 };
  const withoutCasterLevels: Entry[] = [];
  for (const caster of casters.values()) {
    const kind = casterLevelsOf(caster);
    if (kind) {
      levels[kind] += caster.level;
    } else {
      withoutCasterLevels.push(caster.entry);
    }
  }
  const level = levels.full + Math.ceil(levels.half / 2) + Math.floor(levels.third / 3);
  const slots = withoutCasterLevels.length > 0 ? [] : (multiclassSpellSlots[level - 1] ?? []);
  return {
    values: Object.fromEntries(slots.map((count, index) => [`${prefix}level${index + 1}`, count])),
    withoutCasterLevels,
  };
}
