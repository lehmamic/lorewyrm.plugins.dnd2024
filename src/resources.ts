import type { DerivedStats } from '@dm-tool/system-api';

import type { CharacterSheet } from './stats';

type Resources = NonNullable<DerivedStats['resources']>;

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

function granted({ entries }: CharacterSheet): Resources {
  const resources: Resources = {};
  for (const grant of entries.flatMap(({ grants }) => grants.filter((candidate) => candidate.type === 'resource'))) {
    const { resource, max, recharge } = grant;
    if (max > (resources[resource]?.max ?? 0)) {
      resources[resource] = { max, ...(recharge ? { recharge } : {}) };
    }
  }
  return resources;
}

export function resourcesOf(sheet: CharacterSheet): Resources {
  return {
    hitPoints: { max: sheet.hitPoints, recharge: longRest },
    hitDice: { max: sheet.level, recharge: longRest },
    ...slots(sheet.values),
    ...granted(sheet),
  };
}
