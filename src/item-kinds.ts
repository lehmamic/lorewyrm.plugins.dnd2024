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

function isOnBase(entry: Entry): boolean {
  return entry.type === 'magic-item' || (entry.type === 'item' && dataOf(entry).baseWeapon !== undefined);
}

export function isWeapon(entry: Entry): boolean {
  return entry.type === 'weapon' || (isOnBase(entry) && dataOf(entry).baseWeapon !== undefined);
}

export function isArmor(entry: Entry): boolean {
  return entry.type === 'armor' || (entry.type === 'magic-item' && dataOf(entry).baseArmor !== undefined);
}

export function isEquippable(entry: Entry): boolean {
  return entry.type === 'armor' || entry.type === 'magic-item' || isWeapon(entry);
}

const focusCategories = ['rod', 'staff', 'wand'];

// Why: the SRD makes every rod, staff, and wand an Arcane Focus. Read here as a benefit without attunement.
export function isFocusUnattuned({ data }: Entry): boolean {
  return data?.attunement !== true || focusCategories.includes(String(data.category));
}

export function itemCategory(entry: Entry): string | undefined {
  return isOnBase(entry) ? dataOf(entry).baseCategory : dataOf(entry).category;
}

export function baseWeaponId(entry: Entry): string | undefined {
  return isOnBase(entry) ? dataOf(entry).baseWeapon : undefined;
}

export function baseItemOf(entry: Entry, find: FindEntry): Entry | undefined {
  if (!isOnBase(entry)) {
    return undefined;
  }
  const data = dataOf(entry);
  const id = data.baseWeapon ?? data.baseArmor;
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
