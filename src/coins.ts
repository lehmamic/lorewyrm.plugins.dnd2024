import type { CraftingPrice } from '@lorewyrm/plugin-api';

export const coins = [
  { key: 'cp', characterValue: 'copper', label: { en: 'CP', de: 'KM' }, value: 1 },
  { key: 'sp', characterValue: 'silver', label: { en: 'SP', de: 'SM' }, value: 10 },
  { key: 'ep', characterValue: 'electrum', label: { en: 'EP', de: 'EM' }, value: 50 },
  { key: 'gp', characterValue: 'gold', label: { en: 'GP', de: 'GM' }, value: 100 },
  { key: 'pp', characterValue: 'platinum', label: { en: 'PP', de: 'PM' }, value: 1000 },
] as const;

export type Coin = (typeof coins)[number]['key'];
export type Price = { amount: number; currency: Coin };

const coinOf = (currency: Coin) => coins.find(({ key }) => key === currency)!;

export function characterValue(currency: Coin) {
  return coinOf(currency).characterValue;
}

export function priceTerms({ amount, currency }: Price): CraftingPrice {
  return { amount, currency: characterValue(currency) };
}

export function isPrice(price: Partial<Price> | undefined): price is Price {
  return typeof price?.amount === 'number' && coins.some(({ key }) => key === price.currency);
}

export function copperOf({ amount, currency }: Price): number {
  return Math.round(amount * coinOf(currency).value);
}

export function priceOfCopper(copper: number): Price {
  const currency = copper % 100 === 0 ? 'gp' : copper % 10 === 0 ? 'sp' : 'cp';
  return { amount: copper / coinOf(currency).value, currency };
}

export function priceText({ amount, currency }: Price, language: 'en' | 'de'): string {
  const grouped = String(amount).replace(/\B(?=(\d{3})+$)/g, language === 'de' ? '.' : ',');
  return `${grouped} ${coinOf(currency).label[language]}`;
}
