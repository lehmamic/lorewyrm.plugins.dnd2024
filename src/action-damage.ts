import type { DamageRoll } from '@lorewyrm/plugin-api';

import { type ActionDamage, type ActionRule, maximumAmount, type OfferedAction, offeredActions } from './action-rules';
import type { ActiveEntry } from './character';
import { entryRolls, slugOf } from './entry-rolls';
import type { CharacterSheet } from './stats';

export type ActionDamageRoll = {
  roll: DamageRoll & { id: string };
  types: readonly string[];
  entry: string;
  isSpell: boolean;
};

export function actionId(entryId: string, ruleId: string): string {
  const slug = slugOf(entryId);
  return slug === ruleId ? slug : `${slug}-${ruleId}`;
}

export function damageKey({ active, rule }: OfferedAction): string {
  return `${active.entry.id}#${rule.id}`;
}

export function shownEntry(entryId: string, { feature }: ActionRule, { entries }: CharacterSheet): string {
  return feature && entries.some(({ entry }) => entry.id === feature) ? feature : entryId;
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

export function actionDamageRolls(sheet: CharacterSheet): Map<string, ActionDamageRoll> {
  const taken = new Set(entryRolls(sheet).flatMap(({ rolls }) => rolls.map(({ id }) => id)));
  const found = new Map<string, ActionDamageRoll>();
  for (const offered of offeredActions(sheet)) {
    const { active, rule } = offered;
    const dice = rule.damage && diceOf(rule.damage, active, sheet);
    if (!dice) {
      continue;
    }
    const base = `${actionId(active.entry.id, rule.id)}-damage`;
    let id = base;
    for (let count = 2; taken.has(id); count++) {
      id = `${base}-${count}`;
    }
    taken.add(id);
    const { types = [], scaling } = rule.damage!;
    const [type, ...further] = types;
    found.set(damageKey(offered), {
      roll: {
        id,
        type: 'damage',
        label: rule.label ?? active.entry.name,
        ...dice,
        ...(scaling ? { data: { scaling } } : {}),
        ...(type && further.length === 0 ? { damageType: type } : {}),
      },
      types,
      entry: shownEntry(active.entry.id, rule, sheet),
      isSpell: active.entry.type === 'spell',
    });
  }
  return found;
}
