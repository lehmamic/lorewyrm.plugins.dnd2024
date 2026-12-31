import type { Entry } from '@lorewyrm/plugin-api';

import { isWeapon } from '../../src/item-kinds.ts';
import { damageOf } from './item-values.ts';

type Flags = Readonly<Record<string, true>>;
type DisplayData = {
  damage?: Flags;
  properties?: Flags;
  mastery?: Flags;
  versatileDice?: Flags;
  rarities?: Flags;
  abilities?: Flags;
  spellcastingFocus?: Flags;
};
type Source = {
  properties?: string[];
  mastery?: string;
  versatileDice?: string;
  rarity?: string | string[];
  spellcastingFocus?: string[];
};

const flagsOf = (keys: readonly string[]): Flags => Object.fromEntries(keys.map((key) => [key, true]));

function rarityKeys(rarity: Source['rarity']): string[] {
  if (Array.isArray(rarity)) return rarity.length > 1 ? rarity : [];
  return rarity === 'rarity-varies' ? [rarity] : [];
}

export function withDisplayData(entry: Entry, itemTypes: readonly string[]): Entry {
  const { properties = [], mastery, versatileDice, rarity, spellcastingFocus = [] } = (entry.data ?? {}) as Source;
  const rarities = rarityKeys(rarity);
  const { dice, type } = isWeapon(entry) ? damageOf(entry) : {};
  const abilities =
    entry.type === 'background'
      ? (entry.choices ?? []).flatMap((choice) => (choice.type === 'assign' ? choice.targets : []))
      : [];
  const display: DisplayData = {
    ...(dice ? { damage: flagsOf([`${dice}-${type}`]) } : {}),
    ...(properties.length ? { properties: flagsOf(properties) } : {}),
    ...(mastery ? { mastery: flagsOf([mastery]) } : {}),
    ...(versatileDice ? { versatileDice: flagsOf([versatileDice]) } : {}),
    ...(rarities.length ? { rarities: flagsOf(rarities) } : {}),
    ...(abilities.length ? { abilities: flagsOf(abilities) } : {}),
    ...(spellcastingFocus.length ? { spellcastingFocus: flagsOf(spellcastingFocus) } : {}),
  };
  if (Object.keys(display).length) return { ...entry, data: { ...entry.data, display } };
  return entry.data || !itemTypes.includes(entry.type) ? entry : { ...entry, data: {} };
}
