import type { Entry } from '@lorewyrm/plugin-api';

import table from '../armor-rules.json';
import { type Ability, isAbility } from './tables';

export const wornKinds = ['none', 'light', 'medium', 'heavy'] as const;

export type WornKind = (typeof wornKinds)[number];

export type WornState = { armor: WornKind; shield: boolean };

export type WornCondition = { armor?: readonly WornKind[]; shield?: boolean };

export type WeaponFilter = { category: string; range: 'melee' | 'ranged'; property?: string };

export type ArmorRule = { while: WornCondition } & (
  | { kind: 'armor-class'; base: number; abilities: readonly Ability[] }
  | { kind: 'bonus'; target: string; amount: number | { value: string } }
  | { kind: 'grants'; targets: readonly string[] }
  | { kind: 'weapon-style'; weapons: readonly WeaponFilter[]; ability: Ability; die: string; unarmed?: boolean }
  | { kind: 'feature' }
);

type Unread = Record<string, unknown>;

function isObject(value: unknown): value is Unread {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function listOf<T>(value: unknown, isItem: (item: unknown) => item is T): T[] | undefined {
  return Array.isArray(value) && value.every(isItem) ? value : undefined;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isWornKind = (value: unknown): value is WornKind => (wornKinds as readonly unknown[]).includes(value);
const isAbilityKey = (value: unknown): value is Ability => isText(value) && isAbility(value);
const isDerivedValue = (value: unknown): value is string => isText(value) && !isAbility(value);

function isWeaponFilter(value: unknown): value is WeaponFilter {
  return (
    isObject(value) &&
    isText(value.category) &&
    (value.range === 'melee' || value.range === 'ranged') &&
    (value.property === undefined || isText(value.property))
  );
}

function readCondition(value: unknown): WornCondition | undefined {
  if (!isObject(value) || Object.keys(value).some((key) => key !== 'armor' && key !== 'shield')) {
    return undefined;
  }
  const armor = value.armor === undefined ? undefined : listOf(value.armor, isWornKind);
  const isShieldRead = value.shield === undefined || typeof value.shield === 'boolean';
  if ((value.armor !== undefined && !armor) || !isShieldRead) {
    return undefined;
  }
  return {
    ...(armor ? { armor } : {}),
    ...(typeof value.shield === 'boolean' ? { shield: value.shield } : {}),
  };
}

function readAmount(value: unknown): number | { value: string } | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return isObject(value) && isText(value.value) ? { value: value.value } : undefined;
}

function readRule(value: unknown, isUnarmedKnown: boolean): ArmorRule[] {
  const condition = isObject(value) ? readCondition(value.while) : undefined;
  if (!isObject(value) || !condition) {
    return [];
  }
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
      return weapons && isAbilityKey(ability) && isText(die)
        ? [{ kind: 'weapon-style', weapons, ability, die, ...unarmed, while: condition }]
        : [];
    }
    case 'feature':
      return [{ kind: 'feature', while: condition }];
    default:
      return [];
  }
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

export function isMet({ armor, shield }: WornCondition, worn: WornState): boolean {
  return (armor?.includes(worn.armor) ?? true) && (shield === undefined || shield === worn.shield);
}
