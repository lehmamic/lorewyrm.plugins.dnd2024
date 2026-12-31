import type { Entry, FindEntry, Inventory } from '@lorewyrm/plugin-api';

import { attunedState, attunementsOf, withAttunement } from './attunement';
import type { ActiveCharacter, ActiveEntry } from './character';
import { isInUse, isItem, isPlain, placedInventory } from './inventory';
import { baseItemOf, isFocusUnattuned, itemCategory } from './item-kinds';

const inventorySource = 'inventory';
const weaponData = ['properties', 'mastery', 'range', 'versatileDice', 'ammunition'];
const armorData = ['baseArmorClass', 'armorClassBonus', 'strength', 'stealthDisadvantage'];
const magicData = [
  'valueRules',
  'armorRules',
  'actions',
  'uses',
  'recovers',
  'baseWeapon',
  'baseArmor',
  'baseAmmunition',
];

function hasMagic(entry: Entry): boolean {
  const { grants = [], rolls = [], data = {} } = entry;
  const hasMagicalFocus = data.spellcastingFocus !== undefined && !isFocusUnattuned(entry);
  return grants.length > 0 || rolls.length > 0 || hasMagicalFocus || magicData.some((key) => data[key] !== undefined);
}

function nonmagicalFocus(entry: Entry): Record<string, unknown> {
  const spellcastingFocus = entry.data?.spellcastingFocus;
  return spellcastingFocus && isFocusUnattuned(entry) ? { spellcastingFocus } : {};
}

function withoutMagic(entry: Entry, find: FindEntry): Entry {
  const base = baseItemOf(entry, find);
  if (!base) {
    return { ...entry, grants: [], rolls: [], data: nonmagicalFocus(entry) };
  }
  const { baseWeapon, baseArmor } = entry.data!;
  const ofBase = (baseWeapon === undefined ? armorData : weaponData).flatMap((key) => {
    const value = base.data?.[key];
    return value === undefined ? [] : [[key, value]];
  });
  return {
    ...entry,
    grants: [],
    rolls: base.rolls ?? [],
    data: {
      ...Object.fromEntries(ofBase),
      ...(baseWeapon === undefined ? {} : { baseWeapon }),
      ...(baseArmor === undefined ? {} : { baseArmor }),
      baseCategory: itemCategory(base),
      ...nonmagicalFocus(entry),
    },
  };
}

export type Carried = { entries: ActiveEntry[]; inventory: Inventory; attuned: Entry[] };

export function carryInventory(active: ActiveCharacter): Carried {
  const inventory = withAttunement(placedInventory(active), active);
  const attunements = attunementsOf(inventory, active);
  const items = Object.entries(inventory).flatMap(([row, item]) => ('entry' in item ? [{ row, item }] : []));

  const carried = (found: ActiveEntry): ActiveEntry => {
    const { entry } = found;
    if (!isItem(entry)) {
      return { ...found, equipped: false };
    }
    const rows = items.filter(({ item }) => item.entry === entry.id);
    const equipped = rows.some(({ item }) => item.equipped);
    if (!isInUse({ entry, equipped })) {
      return { ...found, equipped, grants: [] };
    }
    const used = rows.filter(({ item }) => item.equipped || !equipped).map(({ row }) => attunements.get(row)!);
    const [dormant] = used.includes('works') ? [] : used.filter((attunement) => attunement !== 'works');
    return dormant && hasMagic(entry)
      ? { ...found, equipped, grants: [], entry: withoutMagic(entry, active.find), dormant }
      : { ...found, equipped };
  };

  const isKept = ({ entry, sources }: ActiveEntry) =>
    !isItem(entry) || items.some(({ item }) => item.entry === entry.id) || sources.some(({ role }) => !isPlain(role));
  const kept = active.entries.filter(isKept);
  const known = new Set(kept.map(({ entry }) => entry.id));
  const added = [...new Set(items.map(({ item }) => item.entry))]
    .filter((id) => !known.has(id))
    .flatMap((id) => active.find(id) ?? [])
    .map((entry) => ({
      entry,
      sources: [{ from: inventorySource, root: entry.id }],
      grants: entry.grants ?? [],
      choices: [],
      equipped: false,
      level: active.level,
    }));
  const attunedIds = new Set(
    items.flatMap(({ row, item }) =>
      item.states?.[attunedState] === true && attunements.get(row) === 'works' ? [item.entry] : [],
    ),
  );
  const entries = [...kept, ...added].map(carried);
  const attuned = [...attunedIds].flatMap((id) => active.find(id) ?? []);
  return { entries, inventory, attuned };
}
