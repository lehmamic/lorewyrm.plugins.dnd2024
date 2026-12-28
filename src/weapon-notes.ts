import type { Entry, HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import type { ActiveEntry } from './character';
import { itemCategory } from './item-kinds';
import { diceText } from './item-texts';
import { optionTexts, weaponMasteries, weaponProperties } from './option-texts';
import { weaponRange } from './ranges';
import type { CharacterSheet } from './stats';
import { usedMastery } from './weapon-masteries';

type WeaponData = {
  properties?: string[];
  mastery?: string;
  versatileDice?: string;
  range?: { normal: number; long: number };
};

const textLimit = 300;

const weaponKinds: Record<string, LocalizedText> = {
  simple: { en: 'Simple weapon', de: 'Einfache Waffe' },
  martial: { en: 'Martial weapon', de: 'Kriegswaffe' },
};
const otherWeapon: LocalizedText = { en: 'Weapon', de: 'Waffe' };

function namesOf({ properties = [] }: WeaponData, mastery: string | undefined, locale: string): string[] {
  const nameOf = (names: Record<string, LocalizedText>, id: string) =>
    names[id]?.[locale.split('-')[0] === 'de' ? 'de' : 'en'] ?? id;
  return [
    ...properties.map((property) => nameOf(weaponProperties, property)),
    ...(mastery ? [nameOf(weaponMasteries, mastery)] : []),
  ];
}

export function weaponNotes(entry: Entry, hasMastery: boolean, host: HostApiV1): string {
  const { properties = [], mastery, versatileDice, range } = (entry.data ?? {}) as WeaponData;
  const distance = range && optionTexts(host.locale).feet(`${range.normal}/${range.long}`);
  const details: Record<string, string | undefined> = {
    ammunition: distance,
    thrown: distance,
    versatile: versatileDice && diceText(versatileDice, host.locale),
  };
  return [
    ...properties.map((property) => {
      const name = host.localize(weaponProperties[property]) || property;
      return details[property] ? `${name} (${details[property]})` : name;
    }),
    ...(hasMastery && mastery ? [host.localize(weaponMasteries[mastery]) || mastery] : []),
  ].join(', ');
}

export function propertyNames(entry: Entry, unexplainedMastery: string | undefined): LocalizedText {
  const data = (entry.data ?? {}) as WeaponData;
  const inLocale = (locale: 'en' | 'de') => {
    const names = namesOf(data, unexplainedMastery, locale);
    // Why: without properties the app shows the notes of the attack, and so the range and the mastery twice.
    const shown = names.length > 0 ? names.join(', ') : (weaponKinds[itemCategory(entry) ?? ''] ?? otherWeapon)[locale]!;
    return withinLimit(shown, textLimit);
  };
  return { en: inLocale('en'), de: inLocale('de') };
}

export function attackNotes(sheet: CharacterSheet, active: ActiveEntry, host: HostApiV1): string {
  const range = weaponRange(sheet, active.entry);
  const names = namesOf((active.entry.data ?? {}) as WeaponData, usedMastery(active, sheet.entries), host.locale);
  return withinLimit([...(range ? [host.localize(range)] : []), ...names].join(', '), textLimit);
}
