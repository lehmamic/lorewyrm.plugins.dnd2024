import type { Entry } from '@lorewyrm/plugin-api';

type Flags = Readonly<Record<string, true>>;
type DisplayData = { properties?: Flags; mastery?: Flags; versatileDice?: Flags; rarities?: Flags; abilities?: Flags };
type Source = { properties?: string[]; mastery?: string; versatileDice?: string; rarity?: string | string[] };

const flagsOf = (keys: readonly string[]): Flags => Object.fromEntries(keys.map((key) => [key, true]));

function rarityKeys(rarity: Source['rarity']): string[] {
  if (Array.isArray(rarity)) return rarity.length > 1 ? rarity : [];
  return rarity === 'rarity-varies' ? [rarity] : [];
}

export function withDisplayData(entry: Entry, itemTypes: readonly string[]): Entry {
  const { properties = [], mastery, versatileDice, rarity } = (entry.data ?? {}) as Source;
  const rarities = rarityKeys(rarity);
  const abilities =
    entry.type === 'background'
      ? (entry.choices ?? []).flatMap((choice) => (choice.type === 'assign' ? choice.targets : []))
      : [];
  const display: DisplayData = {
    ...(properties.length ? { properties: flagsOf(properties) } : {}),
    ...(mastery ? { mastery: flagsOf([mastery]) } : {}),
    ...(versatileDice ? { versatileDice: flagsOf([versatileDice]) } : {}),
    ...(rarities.length ? { rarities: flagsOf(rarities) } : {}),
    ...(abilities.length ? { abilities: flagsOf(abilities) } : {}),
  };
  if (Object.keys(display).length) return { ...entry, data: { ...entry.data, display } };
  return entry.data || !itemTypes.includes(entry.type) ? entry : { ...entry, data: {} };
}
