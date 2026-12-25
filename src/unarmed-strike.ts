import type { AttackRoll, SaveRoll } from '@lorewyrm/plugin-api';

import { offeredActions } from './action-rules';
import type { ActiveEntry } from './character';
import { abilityModifier, attackAbility } from './expressions';
import type { CharacterSheet } from './stats';
import { isAbility } from './tables';
import { rulesInUse } from './worn-armor';

export const unarmedRollIds = {
  attack: 'unarmed-strike',
  save: 'unarmed-strike-save',
  bonusAttack: 'bonus-unarmed-strike',
} as const;

const unarmed = { unarmed: true };

export function hasOwnStrikeRoll(active: ActiveEntry): boolean {
  return rulesInUse(active).length > 0;
}

function bonusStrikeSources(sheet: CharacterSheet): ActiveEntry[] {
  return offeredActions(sheet).flatMap(({ active, rule }) =>
    rule.strike === 'attack' && hasOwnStrikeRoll(active) ? [active] : [],
  );
}

function attackRoll(id: string, data: Record<string, unknown>): AttackRoll & { id: string } {
  return {
    id,
    type: 'attack',
    stat: 'str',
    proficient: true,
    data,
    damage: [{ id: 'damage', type: 'damage', dice: '1d1', stat: 'str', damageType: 'bludgeoning', data: unarmed }],
  };
}

export function unarmedAttacks(sheet: CharacterSheet): (AttackRoll & { id: string })[] {
  const sources = bonusStrikeSources(sheet);
  const requires = sources.flatMap((active) => rulesInUse(active).map((rule) => rule.while));
  return [
    attackRoll(unarmedRollIds.attack, unarmed),
    ...(sources.length > 0 ? [attackRoll(unarmedRollIds.bonusAttack, { ...unarmed, requires })] : []),
  ];
}

export function unarmedSave(sheet: CharacterSheet): SaveRoll & { id: string; difficulty: number } {
  const used = attackAbility('str', unarmed, sheet);
  const difficulty = 8 + abilityModifier(sheet, used) + sheet.values.proficiencyBonus!;
  return { id: unarmedRollIds.save, type: 'save', stat: isAbility(used) ? used : 'str', difficulty };
}
