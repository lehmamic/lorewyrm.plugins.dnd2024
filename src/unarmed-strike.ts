import type { AttackRoll, SaveRoll } from '@lorewyrm/plugin-api';

import { type ActionRule, offeredActions } from './action-rules';
import type { WornCondition } from './armor-rules';
import type { ActiveEntry } from './character';
import { abilityModifier, attackAbility } from './expressions';
import type { CharacterSheet } from './stats';
import { isAbility } from './tables';
import { unarmedRule } from './value-rules';
import { isSameOption, unmetConditions } from './worn-armor';

export const unarmedRollIds = {
  attack: 'unarmed-strike',
  save: 'unarmed-strike-save',
  bonusAttack: 'bonus-unarmed-strike',
} as const;

const unarmed = { unarmed: true };
const plainStrike = { attack: 0, damage: 0, dice: '1d1', damageType: 'bludgeoning' };

export function hasOwnStrikeRoll({ armorRules }: CharacterSheet, active: ActiveEntry, { option }: ActionRule): boolean {
  return armorRules.some(
    ({ rule, source }) => source === active && (!rule.option || isSameOption(rule.option, option)),
  );
}

function unmetOfBonusStrikes(sheet: CharacterSheet): WornCondition[][] {
  return offeredActions(sheet).flatMap(({ active, rule }) =>
    rule.strike === 'attack' && hasOwnStrikeRoll(sheet, active, rule)
      ? [rule.anyArmor ? [] : unmetConditions(sheet, active, rule.option)]
      : [],
  );
}

export function isBonusStrikeAvailable(sheet: CharacterSheet): boolean {
  return unmetOfBonusStrikes(sheet).some((unmet) => unmet.length === 0);
}

function attackRoll(
  id: string,
  data: Record<string, unknown>,
  { valueRules }: CharacterSheet,
): AttackRoll & { id: string } {
  const { attack, damage, dice, damageType } = unarmedRule(valueRules)?.rule ?? plainStrike;
  return {
    id,
    type: 'attack',
    stat: 'str',
    proficient: true,
    ...(attack ? { bonus: attack } : {}),
    data,
    damage: [
      {
        id: 'damage',
        type: 'damage',
        dice,
        stat: 'str',
        damageType,
        data: unarmed,
        ...(damage ? { bonus: damage } : {}),
      },
    ],
  };
}

export function unarmedAttacks(sheet: CharacterSheet): (AttackRoll & { id: string })[] {
  const sources = unmetOfBonusStrikes(sheet);
  const requires = sources.find((unmet) => unmet.length === 0) ?? sources[0];
  return [
    attackRoll(unarmedRollIds.attack, unarmed, sheet),
    ...(requires ? [attackRoll(unarmedRollIds.bonusAttack, { ...unarmed, requires }, sheet)] : []),
  ];
}

export function unarmedSave(sheet: CharacterSheet): SaveRoll & { id: string; difficulty: number } {
  const used = attackAbility('str', unarmed, sheet);
  const difficulty = 8 + abilityModifier(sheet, used) + sheet.values.proficiencyBonus!;
  return { id: unarmedRollIds.save, type: 'save', stat: isAbility(used) ? used : 'str', difficulty };
}
