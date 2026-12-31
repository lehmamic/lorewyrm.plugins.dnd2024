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

// Why: the SRD makes every staff a nonmagical Quarterstaff and an Arcane Focus. Read here as a benefit without attunement.
export function isFocusUnattuned({ data }: Entry): boolean {
  return data?.attunement !== true || data.category === 'staff';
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
