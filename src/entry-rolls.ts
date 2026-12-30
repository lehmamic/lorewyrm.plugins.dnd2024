import type { Roll } from '@lorewyrm/plugin-api';

import type { ActiveEntry } from './character';
import { isWeapon } from './item-kinds';
import { type CharacterSheet, sheetForEntry, sheetForSpell } from './stats';

export type EntryRolls = {
  active: ActiveEntry;
  sheet: CharacterSheet;
  rolls: { id: string; roll: Roll }[];
};

export function slugOf(entryId: string): string {
  return entryId.split(':').pop()!;
}

export function entryRolls(sheet: CharacterSheet): EntryRolls[] {
  return sheet.entries.flatMap((active) => {
    const { entry } = active;
    if (!entry.rolls?.length || (isWeapon(entry) && !active.equipped)) {
      return [];
    }
    const ownSheet = entry.type === 'spell' ? sheetForSpell(sheet, active) : sheetForEntry(sheet, active);
    if (!ownSheet) {
      return [];
    }
    const rolls = entry.rolls.map((roll) => ({ id: `${slugOf(entry.id)}-${roll.id}`, roll }));
    return [{ active, sheet: ownSheet, rolls }];
  });
}
