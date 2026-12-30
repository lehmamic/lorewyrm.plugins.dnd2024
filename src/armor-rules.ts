import type { Entry } from '@lorewyrm/plugin-api';

import table from '../armor-rules.json';
import { type ChosenOption, isObject, isWhole, readOption } from './action-rules';
import { type Ability, isAbility } from './tables';

export const wornKinds = ['none', 'light', 'medium', 'heavy'] as const;

export type WornKind = (typeof wornKinds)[number];

export type WornState = { armor: WornKind; shield: boolean; weapons: readonly Entry[] };

export type WeaponCondition = 'none' | 'any' | { only: readonly WeaponFilter[] };

type PlainCondition = { armor?: readonly WornKind[]; shield?: boolean; weapons?: WeaponCondition };

export type WornCondition = PlainCondition & { anyOf?: readonly PlainCondition[] };

export type WeaponFilter = { category: string; range: 'melee' | 'ranged'; property?: string };

export type StrikeDamage = { die: string | number; ability: Ability };

export type ArmorRule = { while: WornCondition; option?: ChosenOption } & (
  | { kind: 'armor-class'; base: number; abilities: readonly Ability[] }
  | { kind: 'bonus'; target: string; amount: number | { value: string } }
  | { kind: 'grants'; targets: readonly string[] }
  | { kind: 'weapon-style'; weapons: readonly WeaponFilter[]; ability: Ability; die: string | number; unarmed?: boolean }
  | { kind: 'unarmed-strike'; attack?: Ability; damage?: StrikeDamage }
  | { kind: 'max-dexterity'; max: number }
  | { kind: 'feature' }
);

function listOf<T>(value: unknown, isItem: (item: unknown) => item is T): T[] | undefined {
  return Array.isArray(value) && value.every(isItem) ? value : undefined;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isWornKind = (value: unknown): value is WornKind => (wornKinds as readonly unknown[]).includes(value);
const isAbilityKey = (value: unknown): value is Ability => isText(value) && isAbility(value);
const isDerivedValue = (value: unknown): value is string => isText(value) && !isAbility(value);

export function isWeaponFilter(value: unknown): value is WeaponFilter {
  return (
    isObject(value) &&
    isText(value.category) &&
    (value.range === 'melee' || value.range === 'ranged') &&
    (value.property === undefined || isText(value.property))
  );
}

export const isWeaponSelection = (value: unknown): value is string | WeaponFilter =>
  (isText(value) && value !== '') || isWeaponFilter(value);

function readWeapons(value: unknown): WeaponCondition | undefined {
  if (value === 'none' || value === 'any') {
    return value;
  }
  if (!isObject(value) || Object.keys(value).some((key) => key !== 'only')) {
    return undefined;
  }
  const only = listOf(value.only, isWeaponFilter);
  return only && only.length > 0 ? { only } : undefined;
}

const conditionKeys = ['armor', 'shield', 'weapons'];

function readPlainCondition(value: unknown, further: readonly string[] = []): PlainCondition | undefined {
  if (!isObject(value) || Object.keys(value).some((key) => !conditionKeys.includes(key) && !further.includes(key))) {
    return undefined;
  }
  const armor = value.armor === undefined ? undefined : listOf(value.armor, isWornKind);
  const weapons = value.weapons === undefined ? undefined : readWeapons(value.weapons);
  const isShieldRead = value.shield === undefined || typeof value.shield === 'boolean';
  if ((value.armor !== undefined && !armor) || (value.weapons !== undefined && !weapons) || !isShieldRead) {
    return undefined;
  }
  return {
    ...(armor ? { armor } : {}),
    ...(typeof value.shield === 'boolean' ? { shield: value.shield } : {}),
    ...(weapons ? { weapons } : {}),
  };
}

function readCondition(value: unknown): WornCondition | undefined {
  const condition = readPlainCondition(value, ['anyOf']);
  if (!condition || !isObject(value) || value.anyOf === undefined) {
    return condition;
  }
  const anyOf = Array.isArray(value.anyOf) ? value.anyOf.map((part) => readPlainCondition(part)) : [];
  return anyOf.length > 0 && anyOf.every((part) => part !== undefined) ? { ...condition, anyOf } : undefined;
}

function readAmount(value: unknown): number | { value: string } | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return isObject(value) && isText(value.value) ? { value: value.value } : undefined;
}

const isDie = (value: unknown): value is string | number => isText(value) || (isWhole(value) && value > 1);

function readStrikeDamage(value: unknown): StrikeDamage | undefined {
  return isObject(value) && isDie(value.die) && isAbilityKey(value.ability)
    ? { die: value.die, ability: value.ability }
    : undefined;
}

function readKind(value: Record<string, unknown>, condition: WornCondition, isUnarmedKnown: boolean): ArmorRule[] {
  switch (value.kind) {
    case 'armor-class': {
      const { base } = value;
      const abilities = listOf(value.abilities, isAbilityKey);
      return typeof base === 'number' && Number.isInteger(base) && abilities
        ? [{ kind: 'armor-class', base, abilities, while: condition }]
        : [];
    }
    case 'bonus': {
      const { target } = value;
      const amount = readAmount(value.amount);
      return isDerivedValue(target) && amount !== undefined
        ? [{ kind: 'bonus', target, amount, while: condition }]
        : [];
    }
    case 'grants': {
      const targets = listOf(value.targets, isDerivedValue);
      return targets ? [{ kind: 'grants', targets, while: condition }] : [];
    }
    case 'weapon-style': {
      const { ability, die } = value;
      const weapons = listOf(value.weapons, isWeaponFilter);
      const isUnarmed = value.unarmed === undefined ? isUnarmedKnown : value.unarmed === true;
      const unarmed = isUnarmed ? { unarmed: true } : {};
      return weapons && isAbilityKey(ability) && isDie(die)
        ? [{ kind: 'weapon-style', weapons, ability, die, ...unarmed, while: condition }]
        : [];
    }
    case 'unarmed-strike': {
      const attack = isAbilityKey(value.attack) ? value.attack : undefined;
      const damage = readStrikeDamage(value.damage);
      const isRead =
        (value.attack === undefined || attack !== undefined) &&
        (value.damage === undefined || damage !== undefined) &&
        (attack !== undefined || damage !== undefined);
      return isRead
        ? [{ kind: 'unarmed-strike', ...(attack ? { attack } : {}), ...(damage ? { damage } : {}), while: condition }]
        : [];
    }
    case 'max-dexterity': {
      const { max } = value;
      return isWhole(max) && max > 2 ? [{ kind: 'max-dexterity', max, while: condition }] : [];
    }
    case 'feature':
      return [{ kind: 'feature', while: condition }];
    default:
      return [];
  }
}

function readRule(value: unknown, isUnarmedKnown: boolean): ArmorRule[] {
  const condition = isObject(value) ? readCondition(value.while) : undefined;
  if (!isObject(value) || !condition) {
    return [];
  }
  const option = value.option === undefined ? undefined : readOption(value.option);
  if (value.option !== undefined && !option) {
    return [];
  }
  return readKind(value, condition, isUnarmedKnown).map((rule) => (option ? { ...rule, option } : rule));
}

function readRules(value: unknown, isUnarmedKnown: boolean): ArmorRule[] {
  return Array.isArray(value) ? value.flatMap((rule) => readRule(rule, isUnarmedKnown)) : [];
}

// Why: packs built before armorRules existed lie over the plugin's entries and would lose these rules.
export function armorRulesOf(entry: Entry): readonly ArmorRule[] {
  const own = (entry.data as { armorRules?: unknown } | undefined)?.armorRules;
  const known = readRules((table as Record<string, unknown>)[entry.id], false);
  if (own === undefined || own === null) {
    return known;
  }
  return readRules(own, known.some((rule) => rule.kind === 'weapon-style' && rule.unarmed === true));
}

export function matchesWeapon(entry: Entry, { category, range, property }: WeaponFilter): boolean {
  const data = (entry.data ?? {}) as { category?: string; properties?: string[] };
  return (
    data.category === category &&
    (entry.tags?.includes(range) ?? false) &&
    (property === undefined || (data.properties ?? []).includes(property))
  );
}

function isHolding(wanted: WeaponCondition, held: readonly Entry[]): boolean {
  if (wanted === 'none') {
    return held.length === 0;
  }
  if (wanted === 'any') {
    return held.length > 0;
  }
  return held.every((weapon) => wanted.only.some((filter) => matchesWeapon(weapon, filter)));
}

export function isMet({ armor, shield, weapons, anyOf }: WornCondition, worn: WornState): boolean {
  return (
    (armor?.includes(worn.armor) ?? true) &&
    (shield === undefined || shield === worn.shield) &&
    (weapons === undefined || isHolding(weapons, worn.weapons)) &&
    (anyOf?.some((part) => isMet(part, worn)) ?? true)
  );
}
