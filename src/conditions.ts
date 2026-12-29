import type { Entry, FindEntry } from '@lorewyrm/plugin-api';

import { isObject, isText, isWhole } from './action-rules';
import type { SourcedGrant } from './item-effects';
import { camelCase } from './tables';
import { type AdvantageTarget, everyCheck, everySave, isAdvantageTarget } from './value-rules';

const everyAttack = 'attack.all';
const immunityPrefix = 'conditionImmunity.';
const speedPrefix = 'speed.';
const testValues = ['initiative', 'spellAttack'];
const testPrefixes = ['save.', 'skill.'];

export type RollType = 'attack' | 'check' | 'save';

export type ConditionTarget = AdvantageTarget | typeof everyCheck | typeof everySave | typeof everyAttack;

type RollEffect = 'advantage' | 'disadvantage' | 'automatic-failure';

export type ConditionRule =
  | { kind: 'includes'; conditions: readonly string[] }
  | { kind: 'd20-tests'; perLevel: number }
  | { kind: 'speed'; perLevel: number }
  | { kind: 'no-speed' }
  | { kind: RollEffect; targets: readonly ConditionTarget[] };

export type ActiveCondition = {
  entry: Entry;
  level: number;
  rules: readonly ConditionRule[];
  from: readonly Entry[];
};

function isConditionTarget(value: unknown): value is ConditionTarget {
  return value === everyCheck || value === everySave || value === everyAttack || isAdvantageTarget(value);
}

function listOf<T>(value: unknown, isItem: (item: unknown) => item is T): T[] | undefined {
  return Array.isArray(value) && value.length > 0 && value.every(isItem) ? value : undefined;
}

function readRule(value: unknown): ConditionRule[] {
  if (!isObject(value)) {
    return [];
  }
  switch (value.kind) {
    case 'includes': {
      const conditions = listOf(value.conditions, isText);
      return conditions ? [{ kind: 'includes', conditions }] : [];
    }
    case 'd20-tests':
    case 'speed': {
      const { kind, perLevel } = value;
      return isWhole(perLevel) && perLevel > 0 ? [{ kind, perLevel }] : [];
    }
    case 'no-speed':
      return [{ kind: 'no-speed' }];
    case 'advantage':
    case 'disadvantage':
    case 'automatic-failure': {
      const targets = listOf(value.targets, isConditionTarget);
      return targets ? [{ kind: value.kind, targets }] : [];
    }
    default:
      return [];
  }
}

function conditionRulesOf(entry: Entry): readonly ConditionRule[] {
  const rules = (entry.data as { conditionRules?: unknown } | undefined)?.conditionRules;
  return Array.isArray(rules) ? rules.flatMap(readRule) : [];
}

function includedIn(rules: readonly ConditionRule[]): string[] {
  return rules.flatMap((rule) => (rule.kind === 'includes' ? rule.conditions : []));
}

function immunityOf(id: string): string {
  return `${immunityPrefix}${camelCase(id.split(':').pop()!)}`;
}

function grantsOf({ entry }: ActiveCondition): SourcedGrant[] {
  return (entry.grants ?? []).flatMap((grant) => (grant.type === 'value' ? [{ ...grant, source: entry }] : []));
}

type Found = ActiveCondition & { from: Entry[]; isSet: boolean };

function resolve(set: Record<string, number>, find: FindEntry, immunities: ReadonlySet<string>): ActiveCondition[] {
  const found = new Map<string, Found>();
  for (const [setId, setLevel] of Object.entries(set)) {
    const setEntry = setLevel > 0 && !immunities.has(immunityOf(setId)) ? find(setId) : null;
    if (!setEntry) {
      continue;
    }
    const reached = new Set([setId]);
    const open = [setEntry];
    for (const entry of open) {
      const isSet = entry === setEntry;
      const level = isSet ? setLevel : 1;
      const known = found.get(entry.id) ?? { entry, level, rules: conditionRulesOf(entry), from: [], isSet };
      known.level = Math.max(known.level, level);
      known.isSet ||= isSet;
      if (!isSet) {
        known.from.push(setEntry);
      }
      found.set(entry.id, known);
      for (const id of includedIn(known.rules)) {
        const included = reached.has(id) || immunities.has(immunityOf(id)) ? null : find(id);
        reached.add(id);
        if (included) {
          open.push(included);
        }
      }
    }
  }
  return [...found.values()].map(({ entry, level, rules, from, isSet }) => ({
    entry,
    level,
    rules,
    from: isSet ? [] : from,
  }));
}

export function activeConditions(
  set: Record<string, number>,
  find: FindEntry,
  values: Record<string, number>,
  overrides: Record<string, number>,
): ActiveCondition[] {
  const known = { ...values, ...overrides };
  const immunities = Object.keys(known).filter((key) => key.startsWith(immunityPrefix) && known[key]! >= 1);
  const granted = resolve(set, find, new Set(immunities))
    .flatMap(grantsOf)
    .filter(({ target, amount }) => target.startsWith(immunityPrefix) && amount >= 1 && overrides[target] === undefined)
    .map(({ target }) => target);
  return resolve(set, find, new Set([...immunities, ...granted]));
}

export function conditionGrants(conditions: readonly ActiveCondition[]): SourcedGrant[] {
  return conditions.flatMap(grantsOf);
}

function strongest(conditions: readonly ActiveCondition[], kind: 'd20-tests' | 'speed'): number {
  const amounts = conditions.flatMap(({ level, rules }) =>
    rules.flatMap((rule) => (rule.kind === kind && 'perLevel' in rule ? [rule.perLevel * level] : [])),
  );
  return Math.max(0, ...amounts);
}

export function d20Reduction(conditions: readonly ActiveCondition[]): number {
  return strongest(conditions, 'd20-tests');
}

export function applyToD20Values(values: Record<string, number>, conditions: readonly ActiveCondition[]): void {
  const reduction = d20Reduction(conditions);
  for (const key of Object.keys(values)) {
    if (testValues.includes(key) || testPrefixes.some((prefix) => key.startsWith(prefix))) {
      values[key] = values[key]! - reduction;
    }
  }
}

export function applyToSpeeds(values: Record<string, number>, conditions: readonly ActiveCondition[]): void {
  const isStopped = conditions.some(({ rules }) => rules.some(({ kind }) => kind === 'no-speed'));
  const reduction = strongest(conditions, 'speed');
  if (!isStopped && reduction === 0) {
    return;
  }
  for (const key of Object.keys(values).filter((key) => key.startsWith(speedPrefix))) {
    values[key] = isStopped ? 0 : Math.max(0, values[key]! - reduction);
  }
}

export function conditionsFor(
  conditions: readonly ActiveCondition[],
  effect: RollEffect,
  { type, target }: { type: RollType; target?: AdvantageTarget },
): ActiveCondition[] {
  return conditions.filter(({ rules }) =>
    rules.some(
      (rule) =>
        rule.kind === effect &&
        'targets' in rule &&
        rule.targets.some((named) => named === target || named === `${type}.all`),
    ),
  );
}
