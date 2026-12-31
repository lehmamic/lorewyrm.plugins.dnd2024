import type { AttackRoll, DamageRoll, Entry, Roll } from '@lorewyrm/plugin-api';

import { actionId, damageKey, damageTypesOf, diceOf } from './action-damage';
import { type OfferedAction, offeredActions, type WeaponAttack } from './action-rules';
import type { CastLevel } from './cast-levels';
import type { ActiveEntry } from './character';
import { type Casting, castingsOf, idAtLevel, idOfCaster, slugOf } from './entry-rolls';
import { abilityModifier, attackAbility, isProficientAttack, parseDice, weaponOf } from './expressions';
import { isWeapon } from './item-kinds';
import type { CharacterSheet } from './stats';
import { isSelectedWeapon } from './value-rules';

export type WeaponAttackRoll = {
  roll: AttackRoll & { id: string };
  types: readonly string[];
  weapon: ActiveEntry;
  action: OfferedAction;
  sheet: CharacterSheet;
  caster?: Entry;
  castLevel?: CastLevel;
  hasOwnDice: boolean;
};

function replacedAbility(roll: AttackRoll, rule: WeaponAttack, sheet: CharacterSheet): string | undefined {
  const ability = rule.ability === 'spellcasting' ? sheet.spellcastingAbility : rule.ability;
  if (!ability || !rule.orOwnAbility) {
    return ability;
  }
  const own = attackAbility(roll.stat, roll.data ?? {}, sheet, weaponOf(roll));
  return abilityModifier(sheet, ability) > abilityModifier(sheet, own) ? ability : undefined;
}

// Why: a copy would read every field of data, and the schema describes only what the plugin uses.
function changedData(data: Roll['data'], key: string, value: unknown): Roll['data'] {
  return Object.create(data ?? null, { [key]: { value } });
}

function withAbility<T extends AttackRoll | DamageRoll>(roll: T, stat: string | undefined): T {
  return stat && roll.stat ? { ...roll, stat, data: changedData(roll.data, 'finesse', false) } : roll;
}

function damageOf(first: DamageRoll, rule: WeaponAttack, source: ActiveEntry, sheet: CharacterSheet, spellBonus: number) {
  const dice = rule.damage && diceOf(rule.damage, source, sheet);
  const { damageType, ...untyped } = first;
  const ownTypes = (rule.damage && damageTypesOf(rule.damage, source, sheet)) ?? (damageType ? [damageType] : []);
  const types = [...new Set([...ownTypes, ...(rule.orTypes ?? [])])];
  const bonus = (first.bonus ?? 0) + (dice ? parseDice(first.dice).bonus + (dice.bonus ?? 0) : 0) + spellBonus;
  const scaling = rule.damage?.scaling;
  const roll: DamageRoll = {
    ...untyped,
    ...(scaling ? { data: changedData(first.data, 'scaling', scaling) } : {}),
    ...(dice ? { dice: dice.dice } : {}),
    ...(bonus === 0 ? {} : { bonus }),
    ...(types.length === 1 ? { damageType: types[0]! } : {}),
  };
  return { roll, types, hasOwnDice: !dice };
}

function attackWith(
  roll: WeaponAttackRoll['roll'],
  rule: WeaponAttack,
  source: ActiveEntry,
  sheet: CharacterSheet,
  spellBonus: number,
) {
  const stat = replacedAbility(roll, rule, sheet);
  const [first, ...further] = (roll.damage ?? []).map((damage) => withAbility(damage, stat));
  const damage = first && damageOf(first, rule, source, sheet, spellBonus);
  return {
    roll: {
      ...withAbility(roll, stat),
      ...(rule.proficiency === 'given' ? { proficient: true } : {}),
      ...(damage ? { damage: [damage.roll, ...further] } : {}),
    },
    types: damage?.types ?? [],
    hasOwnDice: damage?.hasOwnDice ?? true,
  };
}

function attacksOf(
  action: OfferedAction,
  rule: WeaponAttack,
  sheet: CharacterSheet,
  { sheet: own, caster, castLevel }: Casting,
): WeaponAttackRoll[] {
  const { entry } = action.active;
  const isPartOfSpell =
    entry.type === 'spell' && (entry.data as { weaponAttack?: boolean } | undefined)?.weaponAttack === true;
  const spellBonus = isPartOfSpell ? (own.spellDamageBonus ?? 0) : 0;
  const ofWeapon = { ...own, spellDamageBonus: undefined, spellDieSides: undefined };
  return sheet.entries
    .filter((weapon) => weapon.equipped && isWeapon(weapon.entry) && isSelectedWeapon(sheet, weapon.entry, rule.weapons))
    .flatMap((weapon) =>
      (weapon.entry.rolls ?? []).flatMap((roll) => {
        if (roll.type !== 'attack' || (rule.proficiency === 'needed' && !isProficientAttack(roll, sheet))) {
          return [];
        }
        const ofWeaponRoll = `${actionId(entry.id, action.rule.id)}-${slugOf(weapon.entry.id)}-${roll.id}`;
        const id = idAtLevel(idOfCaster(ofWeaponRoll, caster), castLevel);
        const attack = attackWith({ ...roll, id }, rule, action.active, ofWeapon, spellBonus);
        return [{ ...attack, weapon, action, sheet: ofWeapon, ...(caster ? { caster } : {}), castLevel }];
      }),
    );
}

export function weaponAttacks(sheet: CharacterSheet): Map<string, WeaponAttackRoll[]> {
  return new Map(
    offeredActions(sheet).flatMap((action) => {
      const { withWeapon } = action.rule;
      if (!withWeapon) {
        return [];
      }
      const castings = castingsOf(sheet, action.active);
      return [[damageKey(action), castings.flatMap((casting) => attacksOf(action, withWeapon, sheet, casting))] as const];
    }),
  );
}
