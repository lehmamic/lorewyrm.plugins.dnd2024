import type { Entry, ValueGrant } from '@lorewyrm/plugin-api';

import { type ChosenOption, isChosen, isObject, isText, isWhole, pickedIn, readOption } from './action-rules';
import type { ActiveCharacter, ActiveEntry } from './character';
import { isInUse } from './inventory';
import type { CharacterSheet } from './stats';
import { isAbility } from './tables';

const movementIds = ['climb', 'swim', 'fly', 'burrow'] as const;

type Movement = (typeof movementIds)[number];

type DerivedAmount = { value: string; min?: number };

type SpellSelection = { by: 'tags'; tags: readonly string[] } | { by: 'choice'; choice: string };

export type ValueRule = { option?: ChosenOption } & (
  | { kind: 'bonus'; targets: readonly string[]; amount: DerivedAmount }
  | { kind: 'half-proficiency' }
  | { kind: 'spell-damage'; spells: SpellSelection; amount: DerivedAmount }
  | { kind: 'speed'; movements: readonly Movement[] }
);

export type ActiveValueRule = { rule: ValueRule; source: ActiveEntry };

const isTarget = (value: unknown): value is string => isText(value) && !isAbility(value);
const isMovement = (value: unknown): value is Movement => (movementIds as readonly unknown[]).includes(value);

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
    default:
      return undefined;
  }
}

function readRule(value: unknown): ValueRule[] {
  if (!isObject(value)) {
    return [];
  }
  const option = value.option === undefined ? undefined : readOption(value.option);
  if (value.option !== undefined && !option) {
    return [];
  }
  const chosen = option ? { option } : {};
  switch (value.kind) {
    case 'bonus': {
      const targets = listOf(value.targets, isTarget);
      const amount = readAmount(value.amount);
      return targets && amount ? [{ kind: 'bonus', targets, amount, ...chosen }] : [];
    }
    case 'half-proficiency':
      return [{ kind: 'half-proficiency', ...chosen }];
    case 'spell-damage': {
      const spells = readSpells(value.spells);
      const amount = readAmount(value.amount);
      return spells && amount ? [{ kind: 'spell-damage', spells, amount, ...chosen }] : [];
    }
    case 'speed': {
      const movements = listOf(value.movements, isMovement);
      return movements ? [{ kind: 'speed', movements, ...chosen }] : [];
    }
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
      .filter((rule) => isChosen(rule, source, { active }))
      .map((rule) => ({ rule, source })),
  );
}

function amountOf({ value, min }: DerivedAmount, values: Record<string, number>): number | undefined {
  const amount = values[value];
  return amount === undefined || min === undefined ? amount : Math.max(min, amount);
}

export function bonusGrants(rules: readonly ActiveValueRule[], values: Record<string, number>): ValueGrant[] {
  return rules.flatMap(({ rule }): ValueGrant[] => {
    if (rule.kind !== 'bonus') {
      return [];
    }
    const amount = amountOf(rule.amount, values);
    return amount === undefined ? [] : rule.targets.map((target) => ({ type: 'value', target, amount }));
  });
}

export function hasHalfProficiency(rules: readonly ActiveValueRule[]): boolean {
  return rules.some(({ rule }) => rule.kind === 'half-proficiency');
}

export function spellDamageBonus(
  { valueRules, active, level, values }: Pick<CharacterSheet, 'valueRules' | 'active' | 'level' | 'values'>,
  spell: ActiveEntry,
): number {
  return valueRules.reduce((total, { rule, source }) => {
    if (rule.kind !== 'spell-damage') {
      return total;
    }
    const { spells } = rule;
    const isSelected =
      spells.by === 'tags'
        ? spells.tags.every((tag) => spell.entry.tags?.includes(tag))
        : pickedIn(spells.choice, source, active).includes(spell.entry.id);
    return isSelected ? total + (amountOf(rule.amount, { ...values, level }) ?? 0) : total;
  }, 0);
}

export function applySpeeds(rules: readonly ActiveValueRule[], values: Record<string, number>): void {
  const walk = values['speed.walk'];
  if (walk === undefined) {
    return;
  }
  for (const { rule } of rules) {
    if (rule.kind === 'speed') {
      for (const movement of rule.movements) {
        values[`speed.${movement}`] = Math.max(values[`speed.${movement}`] ?? 0, walk);
      }
    }
  }
}
