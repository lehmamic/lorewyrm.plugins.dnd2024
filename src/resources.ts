import type { DerivedStats, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { actionsOf, isChosen, maximumAmount, offeredActions, resourceCopies, resourceKey } from './action-rules';
import { attunementPlaces, attunementResource } from './attunement';
import type { ActiveEntry } from './character';
import { chosenBy, type Referring } from './chosen-names';
import { hitDiceKinds } from './hit-points';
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

function hitDice({ active }: CharacterSheet): Resources {
  return Object.fromEntries(
    hitDiceKinds(active).map(({ resource, count }) => [resource, { max: count, recharge: longRest }]),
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

function granted({ active, entries }: CharacterSheet): Resources {
  const resources: Resources = {};
  for (const found of entries) {
    for (const grant of found.grants) {
      if (grant.type === 'resource') {
        const { resource, max, recharge } = grant;
        add(resources, resourceKey(resource, found, active), { max, ...(recharge ? { recharge } : {}) });
      }
    }
  }
  return resources;
}

function used(sheet: CharacterSheet, resources: Resources): Resources {
  for (const active of sheet.entries.filter(isInUse)) {
    for (const { resource, max, recharge } of actionsOf(active.entry).uses.filter((rule) =>
      isChosen(rule, active, sheet),
    )) {
      const found = { max: maximumAmount(max, active, sheet), ...(recharge ? { recharge } : {}) };
      for (const { resource: key } of resourceCopies(resource, active, sheet)) {
        add(resources, key, found);
      }
    }
  }
  return resources;
}

function givesAll(recharge: string | undefined, rest: string): boolean {
  return recharge === rest || (recharge === shortRest && rest === longRest);
}

function recovered(sheet: CharacterSheet, resources: Resources): Resources {
  const rules = sheet.entries.filter(isInUse).flatMap((source) =>
    actionsOf(source.entry).recovers.flatMap((rule) =>
      resourceCopies(rule.resource, source, sheet).map(({ resource }) => ({ ...rule, resource })),
    ),
  );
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

function givenBy(active: ActiveEntry, sheet: CharacterSheet): Set<string> {
  const granted = active.grants.flatMap((grant) =>
    grant.type === 'resource' ? [resourceKey(grant.resource, active, sheet.active)] : [],
  );
  const used = actionsOf(active.entry)
    .uses.filter((rule) => isChosen(rule, active, sheet))
    .flatMap(({ resource }) => resourceCopies(resource, active, sheet).map((copy) => copy.resource));
  return new Set([...granted, ...used]);
}

// Why: only the entry that gives a use names its picks there, so the land of Nature’s Sanctuary is not at the boxes of Wild Shape.
function noted(sheet: CharacterSheet, resources: Resources): Resources {
  const referring = new Map<string, Referring[]>();
  for (const { active, rule, copies } of offeredActions(sheet)) {
    const { chosen } = rule;
    if (!chosen?.length) {
      continue;
    }
    const given = givenBy(active, sheet);
    for (const { resource } of copies.filter((copy) => given.has(copy.resource))) {
      referring.set(resource, [...(referring.get(resource) ?? []), { source: active, chosen }]);
    }
  }
  for (const [key, found] of referring) {
    const known = resources[key];
    const chosen = chosenBy(found, sheet);
    if (known && chosen) {
      resources[key] = { ...known, note: chosen.note };
    }
  }
  return resources;
}

const elsewhere = /^(hitPoints|hitDice(\..+)?|attunement|pactSlots|spellSlots\..+|deathSaves\..+)$/;

export function isShownElsewhere(resource: string): boolean {
  return elsewhere.test(resource);
}

export type ResourceSource = { entry: Entry; copy?: number; regains?: LocalizedText };

export function resourceSources(sheet: CharacterSheet): Map<string, ResourceSource> {
  const sources = new Map<string, ResourceSource>();
  const addSource = (resource: string, source: ResourceSource) => {
    if (!sources.has(resource)) {
      sources.set(resource, source);
    }
  };
  for (const active of sheet.entries) {
    const { entry } = active;
    for (const grant of active.grants) {
      if (grant.type === 'resource') {
        addSource(resourceKey(grant.resource, active, sheet.active), { entry });
      }
    }
    const uses = isInUse(active) ? actionsOf(entry).uses.filter((rule) => isChosen(rule, active, sheet)) : [];
    for (const { resource: name, regains } of uses) {
      for (const { copy, resource } of resourceCopies(name, active, sheet)) {
        addSource(resource, { entry, copy, ...(regains ? { regains } : {}) });
      }
    }
  }
  return sources;
}

export function resourcesOf(sheet: CharacterSheet): Resources {
  const resources = recovered(sheet, {
    hitPoints: { max: sheet.hitPoints, recharge: longRest },
    ...hitDice(sheet),
    'deathSaves.successes': { max: 3, recharge: shortRest },
    'deathSaves.failures': { max: 3, recharge: shortRest },
    ...slots(sheet.values),
    ...used(sheet, granted(sheet)),
    [attunementResource]: { max: attunementPlaces(sheet.active) },
  });
  return noted(sheet, resources);
}
