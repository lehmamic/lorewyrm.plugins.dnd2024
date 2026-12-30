import { type ActiveCharacter, entriesById, levelReached } from './character';
import { applicableChoices, type Kept } from './choices';
import { ownerOf } from './origins';
import { isGrant, isRepeatable, pickOfChoice } from './repeated-entries';

function isOptionFromBefore(active: ActiveCharacter, kept: Kept, owner: string, granted: string): boolean {
  const giving = (entriesById(active.entries).get(owner)?.choices ?? []).flatMap(({ key, choice }) =>
    (choice.type === 'pick' ? (choice.options ?? []) : [])
      .filter(({ grants = [] }) => grants.some((grant) => grant.type === 'entry' && grant.entry === granted))
      .map(({ id }) => ({ key, id })),
  );
  return (
    giving.length === 0 || giving.some(({ key, id }) => active.linkedKeys.has(key) || kept[key]?.options?.includes(id))
  );
}

function hadBefore(active: ActiveCharacter, kept: Kept, id: string, below: readonly string[] = []): boolean {
  // Why: owned and the origins of a workflow name no entry, and a level-up brings neither.
  if (!id.includes(':')) {
    return true;
  }
  const found = below.includes(id) ? undefined : entriesById(active.entries).get(id);
  if (!found) {
    return false;
  }
  const hadOwner = (owner: string) => hadBefore(active, kept, owner, [...below, id]);
  for (const source of found.sources) {
    const { from, step } = source;
    const owner = entriesById(active.entries).get(from);
    const isNewAtLevel =
      step?.track === 'level' && (owner ? levelReached(active, owner, step.at) : step.at) >= active.level;
    if (isGrant(source) && !isNewAtLevel && isOptionFromBefore(active, kept, from, id) && hadOwner(from)) {
      return true;
    }
  }
  for (const key in kept) {
    if (kept[key]!.entries?.includes(id) && hadOwner(ownerOf({ from: key }))) {
      return true;
    }
  }
  return false;
}

const cleaned = new WeakMap<Kept, WeakMap<ActiveCharacter, Kept>>();

// Why: a selection outlives the entry that asked for it, so one of an entry that the level brings back was not kept.
// The level before is not calculated for this, which the engine pays for.
export function withoutLeftovers(active: ActiveCharacter, kept: Kept): Kept {
  const known = cleaned.get(kept) ?? new WeakMap<ActiveCharacter, Kept>();
  cleaned.set(kept, known);
  let result = known.get(active);
  if (!result) {
    const owners = new Map<string, boolean>();
    const leftovers = new Set<string>();
    for (const { found, key, choice } of applicableChoices(active)) {
      const { entry } = found;
      const { id } = entry;
      if (kept[key]) {
        const pick =
          choice.type !== 'pick' && isRepeatable(entry) ? pickOfChoice(found, key, active.repeated) : undefined;
        const isOwn = pick !== undefined && !isGrant(pick);
        const had = isOwn
          ? !!kept[pick.from]?.entries?.includes(id) && hadBefore(active, kept, ownerOf(pick))
          : (owners.get(id) ?? hadBefore(active, kept, id));
        if (!isOwn) {
          owners.set(id, had);
        }
        if (!had) {
          leftovers.add(key);
        }
      }
    }
    result =
      leftovers.size > 0 ? Object.fromEntries(Object.entries(kept).filter(([key]) => !leftovers.has(key))) : kept;
    known.set(active, result);
  }
  return result;
}
