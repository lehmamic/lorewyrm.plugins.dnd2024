import type { DerivedStats, Entry } from '@lorewyrm/plugin-api';

import { actionsOf, isChosen, maximumAmount } from './action-rules';
import { attunementPlaces, attunementResource } from './attunement';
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
      add(resources, resource, { max: maximumAmount(max, sheet), recharge });
    }
  }
  return resources;
}

function givesAll(recharge: string | undefined, rest: string): boolean {
  return recharge === rest || (recharge === shortRest && rest === longRest);
}

function recovered(sheet: CharacterSheet, resources: Resources): Resources {
  const rules = sheet.entries.filter(isInUse).flatMap(({ entry }) => actionsOf(entry).recovers);
  for (const [key, { max, recharge }] of Object.entries(resources)) {
    const parts = new Map<string, number>();
    for (const { resource, rest, amount } of rules) {
      if (resource === key && !givesAll(recharge, rest)) {
        parts.set(rest, Math.max(parts.get(rest) ?? 0, amount));
      }
    }
    if (parts.size > 0) {
      const all = recharge ? [{ rest: recharge, amount: 'all' as const }] : [];
      resources[key] = { max, recharges: [...[...parts].map(([rest, amount]) => ({ rest, amount })), ...all] };
    }
  }
  return resources;
}

const elsewhere = /^(hitPoints|hitDice|attunement|pactSlots|spellSlots\..+|deathSaves\..+)$/;

export function isShownElsewhere(resource: string): boolean {
  return elsewhere.test(resource);
}

export function resourceSources(sheet: CharacterSheet): Map<string, Entry> {
  const sources = new Map<string, Entry>();
  for (const active of sheet.entries) {
    const ofGrants = active.grants.flatMap((grant) => (grant.type === 'resource' ? [grant.resource] : []));
    const ofUses = isInUse(active)
      ? actionsOf(active.entry)
          .uses.filter((rule) => isChosen(rule, active, sheet))
          .map(({ resource }) => resource)
      : [];
    for (const resource of [...ofGrants, ...ofUses]) {
      if (!sources.has(resource)) {
        sources.set(resource, active.entry);
      }
    }
  }
  return sources;
}

export function resourcesOf(sheet: CharacterSheet): Resources {
  return recovered(sheet, {
    hitPoints: { max: sheet.hitPoints, recharge: longRest },
    hitDice: { max: sheet.level, recharge: longRest },
    'deathSaves.successes': { max: 3, recharge: shortRest },
    'deathSaves.failures': { max: 3, recharge: shortRest },
    ...slots(sheet.values),
    ...used(sheet, granted(sheet)),
    [attunementResource]: { max: attunementPlaces(sheet.active) },
  });
}
