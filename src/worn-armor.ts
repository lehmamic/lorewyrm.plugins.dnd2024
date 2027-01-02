import type { Entry, FindEntry, HostApiV1, LocalizedText, ValueGrant } from '@lorewyrm/plugin-api';

import { type ChosenOption, isChosen } from './action-rules';
import { type ArmorRule, armorRulesOf, isMet, type WornCondition, type WornState } from './armor-rules';
import { conditionText } from './armor-texts';
import { type ActiveCharacter, type ActiveEntry, entriesById, hasRole } from './character';
import { isInUse, isItem } from './inventory';
import type { SourcedGrant } from './item-effects';
import { baseItemOf, isArmor, isWeapon, itemCategory } from './item-kinds';
import { systemId } from './tables';

const armorCategories = ['light', 'medium', 'heavy'] as const;

type ArmorCategory = (typeof armorCategories)[number] | 'shield';

export type ArmorData = {
  baseArmorClass?: number;
  armorClassBonus?: number;
  strength?: number;
  stealthDisadvantage?: boolean;
  trained?: boolean;
};

export type Worn = { entry: Entry; category: ArmorCategory; data: ArmorData; isTrained: boolean };

export type WornArmor = { armor?: Worn; shield?: Worn; weapons: readonly Entry[] };

export type ActiveArmorRule = { rule: ArmorRule; source: ActiveEntry };

export type InactiveFeature = {
  source: ActiveEntry;
  option?: ChosenOption;
  label?: LocalizedText;
  conditions: WornCondition[];
};

function categoryOf(entry: Entry): ArmorCategory | undefined {
  const category = itemCategory(entry);
  return [...armorCategories, 'shield' as const].find((known) => known === category);
}

function heldWeapon(entry: Entry, find: FindEntry): Entry {
  if (entry.type === 'weapon') {
    return entry;
  }
  const properties = (entry.data as { properties?: string[] } | undefined)?.properties;
  return baseItemOf(entry, find) ?? { ...entry, data: { category: itemCategory(entry), properties } };
}

export function wornArmor(entries: readonly ActiveEntry[], find: FindEntry): WornArmor {
  const worn = entries.flatMap(({ entry, equipped }): Worn[] => {
    const category = isArmor(entry) && equipped ? categoryOf(entry) : undefined;
    if (!category) {
      return [];
    }
    const training = category === 'shield' ? 'shields' : `${category}-armor`;
    const data = (entry.data ?? {}) as ArmorData;
    const isTrained = data.trained === true || hasRole(entries, `${systemId}:proficiency:${training}`, 'proficiency');
    return [{ entry, category, data, isTrained }];
  });
  return {
    armor: worn.find(({ category }) => category !== 'shield'),
    shield: worn.find(({ category }) => category === 'shield'),
    weapons: entries.flatMap(({ entry, equipped }) =>
      equipped && isWeapon(entry) ? [heldWeapon(entry, find)] : [],
    ),
  };
}

export function wornState({ armor, shield, weapons }: WornArmor): WornState {
  const category = armor?.category;
  return {
    armor: category === undefined || category === 'shield' ? 'none' : category,
    shield: shield !== undefined,
    weapons,
  };
}

export function untrainedArmor({ armor }: WornArmor): Worn | undefined {
  return armor && !armor.isTrained ? armor : undefined;
}

export function activeArmorRules(active: ActiveCharacter, entries: readonly ActiveEntry[]): ActiveArmorRule[] {
  return entries.filter(isInUse).flatMap((source) =>
    armorRulesOf(source.entry)
      .filter((rule) => isChosen(rule, source, { active }))
      .map((rule) => ({ rule, source })),
  );
}

export function keepsWeaponRules(active: ActiveCharacter): (entry: Entry) => boolean {
  const limits = activeArmorRules(active, active.entries).flatMap(({ rule: { while: condition } }) =>
    typeof condition.weapons === 'object' ? [{ weapons: condition.weapons }] : [],
  );
  return (entry) => {
    const weapons = [heldWeapon(entry, active.find)];
    return limits.every((limit) => isMet(limit, { armor: 'none', shield: false, weapons }));
  };
}

export function isSameOption(left: ChosenOption | undefined, right: ChosenOption | undefined): boolean {
  return left?.choice === right?.choice && left?.option === right?.option;
}

function metRules(rules: readonly ActiveArmorRule[], worn: WornArmor): ActiveArmorRule[] {
  const state = wornState(worn);
  return rules.filter(({ rule }) => isMet(rule.while, state));
}

function unmetRules(rules: readonly ActiveArmorRule[], worn: WornArmor): ActiveArmorRule[] {
  const met = new Set(metRules(rules, worn));
  const isCovered = ({ rule, source }: ActiveArmorRule) =>
    rule.kind === 'unarmed-strike' &&
    [...met].some(
      ({ rule: other, source: owner }) =>
        other.kind === 'unarmed-strike' &&
        owner === source &&
        isSameOption(other.option, rule.option) &&
        (!rule.attack || other.attack !== undefined) &&
        (!rule.damage || other.damage !== undefined),
    );
  return rules.filter((found) => !met.has(found) && !isCovered(found));
}

type Wearing = { armorRules: readonly ActiveArmorRule[]; worn: WornArmor };

export function unmetConditions(
  { armorRules, worn }: Wearing,
  source: ActiveEntry,
  option?: ChosenOption,
): WornCondition[] {
  return unmetRules(armorRules, worn)
    .filter((found) => found.source === source)
    .filter(({ rule }) => !rule.option || isSameOption(rule.option, option))
    .map(({ rule }) => rule.while);
}

function optionLabel(
  { choices }: ActiveEntry,
  { choice, option }: ChosenOption,
  entries: readonly ActiveEntry[],
): LocalizedText | undefined {
  const fixed = choices
    .flatMap((found) => (found.choice.id === choice && found.choice.type === 'pick' ? (found.choice.options ?? []) : []))
    .find(({ id }) => id === option);
  return fixed?.label ?? entriesById(entries).get(option)?.entry.name;
}

export function inactiveFeatures({
  entries,
  armorRules,
  worn,
}: Wearing & { entries: readonly ActiveEntry[] }): InactiveFeature[] {
  const found: InactiveFeature[] = [];
  for (const { rule, source } of unmetRules(armorRules, worn)) {
    const { option } = rule;
    const known = found.find((line) => line.source === source && isSameOption(line.option, option));
    if (known) {
      known.conditions.push(rule.while);
    } else {
      const label = option ? optionLabel(source, option, entries) : undefined;
      found.push({ source, option, label, conditions: [rule.while] });
    }
  }
  return found;
}

export function inactiveText({ source, label, conditions }: InactiveFeature, host: HostApiV1, locale: string): string {
  const name = host.localize(source.entry.name, locale);
  const shown = new Set(conditions.map((condition) => conditionText(condition, locale)));
  return `${label ? `${name}: ${host.localize(label, locale)}` : name} (${[...shown].join(', ')})`;
}

const mediumDexterity = 2;

export function armorClass(
  rules: readonly ActiveArmorRule[],
  worn: WornArmor,
  values: Record<string, number>,
): { value: number; formula?: { value: number; source: Entry }; raisedByItem?: { amount: number; source: Entry } } {
  const dexterity = values.dexModifier!;
  const category = worn.armor?.category;
  const met = metRules(rules, worn);
  const maxima = met
    .flatMap(({ rule, source }) => (rule.kind === 'max-dexterity' ? [{ max: rule.max, source: source.entry }] : []))
    .sort((left, right) => right.max - left.max);
  const limit = maxima[0]?.max ?? mediumDexterity;
  const counted = category === 'heavy' ? 0 : category === 'medium' ? Math.min(dexterity, limit) : dexterity;
  const base = (worn.armor ? worn.armor.data.baseArmorClass! : 10) + counted;
  const [formula] = met
    .flatMap(({ rule, source }) => {
      if (rule.kind !== 'armor-class') {
        return [];
      }
      const value = rule.abilities.reduce((total, key) => total + values[`${key}Modifier`]!, rule.base);
      return [{ value, source: source.entry }];
    })
    .sort((left, right) => right.value - left.value);
  const shield = worn.shield?.isTrained ? (worn.shield.data.armorClassBonus ?? 0) : 0;
  if (formula && formula.value > base) {
    return { value: formula.value + shield, formula };
  }
  const item = maxima.find(({ source }) => isItem(source));
  const withoutItems = maxima.find(({ source }) => !isItem(source))?.max ?? mediumDexterity;
  const amount = category === 'medium' ? counted - Math.min(dexterity, withoutItems) : 0;
  return { value: base + shield, ...(item && amount > 0 ? { raisedByItem: { amount, source: item.source } } : {}) };
}

function optionGrants({ choices }: ActiveEntry, { choice, option }: ChosenOption) {
  return choices.flatMap((found) =>
    found.choice.id === choice && found.choice.type === 'pick'
      ? (found.choice.options ?? []).filter(({ id }) => id === option).flatMap(({ grants = [] }) => grants)
      : [],
  );
}

export function grantsWhileWorn(
  { entries, armorRules, worn }: Wearing & { entries: readonly ActiveEntry[] },
  values: Record<string, number>,
): SourcedGrant[] {
  const unmet = unmetRules(armorRules, worn);
  const own = entries.flatMap((active) => {
    const off = unmet.flatMap(({ rule, source }) =>
      source === active && rule.kind === 'grants'
        ? [{ targets: rule.targets, brought: rule.option && new Set<unknown>(optionGrants(active, rule.option)) }]
        : [],
    );
    const isOff = (grant: ValueGrant) =>
      off.some(({ targets, brought }) => targets.includes(grant.target) && (brought?.has(grant) ?? true));
    return active.grants
      .filter((grant) => grant.type === 'value')
      .filter((grant) => !isOff(grant))
      .map((grant) => ({ ...grant, source: active.entry }));
  });
  const bonuses = metRules(armorRules, worn).flatMap(({ rule, source }): SourcedGrant[] =>
    rule.kind === 'bonus'
      ? [
          {
            type: 'value',
            target: rule.target,
            amount: typeof rule.amount === 'number' ? rule.amount : (values[rule.amount.value] ?? 0),
            source: source.entry,
          },
        ]
      : [],
  );
  return [...own, ...bonuses];
}

export function speedPenalty({ armor }: WornArmor, strength: number): number {
  return armor?.data.strength !== undefined && strength < armor.data.strength ? 10 : 0;
}
