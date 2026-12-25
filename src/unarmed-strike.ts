import type { AttackRoll, SaveRoll } from '@lorewyrm/plugin-api';

import { offeredActions } from './action-rules';
import type { WornCondition } from './armor-rules';
import type { ActiveEntry } from './character';
import { abilityModifier, attackAbility } from './expressions';
import type { CharacterSheet } from './stats';
import { isAbility } from './tables';
import { rulesInUse, unmetConditions } from './worn-armor';

export const unarmedRollIds = {
  attack: 'unarmed-strike',
  save: 'unarmed-strike-save',
  bonusAttack: 'bonus-unarmed-strike',
} as const;

const unarmed = { unarmed: true };

export function hasOwnStrikeRoll(active: ActiveEntry): boolean {
  return rulesInUse(active).length > 0;
}

function unmetOfBonusStrikes(sheet: CharacterSheet): WornCondition[][] {
  return offeredActions(sheet).flatMap(({ active, rule }) =>
    rule.strike === 'attack' && hasOwnStrikeRoll(active)
      ? [rule.anyArmor ? [] : unmetConditions(active, sheet.worn)]
      : [],
  );
}

export function isBonusStrikeAvailable(sheet: CharacterSheet): boolean {
  return unmetOfBonusStrikes(sheet).some((unmet) => unmet.length === 0);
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
  const sources = unmetOfBonusStrikes(sheet);
  const requires = sources.find((unmet) => unmet.length === 0) ?? sources[0];
  return [
    attackRoll(unarmedRollIds.attack, unarmed),
    ...(requires ? [attackRoll(unarmedRollIds.bonusAttack, { ...unarmed, requires })] : []),
  ];
}

export function unarmedSave(sheet: CharacterSheet): SaveRoll & { id: string; difficulty: number } {
  const used = attackAbility('str', unarmed, sheet);
  const difficulty = 8 + abilityModifier(sheet, used) + sheet.values.proficiencyBonus!;
  return { id: unarmedRollIds.save, type: 'save', stat: isAbility(used) ? used : 'str', difficulty };
}
