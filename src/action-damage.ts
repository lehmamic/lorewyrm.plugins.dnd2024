import type { DamageRoll, Grant } from '@lorewyrm/plugin-api';

import {
  type ActionDamage,
  type ActionRule,
  maximumAmount,
  type OfferedAction,
  offeredActions,
  pickedIn,
} from './action-rules';
import { type CastLevel, castLevels } from './cast-levels';
import { type ActiveEntry, entriesById } from './character';
import { idAtLevel, slugOf, takenRollIds, uniqueId } from './entry-rolls';
import { castSources, type CharacterSheet } from './stats';
import { maximizesHealing } from './value-rules';

export type ActionDamageRoll = {
  roll: DamageRoll & { id: string };
  types: readonly string[];
  entry: string;
  isSpell: boolean;
  castLevel?: CastLevel;
  isMaximumHealing: boolean;
  isSplitHealing?: boolean;
};

export function actionId(entryId: string, ruleId: string): string {
  const slug = slugOf(entryId);
  return slug === ruleId ? slug : `${slug}-${ruleId}`;
}

export function damageKey({ active, rule }: Pick<OfferedAction, 'active' | 'rule'>): string {
  return `${active.entry.id}#${rule.id}`;
}

export function shownEntry(entryId: string, { feature, companion }: ActionRule, { entries }: CharacterSheet): string {
  const has = (wanted: string | undefined): wanted is string => wanted !== undefined && entriesById(entries).has(wanted);
  return [companion?.statblock, feature].find(has) ?? entryId;
}

const resistancePrefix = 'resistance.';

export function resistanceOf(target: string): string | undefined {
  return target.startsWith(resistancePrefix) ? target.slice(resistancePrefix.length) : undefined;
}

export function resistancesGranted(grants: readonly Grant[]): string[] {
  return grants.flatMap((grant) => (grant.type === 'value' ? (resistanceOf(grant.target) ?? []) : []));
}

export function damageTypesOf(
  { types, typeOfChoice }: ActionDamage,
  source: ActiveEntry,
  { active }: CharacterSheet,
): readonly string[] | undefined {
  if (typeOfChoice === undefined) {
    return types;
  }
  const picked = pickedIn(typeOfChoice, source, active);
  const granted = source.choices
    .flatMap(({ choice }) => (choice.id === typeOfChoice && choice.type === 'pick' ? (choice.options ?? []) : []))
    .filter(({ id }) => picked.includes(id))
    .flatMap(({ grants = [] }) => resistancesGranted(grants));
  return [...new Set(granted)];
}

export function diceOf(
  { count, die, bonus }: ActionDamage,
  source: ActiveEntry,
  sheet: CharacterSheet,
): { dice: string; bonus?: number } | undefined {
  const amount = maximumAmount(count, source, sheet);
  if (amount < 1) {
    return undefined;
  }
  const added = bonus ? maximumAmount(bonus, source, sheet, Number.NEGATIVE_INFINITY) : 0;
  if (!die) {
    return { dice: '1d1', bonus: amount - 1 + added };
  }
  const sides = maximumAmount(die, source, sheet);
  return sides > 0 ? { dice: `${amount}d${sides}`, ...(added === 0 ? {} : { bonus: added }) } : undefined;
}

export function actionDamageRolls(sheet: CharacterSheet): Map<string, ActionDamageRoll[]> {
  const offers = offeredActions(sheet);
  const taken = takenRollIds(sheet, offers.map(({ active, rule }) => actionId(active.entry.id, rule.id)));
  const found = new Map<string, ActionDamageRoll[]>();
  for (const offered of offers) {
    const { active, rule } = offered;
    const dice = rule.damage && diceOf(rule.damage, active, sheet);
    if (!dice) {
      continue;
    }
    const { scaling } = rule.damage!;
    const types = damageTypesOf(rule.damage!, active, sheet) ?? [];
    const levels = castLevels(sheet, active.entry, castSources(active));
    const isSpell = active.entry.type === 'spell';
    const isMaximumHealing = maximizesHealing(sheet.valueRules, { isSpell, resource: rule.resource });
    // Why: healing at its maximum is a flat number, and the dice of the damage are still rolled.
    const isSplit = isMaximumHealing && types.length > 1 && types.includes('healing');
    const damage = (levels.length > 0 ? levels : [undefined]).flatMap((castLevel): ActionDamageRoll[] => {
      const id = uniqueId(idAtLevel(`${actionId(active.entry.id, rule.id)}-damage`, castLevel), taken);
      const rollOf = (rollId: string, own: readonly string[]): ActionDamageRoll => ({
        roll: {
          id: rollId,
          type: 'damage',
          label: rule.label ?? active.entry.name,
          ...dice,
          ...(scaling ? { data: { scaling } } : {}),
          ...(own[0] && own.length === 1 ? { damageType: own[0] } : {}),
        },
        types: own,
        entry: shownEntry(active.entry.id, rule, sheet),
        isSpell,
        castLevel,
        isMaximumHealing,
      });
      if (!isSplit) {
        return [rollOf(id, types)];
      }
      const rolled = types.filter((found) => found !== 'healing');
      return [rollOf(id, rolled), { ...rollOf(uniqueId(`${id}-healing`, taken), ['healing']), isSplitHealing: true }];
    });
    found.set(damageKey(offered), damage);
  }
  return found;
}
