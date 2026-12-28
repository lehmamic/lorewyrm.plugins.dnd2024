import type { Entry } from '@lorewyrm/plugin-api';

import { diceText } from '../../src/item-texts.ts';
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
  bonus?: number;
};

export const none = '—';

export const srdGoldValueByRarity: Readonly<Record<string, number>> = {
  common: 100,
  uncommon: 400,
  rare: 4_000,
  'very-rare': 40_000,
  legendary: 200_000,
};

const copperOf: Readonly<Record<string, number>> = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1_000 };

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
  if (!cost) return none;
  if (Number.isInteger(cost.amount)) return `${numberText(cost.amount, locale)} ${coins[locale][cost.currency]}`;
  let rest = Math.round(cost.amount * copperOf[cost.currency]!);
  return ['gp', 'sp', 'cp']
    .flatMap((currency) => {
      const amount = Math.floor(rest / copperOf[currency]!);
      rest -= amount * copperOf[currency]!;
      return amount ? [`${numberText(amount, locale)} ${coins[locale][currency]}`] : [];
    })
    .join(', ');
}

export function goldValue(cost: Price, added = 0): number {
  return (cost.amount * copperOf[cost.currency]! + added * copperOf.gp!) / copperOf.gp!;
}

export const itemData = (entry: Entry) => (entry.data ?? {}) as ItemData;

export function damageOf(entry: Entry): { dice: string; type: string; bonus: number } {
  const damage = entry.rolls?.flatMap((roll) => (roll.type === 'attack' ? (roll.damage ?? []) : []))[0];
  if (!damage?.dice || !damage.damageType) throw new Error(`${entry.id} has no damage.`);
  return { dice: damage.dice === '1d1' ? '1' : damage.dice, type: damage.damageType, bonus: damage.bonus ?? 0 };
}

function withBonus(dice: string, bonus: number, locale: ItemLocale): string {
  if (!bonus) return diceText(dice, locale);
  return dice.includes('d') ? `${diceText(dice, locale)} + ${bonus}` : `${Number(dice) + bonus}`;
}

export function damageText(weapon: Entry, locale: ItemLocale): string {
  const { dice, type, bonus } = damageOf(weapon);
  const { damage } = optionTexts(locale);
  const extra = weapon.rolls!.flatMap((roll) => (roll.type === 'attack' ? roll.damage!.slice(1) : []));
  return [
    `${withBonus(dice, bonus, locale)} ${damage[type]}`,
    ...extra.map((part) => `${diceText(part.dice, locale)} ${damage[part.damageType!]}`),
  ].join(' + ');
}

export function propertiesText(weapon: Entry, locale: ItemLocale, byId: ReadonlyMap<string, Entry>): string {
  const { properties = [], versatileDice, range, ammunition, bonus = 0 } = itemData(weapon);
  const distance = range && optionTexts(locale).feet(`${range.normal}/${range.long}`);
  const details: Record<string, string | undefined> = {
    ammunition: ammunition ? `${distance}, ${byId.get(ammunition)!.name[locale]}` : distance,
    thrown: distance,
    versatile: versatileDice && withBonus(versatileDice, bonus, locale),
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
