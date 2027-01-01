import type { ActiveCharacter } from './character';
import table from './magic-item-ids.json';

// Why: each entry costs the engine of the server about 25 KB. A pack with more items than this is read in even steps,
// which still finds an entry with several variants.
const readsAtMost = 400;
const srdPrefix = 'dnd-2024:magic-item:';
const basesOfActive = new WeakMap<ActiveCharacter, string[]>();

/** The collective entries that the offered variants of content packs name as their base. */
export function variantBases(active: ActiveCharacter, keyPrefix: string): string[] {
  const known = basesOfActive.get(active);
  if (known) {
    return known;
  }
  const offered = Object.entries(active.offered ?? {}).flatMap(([key, ids]) => (key.startsWith(keyPrefix) ? ids : []));
  const ofSrd = offered.length > 0 ? new Set(table.slugs.split(' ')) : undefined;
  const ofPacks = [...new Set(offered)].filter(
    (id) => !(id.startsWith(srdPrefix) && ofSrd?.has(id.slice(srdPrefix.length))),
  );
  const step = Math.ceil(ofPacks.length / readsAtMost);
  const bases = new Set<string>();
  for (let index = 0; index < ofPacks.length; index += step) {
    const base = active.find(ofPacks[index]!)?.data?.base;
    if (typeof base === 'string') {
      bases.add(base.includes(':') ? base : `${srdPrefix}${base}`);
    }
  }
  const found = [...bases];
  basesOfActive.set(active, found);
  return found;
}
