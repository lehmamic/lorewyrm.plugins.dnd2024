import type { Entry, FindEntry } from '@lorewyrm/plugin-api';

import { systemId } from './tables.ts';

type ItemData = {
  category?: string;
  baseCategory?: string;
  baseWeapon?: string;
  baseArmor?: string;
  baseAmmunition?: string;
  ammunition?: string;
  bonus?: number;
};

const dataOf = ({ data }: Entry) => (data ?? {}) as ItemData;

export function isWeapon(entry: Entry): boolean {
  return entry.type === 'weapon' || (entry.type === 'magic-item' && dataOf(entry).baseWeapon !== undefined);
}

export function isArmor(entry: Entry): boolean {
  return entry.type === 'armor' || (entry.type === 'magic-item' && dataOf(entry).baseArmor !== undefined);
}

export function itemCategory(entry: Entry): string | undefined {
  return entry.type === 'magic-item' ? dataOf(entry).baseCategory : dataOf(entry).category;
}

export function baseWeaponId(entry: Entry): string | undefined {
  return entry.type === 'magic-item' ? dataOf(entry).baseWeapon : undefined;
}

export function baseItemOf(entry: Entry, find: FindEntry): Entry | undefined {
  if (entry.type !== 'magic-item') {
    return undefined;
  }
  const { baseWeapon, baseArmor } = dataOf(entry);
  const id = baseWeapon ?? baseArmor;
  return id === undefined ? undefined : (find(id) ?? undefined);
}

export function ammunitionOf(weapon: Entry): string | undefined {
  const { ammunition } = dataOf(weapon);
  return ammunition === undefined || ammunition.includes(':') ? ammunition : `${systemId}:item:${ammunition}`;
}

export function ammunitionBonus(entry: Entry, ammunition: string): number {
  if (entry.type !== 'magic-item' || dataOf(entry).baseAmmunition !== ammunition) {
    return 0;
  }
  return dataOf(entry).bonus ?? 0;
}
