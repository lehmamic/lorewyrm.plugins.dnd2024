import type { Entry } from '@lorewyrm/plugin-api';

import { entriesById } from './character';
import { ammunitionBonus, ammunitionOf } from './item-kinds';
import type { CharacterSheet } from './stats';

export function weaponWith(
  { entries, active }: Pick<CharacterSheet, 'entries' | 'active'>,
  id: string | undefined,
): Entry | undefined {
  if (id === undefined) {
    return undefined;
  }
  return entriesById(entries).get(id)?.entry ?? active.find(id) ?? undefined;
}

export function magicAmmunition(
  sheet: CharacterSheet,
  weaponId: string | undefined,
): { entry: Entry; bonus: number } | undefined {
  const weapon = weaponWith(sheet, weaponId);
  const ammunition = weapon && ammunitionOf(weapon);
  if (ammunition === undefined) {
    return undefined;
  }
  return sheet.entries
    .filter(({ equipped }) => equipped)
    .map(({ entry }) => ({ entry, bonus: ammunitionBonus(entry, ammunition) }))
    .filter(({ bonus }) => bonus > 0)
    .sort((left, right) => right.bonus - left.bonus)[0];
}
