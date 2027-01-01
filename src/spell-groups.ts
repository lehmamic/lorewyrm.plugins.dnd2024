import type { DerivedStats, Entry } from '@lorewyrm/plugin-api';

import type { ActiveEntry } from './character';
import type { Resources } from './resources';
import type { CharacterSheet } from './stats';

type StatsGroup = NonNullable<DerivedStats['groups']>[number];

const spellLevels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export function isMoreThanListed({ sources }: ActiveEntry): boolean {
  return sources.some(({ role }) => role !== 'spellbook');
}

export function spellLevelOf(entry: Entry): number | undefined {
  const level = entry.type === 'spell' ? (entry.data as { level?: number } | undefined)?.level : undefined;
  return level !== undefined && spellLevels.includes(level) ? level : undefined;
}

export function groupId(level: number): string {
  return `spell-level-${level}`;
}

export function spellGroupOf(entry: Entry): string | undefined {
  const level = spellLevelOf(entry);
  return level === undefined ? undefined : groupId(level);
}

function labelOf(level: number) {
  return level === 0 ? { en: 'Cantrips', de: 'Zaubertricks' } : { en: `Level ${level}`, de: `${level}. Grad` };
}

function slotsOf(level: number, { values }: CharacterSheet, resources: Resources): string[] {
  const keys = [`spellSlots.level${level}`, ...(values.pactSlotLevel === level ? ['pactSlots'] : [])];
  return level === 0 ? [] : keys.filter((key) => (resources[key]?.max ?? 0) > 0);
}

export function spellGroups(sheet: CharacterSheet, resources: Resources): StatsGroup[] {
  const shown = new Set(
    sheet.entries
      .filter(isMoreThanListed)
      .map(({ entry }) => spellLevelOf(entry)),
  );
  return spellLevels.flatMap((level) => {
    const slots = slotsOf(level, sheet, resources);
    if (!shown.has(level) && slots.length === 0) {
      return [];
    }
    return [{ id: groupId(level), label: labelOf(level), ...(slots.length > 0 ? { resources: slots } : {}) }];
  });
}
