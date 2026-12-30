import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { type ActionRule, actionsOf, isOffered } from './action-rules';
import type { ActiveEntry } from './character';
import { isWeapon } from './item-kinds';
import { type CharacterSheet, sheetForEntry, sheetForSpell } from './stats';

export type EntryRolls = {
  active: ActiveEntry;
  sheet: CharacterSheet;
  rolls: { id: string; roll: Roll; namedBy?: readonly ActionRule[] }[];
};

export function slugOf(entryId: string): string {
  return entryId.split(':').pop()!;
}

export function initiativeDieId({ id }: Entry): string {
  return `initiative-die-${slugOf(id)}`;
}

export function availableRolls(active: ActiveEntry, sheet: CharacterSheet): EntryRolls['rolls'] {
  const { entry } = active;
  const naming = actionsOf(entry).actions.filter(({ rolls }) => rolls);
  return (entry.rolls ?? []).flatMap((roll) => {
    const id = `${slugOf(entry.id)}-${roll.id}`;
    const all = naming.filter(({ rolls }) => rolls!.includes(roll.id));
    if (all.length === 0) {
      return [{ id, roll }];
    }
    const namedBy = all.filter((rule) => isOffered(rule, active, sheet));
    return namedBy.length > 0 ? [{ id, roll, namedBy }] : [];
  });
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
    const rolls = availableRolls(active, sheet);
    return rolls.length > 0 ? [{ active, sheet: ownSheet, rolls }] : [];
  });
}
