import type { Entry, FindEntry, Inventory } from '@lorewyrm/plugin-api';

import { actionsOf } from './action-rules';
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
  'baseWeapon',
  'baseArmor',
  'baseAmmunition',
];

// Why: without them, the actions of the table would count for an item that does not work.
const withoutActions = { actions: [], uses: [], recovers: [] };

function hasMagic(entry: Entry): boolean {
  const { grants = [], rolls = [], data = {} } = entry;
  const hasMagicalFocus = data.spellcastingFocus !== undefined && !isFocusUnattuned(entry);
  const { actions, uses, recovers } = actionsOf(entry);
  return (
    [grants, rolls, actions, uses, recovers].some((found) => found.length > 0) ||
    hasMagicalFocus ||
    magicData.some((key) => data[key] !== undefined)
  );
}

function nonmagicalFocus(entry: Entry): Record<string, unknown> {
  const spellcastingFocus = entry.data?.spellcastingFocus;
  return spellcastingFocus && isFocusUnattuned(entry) ? { spellcastingFocus } : {};
}

function withoutMagic(entry: Entry, find: FindEntry): Entry {
  const base = baseItemOf(entry, find);
  if (!base) {
    return { ...entry, grants: [], rolls: [], data: { ...withoutActions, ...nonmagicalFocus(entry) } };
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
      ...withoutActions,
      ...Object.fromEntries(ofBase),
      ...(baseWeapon === undefined ? {} : { baseWeapon }),
      ...(baseArmor === undefined ? {} : { baseArmor }),
      baseCategory: itemCategory(base),
      ...nonmagicalFocus(entry),
    },
  };
}

type Row = { row: string; item: Extract<Inventory[string], { entry: string }> };
type FirstCopies = ReadonlyMap<string, ReadonlyMap<string, number>>;

// Why: the app moves copies between rows when the player equips one, so only the place in the whole inventory stays.
function firstCopies(items: readonly Row[], find: FindEntry): FirstCopies {
  const counted = new Map<string, number>();
  const firsts = new Map<string, ReadonlyMap<string, number>>();
  for (const { row, item } of items) {
    const entry = find(item.entry);
    const uses = entry && isItem(entry) ? actionsOf(entry).uses : [];
    if (uses.length > 0) {
      const ofRow = new Map(uses.map(({ resource }) => [resource, (counted.get(resource) ?? 0) + 1]));
      firsts.set(row, ofRow);
      for (const [resource, first] of ofRow) {
        counted.set(resource, first - 1 + item.quantity);
      }
    }
  }
  return firsts;
}

function copiesOf(rows: readonly string[], firsts: FirstCopies): ActiveEntry['copies'] {
  const copies = new Map<string, number[]>();
  for (const row of rows) {
    for (const [resource, copy] of firsts.get(row) ?? []) {
      copies.set(resource, [...(copies.get(resource) ?? []), copy]);
    }
  }
  return copies.size > 0 ? copies : undefined;
}

export type Carried = { entries: ActiveEntry[]; inventory: Inventory; attuned: Entry[] };

export function carryInventory(active: ActiveCharacter): Carried {
  const inventory = withAttunement(placedInventory(active), active);
  const attunements = attunementsOf(inventory, active);
  const items = Object.entries(inventory).flatMap(([row, item]) => ('entry' in item ? [{ row, item }] : []));

  const firsts = firstCopies(items, active.find);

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
    const used = rows.filter(({ item }) => item.equipped || !equipped);
    const working = used.filter(({ row }) => attunements.get(row) === 'works').map(({ row }) => row);
    const [dormant] =
      working.length > 0
        ? []
        : used.map(({ row }) => attunements.get(row)!).filter((attunement) => attunement !== 'works');
    if (dormant && hasMagic(entry)) {
      return { ...found, equipped, grants: [], entry: withoutMagic(entry, active.find), dormant };
    }
    const copies = copiesOf(working, firsts);
    return { ...found, equipped, ...(copies ? { copies } : {}) };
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
