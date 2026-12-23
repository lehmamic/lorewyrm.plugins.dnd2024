import type { Entry, HostApiV1 } from '@lorewyrm/plugin-api';

import { optionTexts, weaponMasteries, weaponProperties } from './option-texts';

type WeaponData = {
  properties?: string[];
  mastery?: string;
  versatileDice?: string;
  range?: { normal: number; long: number };
};

export function weaponNotes(entry: Entry, hasMastery: boolean, host: HostApiV1): string {
  const { properties = [], mastery, versatileDice, range } = (entry.data ?? {}) as WeaponData;
  const distance = range && optionTexts(host.locale).feet(`${range.normal}/${range.long}`);
  const details: Record<string, string | undefined> = {
    ammunition: distance,
    thrown: distance,
    versatile: versatileDice,
  };
  return [
    ...properties.map((property) => {
      const name = host.localize(weaponProperties[property]) || property;
      return details[property] ? `${name} (${details[property]})` : name;
    }),
    ...(hasMastery && mastery ? [host.localize(weaponMasteries[mastery]) || mastery] : []),
  ].join(', ');
}
