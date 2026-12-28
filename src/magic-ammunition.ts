import type { Entry } from '@lorewyrm/plugin-api';

import { ammunitionBonus, ammunitionOf } from './item-kinds';
import type { CharacterSheet } from './stats';

export function magicAmmunition(
  { entries }: CharacterSheet,
  weapon: Entry,
): { entry: Entry; bonus: number } | undefined {
  const ammunition = ammunitionOf(weapon);
  if (ammunition === undefined) {
    return undefined;
  }
  return entries
    .filter(({ equipped }) => equipped)
    .map(({ entry }) => ({ entry, bonus: ammunitionBonus(entry, ammunition) }))
    .filter(({ bonus }) => bonus > 0)
    .sort((left, right) => right.bonus - left.bonus)[0];
}
