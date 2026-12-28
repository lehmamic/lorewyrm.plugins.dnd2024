import type { Entry } from '@lorewyrm/plugin-api';

import {
  categoryText,
  damageText,
  itemData,
  type ItemLocale,
  masteryText,
  propertiesText,
  weightText,
} from './item-values.ts';

const collective: Record<string, (base: Entry) => boolean> = {
  'Any Ammunition': ({ type, tags }) => type === 'item' && !!tags?.includes('ammunition'),
  'Any Simple or Martial': ({ type }) => type === 'weapon',
  'Any Melee Weapon': ({ type, tags }) => type === 'weapon' && tags!.includes('melee'),
  'Any Light, Medium, or Heavy': ({ type, tags }) => type === 'armor' && !tags!.includes('shield'),
  'Any Medium or Heavy, Except Hide Armor': ({ type, tags, name }) =>
    type === 'armor' && (tags!.includes('medium') || tags!.includes('heavy')) && name.en !== 'Hide Armor',
};

const weaponGroups = [
  ['simple', 'melee'],
  ['simple', 'ranged'],
  ['martial', 'melee'],
  ['martial', 'ranged'],
];

const tableTexts = {
  en: { title: 'Matching Weapons', columns: ['Weapon', 'Damage', 'Properties', 'Mastery', 'Weight'] },
  de: { title: 'Passende Waffen', columns: ['Waffe', 'Schaden', 'Eigenschaften', 'Beherrschung', 'Gewicht'] },
};

const pluralCategory = {
  en: (category: string) => category.replace(/weapon$/, 'Weapons'),
  de: (category: string) => `${category}n`,
};

export function isCollective({ type, data }: Entry): boolean {
  return type === 'magic-item' && Array.isArray(data?.rarity) && data.subtype !== undefined;
}

export function baseItemsOf(item: Entry, entries: readonly Entry[]): Entry[] {
  const { category, subtype } = (item.data ?? {}) as { category?: string; subtype?: string };
  if (!subtype) return [];
  const isMatch = collective[subtype];
  if (isMatch) return entries.filter(isMatch);
  return subtype.split(/,? or |, /).map((name) => {
    const base = entries.find((entry) => entry.type === category && entry.name.en === name);
    if (!base) throw new Error(`${item.id}: no ${category} is named "${name}", which its subtype names.`);
    return base;
  });
}

export function weaponTable(
  weapons: readonly Entry[],
  locale: ItemLocale,
  byId: ReadonlyMap<string, Entry>,
): string {
  const { title, columns } = tableTexts[locale];
  const row = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  const groups = weaponGroups
    .map((group) => weapons.filter(({ tags }) => group.every((tag) => tags!.includes(tag))))
    .filter((group) => group.length > 0);
  const rows = groups.flatMap((group) => [
    ...(groups.length > 1
      ? [row([`*${pluralCategory[locale](categoryText(group[0]!, locale))}*`, ...columns.slice(1).map(() => '')])]
      : []),
    ...group
      .sort((left, right) => left.name[locale]!.localeCompare(right.name[locale]!, locale))
      .map((weapon) =>
        row([
          `[${weapon.name[locale]}](entry:${weapon.id})`,
          damageText(weapon, locale),
          propertiesText(weapon, locale, byId),
          masteryText(weapon, locale),
          weightText(itemData(weapon).weight, locale),
        ]),
      ),
  ]);
  return [`**${title}**`, '', row(columns), row(columns.map(() => '---')), ...rows].join('\n');
}
