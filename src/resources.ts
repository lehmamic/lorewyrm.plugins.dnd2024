import type { DerivedStats } from '@lorewyrm/plugin-api';

import { actionsOf, isChosen, type Maximum } from './action-rules';
import { isInUse } from './inventory';
import type { CharacterSheet } from './stats';

export type Resources = NonNullable<DerivedStats['resources']>;

type Resource = Resources[string];

const longRest = 'long-rest';
const shortRest = 'short-rest';
const spellSlots = 'spellSlots.';
const pactSlots = 'pactSlots';

function slots(values: Record<string, number>): Resources {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([key, max]) => max > 0 && (key === pactSlots || key.startsWith(spellSlots)))
      .map(([key, max]) => [key, { max, recharge: key === pactSlots ? shortRest : longRest }]),
  );
}

function add(resources: Resources, key: string, found: Resource) {
  const known = resources[key];
  const isBetter =
    found.max > (known?.max ?? 0) || (found.max === known?.max && found.recharge === shortRest);
  if (isBetter) {
    resources[key] = found;
  }
}

function amountOf(max: Maximum, { level, values }: CharacterSheet): number {
  switch (max.kind) {
    case 'fixed':
      return max.amount;
    case 'value': {
      const value = max.value === 'level' ? level : (values[max.value] ?? 0);
      return Math.max(value * (max.times ?? 1), max.min ?? 0);
    }
    case 'steps':
      return max.steps.filter((step) => step.at <= level).at(-1)?.amount ?? 0;
    default: {
      const unknown: never = max;
      return unknown;
    }
  }
}

function granted({ entries }: CharacterSheet): Resources {
  const resources: Resources = {};
  for (const grant of entries.flatMap(({ grants }) => grants.filter((candidate) => candidate.type === 'resource'))) {
    const { resource, max, recharge } = grant;
    add(resources, resource, { max, ...(recharge ? { recharge } : {}) });
  }
  return resources;
}

function used(sheet: CharacterSheet, resources: Resources): Resources {
  for (const active of sheet.entries.filter(isInUse)) {
    for (const { resource, max, recharge } of actionsOf(active.entry).uses.filter((rule) =>
      isChosen(rule, active, sheet),
    )) {
      add(resources, resource, { max: amountOf(max, sheet), recharge });
    }
  }
  return resources;
}

export function resourcesOf(sheet: CharacterSheet): Resources {
  return {
    hitPoints: { max: sheet.hitPoints, recharge: longRest },
    hitDice: { max: sheet.level, recharge: longRest },
    'deathSaves.successes': { max: 3, recharge: shortRest },
    'deathSaves.failures': { max: 3, recharge: shortRest },
    ...slots(sheet.values),
    ...used(sheet, granted(sheet)),
  };
}
