import type { Entry } from '@lorewyrm/plugin-api';

import { optionTexts, weaponMasteries, weaponProperties } from '../../src/option-texts.ts';

export const itemLocales = ['en', 'de'] as const;

export type ItemLocale = (typeof itemLocales)[number];

type Price = { amount: number; currency: string };

export type Bundle = { count: number; weight: number; cost: Price; for?: Record<ItemLocale, string> };

export type ItemData = {
  properties?: string[];
  mastery?: string;
  versatileDice?: string;
  range?: { normal: number; long: number };
  ammunition?: string;
  weight?: number;
  cost?: Price;
};

export const none = '—';

const numberFormats = { en: 'en-US', de: 'de-DE' };
const pound = { en: 'lb.', de: 'Pfund' };
const ounce = { en: 'oz.', de: 'Unze' };
const coins: Record<ItemLocale, Record<string, string>> = {
  en: { cp: 'CP', sp: 'SP', ep: 'EP', gp: 'GP', pp: 'PP' },
  de: { cp: 'KM', sp: 'SM', ep: 'EM', gp: 'GM', pp: 'PM' },
};

export const numberText = (value: number, locale: ItemLocale) => value.toLocaleString(numberFormats[locale]);

export function weightText(pounds: number | undefined, locale: ItemLocale): string {
  if (pounds === undefined) return none;
  const whole = Math.floor(pounds);
  switch (pounds - whole) {
    case 0:
      return `${numberText(whole, locale)} ${pound[locale]}`;
    case 0.5:
      return `${whole ? `${numberText(whole, locale)}½` : '1/2'} ${pound[locale]}`;
    case 0.25:
      if (!whole) return `1/4 ${pound[locale]}`;
  }
  if (pounds === 1 / 16) return `1 ${ounce[locale]}`;
  throw new Error(`The weight ${pounds} has no spelling in the SRD.`);
}

export function priceText(cost: Price | undefined, locale: ItemLocale): string {
  return cost ? `${numberText(cost.amount, locale)} ${coins[locale][cost.currency]}` : none;
}

export const itemData = (entry: Entry) => (entry.data ?? {}) as ItemData;

export function damageOf(entry: Entry): { dice: string; type: string } {
  const damage = entry.rolls?.flatMap((roll) => (roll.type === 'attack' ? (roll.damage ?? []) : []))[0];
  if (!damage?.dice || !damage.damageType) throw new Error(`${entry.id} has no damage.`);
  return { dice: damage.dice === '1d1' ? '1' : damage.dice, type: damage.damageType };
}

const diceText = (dice: string, locale: ItemLocale) => (locale === 'de' ? dice.replace('d', 'W') : dice);

export function damageText(weapon: Entry, locale: ItemLocale): string {
  const { dice, type } = damageOf(weapon);
  return `${diceText(dice, locale)} ${optionTexts(locale).damage[type]}`;
}

export function propertiesText(weapon: Entry, locale: ItemLocale, byId: ReadonlyMap<string, Entry>): string {
  const { properties = [], versatileDice, range, ammunition } = itemData(weapon);
  const distance = range && optionTexts(locale).feet(`${range.normal}/${range.long}`);
  const details: Record<string, string | undefined> = {
    ammunition: ammunition && `${distance}, ${byId.get(ammunition)!.name[locale]}`,
    thrown: distance,
    versatile: versatileDice && diceText(versatileDice, locale),
  };
  const texts = properties.map((property) => {
    const name = weaponProperties[property]![locale]!;
    const condition = weapon.description?.[locale]?.split(`**${name} (`)[1]?.split(')')[0];
    const detail = details[property] ?? condition;
    return detail ? `${name} (${detail})` : name;
  });
  return texts.sort((left, right) => left.localeCompare(right, locale)).join(', ') || none;
}

export function masteryText(weapon: Entry, locale: ItemLocale): string {
  return weaponMasteries[itemData(weapon).mastery ?? '']?.[locale] ?? none;
}

export function categoryText(entry: Entry, locale: ItemLocale): string {
  return entry.description![locale]!.split('.')[0]!;
}
