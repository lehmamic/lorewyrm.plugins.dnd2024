import { type Entry, sum } from '@lorewyrm/plugin-api';

import {
  type ChosenOption,
  isChosen,
  isObject,
  isText,
  isWhole,
  type Maximum,
  pickedIn,
  readMaximum,
  readOption,
} from './action-rules';
import { isWeaponSelection, matchesWeapon, type WeaponFilter } from './armor-rules';
import type { ActiveCharacter, ActiveEntry } from './character';
import { isInUse, isItem } from './inventory';
import type { SourcedGrant } from './item-effects';
import { baseItemOf, baseWeaponId, isWeapon } from './item-kinds';
import { weaponWith } from './magic-ammunition';
import { isSaveAdvantage, type SaveAdvantage } from './save-advantages';
import type { CharacterSheet } from './stats';
import { type Ability, abilityKeys, camelCase, isAbility, skills } from './tables';

const movementIds = ['climb', 'swim', 'fly', 'burrow'] as const;

type Movement = (typeof movementIds)[number];

type DerivedAmount = { value: string; min?: number };

type SpellSelection =
  | { by: 'tags'; tags: readonly string[] }
  | { by: 'choice'; choice: string }
  | { by: 'ids'; ids: readonly string[] }
  | { by: 'roll'; roll: 'attack' };

export type ReachSelection = { by: 'unarmed' } | { by: 'weapons'; properties?: readonly string[] };

export type AdvantageTarget = 'initiative' | `save.${Ability}` | `skill.${string}`;

export type ValueRule = { option?: ChosenOption; from?: number } & (
  | { kind: 'bonus'; targets: readonly string[]; amount: DerivedAmount | number }
  | { kind: 'half-proficiency' }
  | { kind: 'advantage'; targets: readonly AdvantageTarget[] }
  | { kind: 'spell-damage'; spells: SpellSelection; amount: DerivedAmount }
  | { kind: 'spell-die'; spells: SpellSelection; sides: number }
  | { kind: 'speed'; movements: readonly Movement[] }
  | { kind: 'spell-range'; spells: SpellSelection; feet: Maximum; minRangeFeet?: number }
  | { kind: 'reach'; attacks: ReachSelection; feet: Maximum; during?: 'own-turn' }
  | { kind: 'carrying-size'; steps: number }
  | { kind: 'ability-increase'; ability: Ability; amount: number; max: number }
  | { kind: 'raise-minimum'; items: readonly string[]; amount: number; max: number }
  | {
      kind: 'weapon';
      weapons: readonly (string | WeaponFilter)[];
      proficient: boolean;
      attack: number;
      damage: number;
      alone?: boolean;
    }
  | { kind: 'save-advantage'; on: readonly SaveAdvantage[] }
  | { kind: 'second-weapon'; range?: 'melee' | 'ranged'; without?: readonly string[] }
  | { kind: 'unarmed'; attack: number; damage: number; dice: string; damageType: string }
  | { kind: 'unhindered' }
);

export type ActiveValueRule = { rule: ValueRule; source: ActiveEntry };

export const everySave = 'save.all';
export const everyCheck = 'check.all';
export const checkPrefix = 'check.';
export const abilityChecks: readonly string[] = abilityKeys.map((key) => `${checkPrefix}${key}`);

const groups: Record<string, readonly string[]> = {
  [everySave]: abilityKeys.map((key) => `save.${key}`),
  [everyCheck]: [...abilityChecks, 'initiative', ...Object.keys(skills).map((slug) => `skill.${camelCase(slug)}`)],
};

export const targetsIn = (target: string): readonly string[] => groups[target] ?? [target];
const isTarget = (value: unknown): value is string => isText(value) && !isAbility(value);
const isMovement = (value: unknown): value is Movement => (movementIds as readonly unknown[]).includes(value);

export function isAdvantageTarget(value: unknown): value is AdvantageTarget {
  if (value === 'initiative') {
    return true;
  }
  const [kind, key = '', ...rest] = isText(value) ? value.split('.') : [];
  if (rest.length > 0) {
    return false;
  }
  if (kind === 'save') {
    return isAbility(key);
  }
  const slug = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return kind === 'skill' && !key.includes('-') && Object.hasOwn(skills, slug);
}

function listOf<T>(value: unknown, isItem: (item: unknown) => item is T): T[] | undefined {
  return Array.isArray(value) && value.length > 0 && value.every(isItem) ? value : undefined;
}

function readAmount(value: unknown): DerivedAmount | undefined {
  if (!isObject(value) || !isText(value.value)) {
    return undefined;
  }
  const { min } = value;
  if (min === undefined) {
    return { value: value.value };
  }
  return isWhole(min) ? { value: value.value, min } : undefined;
}

function readSpells(value: unknown): SpellSelection | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  switch (value.by) {
    case 'tags': {
      const tags = listOf(value.tags, isText);
      return tags ? { by: 'tags', tags } : undefined;
    }
    case 'choice':
      return isText(value.choice) ? { by: 'choice', choice: value.choice } : undefined;
    case 'ids': {
      const ids = listOf(value.ids, isText);
      return ids ? { by: 'ids', ids } : undefined;
    }
    case 'roll':
      return value.roll === 'attack' ? { by: 'roll', roll: 'attack' } : undefined;
    default:
      return undefined;
  }
}

function readReach(value: unknown): ReachSelection | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  switch (value.by) {
    case 'unarmed':
      return { by: 'unarmed' };
    case 'weapons': {
      if (value.properties === undefined) {
        return { by: 'weapons' };
      }
      const properties = listOf(value.properties, isText);
      return properties ? { by: 'weapons', properties } : undefined;
    }
    default:
      return undefined;
  }
}

function readRule(value: unknown): ValueRule[] {
  if (!isObject(value)) {
    return [];
  }
  const option = value.option === undefined ? undefined : readOption(value.option);
  const { from } = value;
  if ((value.option !== undefined && !option) || (from !== undefined && !isWhole(from))) {
    return [];
  }
  const chosen = { ...(option ? { option } : {}), ...(from === undefined ? {} : { from }) };
  switch (value.kind) {
    case 'bonus': {
      const targets = listOf(value.targets, isTarget);
      const amount = isWhole(value.amount) ? value.amount : readAmount(value.amount);
      return targets && amount !== undefined ? [{ kind: 'bonus', targets, amount, ...chosen }] : [];
    }
    case 'half-proficiency':
      return [{ kind: 'half-proficiency', ...chosen }];
    case 'advantage': {
      const targets = listOf(value.targets, isAdvantageTarget);
      return targets ? [{ kind: 'advantage', targets, ...chosen }] : [];
    }
    case 'spell-damage': {
      const spells = readSpells(value.spells);
      const amount = readAmount(value.amount);
      return spells && amount ? [{ kind: 'spell-damage', spells, amount, ...chosen }] : [];
    }
    case 'spell-die': {
      const spells = readSpells(value.spells);
      const { sides } = value;
      return spells && isWhole(sides) && sides > 1 ? [{ kind: 'spell-die', spells, sides, ...chosen }] : [];
    }
    case 'speed': {
      const movements = listOf(value.movements, isMovement);
      return movements ? [{ kind: 'speed', movements, ...chosen }] : [];
    }
    case 'spell-range': {
      const spells = readSpells(value.spells);
      const feet = readMaximum(value.feet);
      const { minRangeFeet } = value;
      if (!spells || !feet || (minRangeFeet !== undefined && !isWhole(minRangeFeet))) {
        return [];
      }
      return [{ kind: 'spell-range', spells, feet, ...(minRangeFeet === undefined ? {} : { minRangeFeet }), ...chosen }];
    }
    case 'reach': {
      const attacks = readReach(value.attacks);
      const feet = readMaximum(value.feet);
      const { during } = value;
      if (!attacks || !feet || (during !== undefined && during !== 'own-turn')) {
        return [];
      }
      return [{ kind: 'reach', attacks, feet, ...(during ? { during } : {}), ...chosen }];
    }
    case 'carrying-size': {
      const { steps } = value;
      return isWhole(steps) && steps > 0 ? [{ kind: 'carrying-size', steps, ...chosen }] : [];
    }
    case 'ability-increase': {
      const { ability, amount, max } = value;
      return isText(ability) && isAbility(ability) && isWhole(amount) && isWhole(max)
        ? [{ kind: 'ability-increase', ability, amount, max, ...chosen }]
        : [];
    }
    case 'raise-minimum': {
      const items = listOf(value.items, isText);
      const { amount, max } = value;
      return items && isWhole(amount) && isWhole(max) ? [{ kind: 'raise-minimum', items, amount, max, ...chosen }] : [];
    }
    case 'weapon': {
      const weapons = listOf(value.weapons, isWeaponSelection);
      const { proficient = false, attack = 0, damage = 0, alone = false } = value;
      const isRead =
        typeof proficient === 'boolean' && typeof alone === 'boolean' && isWhole(attack) && isWhole(damage);
      return weapons && isRead
        ? [{ kind: 'weapon', weapons, proficient, attack, damage, ...(alone ? { alone } : {}), ...chosen }]
        : [];
    }
    case 'save-advantage': {
      const on = listOf(value.on, isSaveAdvantage);
      return on ? [{ kind: 'save-advantage', on, ...chosen }] : [];
    }
    case 'second-weapon': {
      const { range } = value;
      const without = value.without === undefined ? undefined : listOf(value.without, isText);
      if ((range !== undefined && range !== 'melee' && range !== 'ranged') || (value.without !== undefined && !without)) {
        return [];
      }
      return [{ kind: 'second-weapon', ...(range ? { range } : {}), ...(without ? { without } : {}), ...chosen }];
    }
    case 'unarmed': {
      const { attack = 0, damage = 0, dice, damageType } = value;
      return isWhole(attack) && isWhole(damage) && isText(dice) && isText(damageType)
        ? [{ kind: 'unarmed', attack, damage, dice, damageType, ...chosen }]
        : [];
    }
    case 'unhindered':
      return [{ kind: 'unhindered', ...chosen }];
    default:
      return [];
  }
}

export function valueRulesOf(entry: Entry): readonly ValueRule[] {
  const rules = (entry.data as { valueRules?: unknown } | undefined)?.valueRules;
  return Array.isArray(rules) ? rules.flatMap(readRule) : [];
}

export function activeValueRules(active: ActiveCharacter, entries: readonly ActiveEntry[]): ActiveValueRule[] {
  return entries.filter(isInUse).flatMap((source) =>
    valueRulesOf(source.entry)
      .filter((rule) => (rule.from ?? 1) <= source.level && isChosen(rule, source, { active }))
      .map((rule) => ({ rule, source })),
  );
}

function amountOf(
  { value, min }: DerivedAmount,
  { level }: ActiveEntry,
  values: Record<string, number>,
): number | undefined {
  const amount = value === 'level' ? level : values[value];
  return amount === undefined || min === undefined ? amount : Math.max(min, amount);
}

export function bonusGrants(rules: readonly ActiveValueRule[], values: Record<string, number>): SourcedGrant[] {
  const grants = rules.flatMap(({ rule, source }): SourcedGrant[] => {
    if (rule.kind !== 'bonus') {
      return [];
    }
    const amount = typeof rule.amount === 'number' ? rule.amount : amountOf(rule.amount, source, values);
    return amount === undefined
      ? []
      : rule.targets.map((target) => ({ type: 'value', target, amount, source: source.entry }));
  });
  return strongestOfEachItem(grants).flatMap((grant) =>
    targetsIn(grant.target).map((target) => ({ ...grant, target, group: grant.target })),
  );
}

// Why: a character cannot attune to two copies of an item, and all variants of an item are that item.
function strongestOfEachItem(grants: readonly SourcedGrant[]): SourcedGrant[] {
  const itemOf = ({ source }: SourcedGrant) => (isItem(source) ? (source.data?.base ?? source.id) : undefined);
  const totalOf = ({ source, target }: SourcedGrant) =>
    sum(grants.filter((other) => other.source === source && other.target === target).map(({ amount }) => amount));
  return grants.filter((grant, index) => {
    const item = itemOf(grant);
    const isBeaten = (other: SourcedGrant, at: number) =>
      other.source !== grant.source &&
      other.target === grant.target &&
      itemOf(other) === item &&
      (totalOf(other) > totalOf(grant) || (totalOf(other) === totalOf(grant) && at < index));
    return item === undefined || !grants.some(isBeaten);
  });
}

type Armed = Pick<CharacterSheet, 'valueRules' | 'entries' | 'inventory' | 'active'>;

function isHeldAlone({ entries, inventory }: Armed, weapon: Entry): boolean {
  const held = Object.values(inventory).flatMap((item) => {
    const owned = 'entry' in item && item.equipped ? entries.find(({ entry }) => entry.id === item.entry) : undefined;
    return owned && isWeapon(owned.entry) ? [{ entry: owned.entry, quantity: item.quantity }] : [];
  });
  const [only] = held;
  const properties = (weapon.data as { properties?: string[] } | undefined)?.properties ?? [];
  return (
    only !== undefined &&
    sum(held.map(({ quantity }) => quantity)) === 1 &&
    (baseWeaponId(only.entry) ?? only.entry.id) === weapon.id &&
    !properties.includes('two-handed')
  );
}

export function isSelectedWeapon(
  { active }: Pick<CharacterSheet, 'active'>,
  weapon: Entry,
  wanted: readonly (string | WeaponFilter)[],
): boolean {
  const base = baseItemOf(weapon, active.find) ?? weapon;
  return wanted.some((one) => (typeof one === 'string' ? [weapon.id, base.id].includes(one) : matchesWeapon(base, one)));
}

export function weaponRules(sheet: Armed, weaponId: string | undefined, { twoHanded = false } = {}) {
  const rules = sheet.valueRules.flatMap(({ rule, source }) => (rule.kind === 'weapon' ? [{ rule, source }] : []));
  if (weaponId === undefined || rules.length === 0) {
    return [];
  }
  const named = weaponWith(sheet, weaponId);
  const weapon = named && (baseItemOf(named, sheet.active.find) ?? named);
  return rules.filter(({ rule }) => {
    const isCovered = rule.weapons.some((wanted) =>
      typeof wanted === 'string' ? wanted === weaponId : weapon !== undefined && matchesWeapon(weapon, wanted),
    );
    return isCovered && (!rule.alone || (!twoHanded && weapon !== undefined && isHeldAlone(sheet, weapon)));
  });
}

export function allowsSecondWeapon(rules: readonly ActiveValueRule[], { tags = [], data }: Entry): boolean {
  const { properties = [] } = (data ?? {}) as { properties?: string[] };
  return rules.some(
    ({ rule }) =>
      rule.kind === 'second-weapon' &&
      (rule.range === undefined || tags.includes(rule.range)) &&
      !rule.without?.some((property) => properties.includes(property)),
  );
}

export function unhinderedBy(rules: readonly ActiveValueRule[]): Entry | undefined {
  return rules.find(({ rule }) => rule.kind === 'unhindered')?.source.entry;
}

export function unarmedRule(rules: readonly ActiveValueRule[]) {
  return rules.flatMap(({ rule, source }) => (rule.kind === 'unarmed' ? [{ rule, source }] : []))[0];
}

export function hasHalfProficiency(rules: readonly ActiveValueRule[]): boolean {
  return rules.some(({ rule }) => rule.kind === 'half-proficiency');
}

export function advantageSources(rules: readonly ActiveValueRule[], target: AdvantageTarget): ActiveEntry[] {
  return rules.flatMap(({ rule, source }) =>
    rule.kind === 'advantage' && rule.targets.includes(target) ? [source] : [],
  );
}

export function selectsSpell(
  spells: SpellSelection,
  spell: ActiveEntry,
  source: ActiveEntry,
  { active, castingClass }: Pick<CharacterSheet, 'active' | 'castingClass'>,
): boolean {
  const isOfClass =
    castingClass === undefined || source.classId === undefined || source.classId === castingClass;
  switch (spells.by) {
    case 'tags':
      return isOfClass && spells.tags.every((tag) => spell.entry.tags?.includes(tag));
    case 'choice':
      return isOfClass && pickedIn(spells.choice, source, active).includes(spell.entry.id);
    case 'ids':
      return spells.ids.includes(spell.entry.id);
    case 'roll':
      return spell.entry.rolls?.some(({ type }) => type === spells.roll) ?? false;
    default: {
      const unknown: never = spells;
      return unknown;
    }
  }
}

export function spellDamageBonus(
  sheet: Pick<CharacterSheet, 'valueRules' | 'active' | 'values' | 'castingClass'>,
  spell: ActiveEntry,
): number {
  const { valueRules, values } = sheet;
  return valueRules.reduce((total, { rule, source }) => {
    if (rule.kind !== 'spell-damage') {
      return total;
    }
    const isSelected = selectsSpell(rule.spells, spell, source, sheet);
    return isSelected ? total + (amountOf(rule.amount, source, values) ?? 0) : total;
  }, 0);
}

export function spellDieSides(
  sheet: Pick<CharacterSheet, 'valueRules' | 'active' | 'castingClass'>,
  spell: ActiveEntry,
): number | undefined {
  const sides = sheet.valueRules.flatMap(({ rule, source }) =>
    rule.kind === 'spell-die' && selectsSpell(rule.spells, spell, source, sheet) ? [rule.sides] : [],
  );
  return sides.length > 0 ? Math.max(...sides) : undefined;
}

export function speedGrants(rules: readonly ActiveValueRule[], values: Record<string, number>): SourcedGrant[] {
  const walk = values['speed.walk'];
  if (walk === undefined) {
    return [];
  }
  return rules.flatMap(({ rule, source }) =>
    rule.kind === 'speed'
      ? rule.movements.map((movement): SourcedGrant => ({
          type: 'value',
          target: `speed.${movement}`,
          amount: walk,
          mode: 'min',
          source: source.entry,
        }))
      : [],
  );
}
