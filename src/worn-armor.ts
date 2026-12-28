import type { Entry, ValueGrant } from '@lorewyrm/plugin-api';

import { type ArmorRule, armorRulesOf, isMet, type WornCondition, type WornState } from './armor-rules';
import { type ActiveEntry, hasRole } from './character';
import { isInUse } from './inventory';
import { isArmor, itemCategory } from './item-kinds';
import { systemId } from './tables';

const armorCategories = ['light', 'medium', 'heavy'] as const;

type ArmorCategory = (typeof armorCategories)[number] | 'shield';

export type ArmorData = {
  baseArmorClass?: number;
  armorClassBonus?: number;
  strength?: number;
  stealthDisadvantage?: boolean;
};

export type Worn = { entry: Entry; category: ArmorCategory; data: ArmorData; isTrained: boolean };

export type WornArmor = { armor?: Worn; shield?: Worn };

function categoryOf(entry: Entry): ArmorCategory | undefined {
  const category = itemCategory(entry);
  return [...armorCategories, 'shield' as const].find((known) => known === category);
}

export function wornArmor(entries: readonly ActiveEntry[]): WornArmor {
  const worn = entries.flatMap(({ entry, equipped }): Worn[] => {
    const category = isArmor(entry) && equipped ? categoryOf(entry) : undefined;
    if (!category) {
      return [];
    }
    const training = category === 'shield' ? 'shields' : `${category}-armor`;
    const isTrained = hasRole(entries, `${systemId}:proficiency:${training}`, 'proficiency');
    return [{ entry, category, data: (entry.data ?? {}) as ArmorData, isTrained }];
  });
  return {
    armor: worn.find(({ category }) => category !== 'shield'),
    shield: worn.find(({ category }) => category === 'shield'),
  };
}

export function wornState({ armor, shield }: WornArmor): WornState {
  const category = armor?.category;
  return { armor: category === undefined || category === 'shield' ? 'none' : category, shield: shield !== undefined };
}

export function untrainedArmor({ armor }: WornArmor): Worn | undefined {
  return armor && !armor.isTrained ? armor : undefined;
}

export function rulesInUse(active: ActiveEntry): readonly ArmorRule[] {
  return isInUse(active) ? armorRulesOf(active.entry) : [];
}

export function metRules(entries: readonly ActiveEntry[], worn: WornArmor): ArmorRule[] {
  const state = wornState(worn);
  return entries.flatMap((active) => rulesInUse(active).filter((rule) => isMet(rule.while, state)));
}

export function inactiveFeatures(
  entries: readonly ActiveEntry[],
  worn: WornArmor,
): { entry: Entry; conditions: WornCondition[] }[] {
  return entries.flatMap((active) => {
    const conditions = unmetConditions(active, worn);
    return conditions.length > 0 ? [{ entry: active.entry, conditions }] : [];
  });
}

export function unmetConditions(active: ActiveEntry, worn: WornArmor): WornCondition[] {
  const state = wornState(worn);
  return rulesInUse(active)
    .filter((rule) => !isMet(rule.while, state))
    .map((rule) => rule.while);
}

export function armorClass(entries: readonly ActiveEntry[], worn: WornArmor, values: Record<string, number>): number {
  const dexterity = values.dexModifier!;
  const category = worn.armor?.category;
  const counted = category === 'heavy' ? 0 : category === 'medium' ? Math.min(dexterity, 2) : dexterity;
  const base = (worn.armor ? worn.armor.data.baseArmorClass! : 10) + counted;
  const formulas = metRules(entries, worn).flatMap((rule) =>
    rule.kind === 'armor-class'
      ? [rule.abilities.reduce((total, ability) => total + values[`${ability}Modifier`]!, rule.base)]
      : [],
  );
  const shield = worn.shield?.isTrained ? (worn.shield.data.armorClassBonus ?? 0) : 0;
  return Math.max(base, ...formulas) + shield;
}

export function grantsWhileWorn(
  entries: readonly ActiveEntry[],
  worn: WornArmor,
  values: Record<string, number>,
): ValueGrant[] {
  const state = wornState(worn);
  const own = entries.flatMap((active) => {
    const off = new Set(
      rulesInUse(active).flatMap((rule) => (rule.kind === 'grants' && !isMet(rule.while, state) ? rule.targets : [])),
    );
    return active.grants.filter((grant) => grant.type === 'value').filter(({ target }) => !off.has(target));
  });
  const bonuses = metRules(entries, worn).flatMap((rule): ValueGrant[] =>
    rule.kind === 'bonus'
      ? [
          {
            type: 'value',
            target: rule.target,
            amount: typeof rule.amount === 'number' ? rule.amount : (values[rule.amount.value] ?? 0),
          },
        ]
      : [],
  );
  return [...own, ...bonuses];
}

export function speedPenalty({ armor }: WornArmor, strength: number): number {
  return armor?.data.strength !== undefined && strength < armor.data.strength ? 10 : 0;
}
