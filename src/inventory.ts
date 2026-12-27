import {
  type CharacterDraft,
  type Entry,
  type FindEntry,
  type Inventory,
  type InventoryItem,
  ownedSource,
  sum,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, ownedEntries } from './character';

type CompendiumItem = Extract<InventoryItem, { entry: string }>;
type StartingRow = { entry: string; quantity: number; equipped: boolean };

const itemTypes = ['armor', 'weapon', 'item', 'tool', 'magic-item'];
const equippableTypes = ['armor', 'weapon', 'magic-item'];
const equippedRole = 'equipped';
const inventorySource = 'inventory';

export function isItem({ type }: Pick<Entry, 'type'>): boolean {
  return itemTypes.includes(type);
}

export function isInUse({ entry, equipped }: Pick<ActiveEntry, 'entry' | 'equipped'>): boolean {
  return equipped || !equippableTypes.includes(entry.type);
}

function isPlain(role: string | undefined): boolean {
  return role === undefined || role === equippedRole;
}

function isPossession({ entry, sources }: ActiveEntry): boolean {
  return isItem(entry) && sources.some(({ role }) => isPlain(role));
}

function slotOf(entry: Entry): string | undefined {
  if (entry.type !== 'armor') {
    return undefined;
  }
  return (entry.data as { category?: string } | undefined)?.category === 'shield' ? 'shield' : 'armor';
}

function itemId(entryId: string): string {
  return entryId.split(':').slice(1).join('-');
}

function quantityOf({ entry, sources }: ActiveEntry, { entries }: ActiveCharacter, draft: CharacterDraft): number {
  const origins = [...new Set(sources.filter(({ role }) => isPlain(role)).map(({ from }) => from))];
  return sum(
    origins.map((from) => {
      if (from === ownedSource) {
        return sum(ownedEntries(draft.entries).map(({ id, quantity }) => (id === entry.id ? (quantity ?? 1) : 0)));
      }
      const grants = entries.find((candidate) => candidate.entry.id === from)?.grants ?? [];
      const granted = grants.map((grant) =>
        grant.type === 'entry' && grant.entry === entry.id && grant.as === undefined ? (grant.quantity ?? 1) : 0,
      );
      return sum(granted) || 1;
    }),
  );
}

function startingItems(active: ActiveCharacter): ActiveEntry[] {
  const isCarried = ({ sources, equipped }: ActiveEntry) =>
    equipped || sources.some(({ from, role }) => from !== ownedSource && role === undefined);
  const items = active.entries.filter(isPossession).map((item) => ({ ...item, equipped: isCarried(item) }));
  const chosen = active.entries.filter(({ entry, equipped }) => equipped && slotOf(entry));
  return items.map((item) => {
    const isReplaced = chosen.some(({ entry }) => slotOf(entry) === slotOf(item.entry) && entry.id !== item.entry.id);
    return isReplaced && !chosen.some(({ entry }) => entry.id === item.entry.id) ? { ...item, equipped: false } : item;
  });
}

function startingInventory(active: ActiveCharacter): Inventory {
  const rows = startingItems(active).map((item) => ({
    entry: item.entry.id,
    quantity: quantityOf(item, active, active.character),
    equipped: item.equipped,
  }));
  return Object.fromEntries(unpacked(rows, active.find).map((row) => [itemId(row.entry), row]));
}

function unpacked(rows: StartingRow[], find: FindEntry): StartingRow[] {
  const all = rows.flatMap((row) => {
    const contents = find(row.entry)?.contents;
    const parts = contents?.map(({ entry }) => find(entry)) ?? [];
    if (!contents?.length || !parts.every(Boolean)) {
      return [{ ...row, isPart: false }];
    }
    return contents.map(({ entry, quantity }) => ({
      entry,
      quantity: quantity * row.quantity,
      equipped: false,
      isPart: true,
    }));
  });
  const own = new Set(all.filter(({ isPart }) => !isPart).map(({ entry }) => entry));
  const places = all.filter(({ entry, isPart }) => !isPart || !own.has(entry));
  return [...new Set(places.map(({ entry }) => entry))].map((entry) => {
    const same = all.filter((row) => row.entry === entry);
    return { entry, quantity: sum(same.map((row) => row.quantity)), equipped: same.some((row) => row.equipped) };
  });
}

function withSlots(inventory: Inventory, { find }: ActiveCharacter): Inventory {
  const filled = new Set<string>();
  const resolve = (item: CompendiumItem): CompendiumItem => {
    const { equipped, slot: _, ...rest } = item;
    const entry = find(item.entry);
    if (!entry || !equippableTypes.includes(entry.type)) {
      return rest;
    }
    const slot = slotOf(entry);
    const isEquipped = equipped === true && !(slot && filled.has(slot));
    if (slot && isEquipped) {
      filled.add(slot);
    }
    return { ...rest, equipped: isEquipped, ...(slot ? { slot } : {}) };
  };
  return Object.fromEntries(
    Object.entries(inventory).map(([id, item]) => [id, 'entry' in item ? resolve(item) : item]),
  );
}

function carriedEntries(active: ActiveCharacter, inventory: Inventory): ActiveEntry[] {
  const items = Object.values(inventory).filter((item) => 'entry' in item);
  const isEquipped = (id: string) => items.some((item) => item.entry === id && item.equipped);
  const isKept = ({ entry, sources }: ActiveEntry) =>
    !isItem(entry) || items.some((item) => item.entry === entry.id) || sources.some(({ role }) => !isPlain(role));
  const kept = active.entries.filter(isKept).map((found) => {
    const equipped = isEquipped(found.entry.id);
    return { ...found, equipped, grants: isInUse({ entry: found.entry, equipped }) ? found.grants : [] };
  });
  const added = [...new Set(items.map((item) => item.entry))]
    .filter((id) => !kept.some(({ entry }) => entry.id === id))
    .flatMap((id) => active.find(id) ?? [])
    .map((entry) => ({
      entry,
      sources: [{ from: inventorySource, root: entry.id }],
      grants: isEquipped(entry.id) ? (entry.grants ?? []) : [],
      choices: [],
      equipped: isEquipped(entry.id),
    }));
  return [...kept, ...added];
}

export function carryInventory(active: ActiveCharacter): { entries: ActiveEntry[]; inventory: Inventory } {
  const inventory = withSlots(active.character.play?.inventory ?? startingInventory(active), active);
  return { entries: carriedEntries(active, inventory), inventory };
}
