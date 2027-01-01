import type { Choice, Entry, EntryOrigin, Grant } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById } from './character';
import { levelOf, ownerOf } from './origins';
import { isGrant, pickOfChoice, splitPickKey } from './repeated-entries';
import { type ScoreChange, scoreChanges } from './stats';

const stepsOfChoices = new WeakMap<Entry, ReadonlyMap<string, number>>();

// Why: one pass for all choices of an entry and no callbacks, because a class has dozens and the engine pays for each.
function stepsOf(entry: Entry): ReadonlyMap<string, number> {
  const known = stepsOfChoices.get(entry);
  if (known) {
    return known;
  }
  const steps = new Map<string, number>();
  const add = (choices: readonly Choice[] = [], at: number) => {
    for (let index = 0; index < choices.length; index++) {
      const choice = choices[index]!;
      if (!steps.has(choice.id)) {
        steps.set(choice.id, at);
      }
      const options = choice.type === 'pick' ? choice.options : undefined;
      for (let option = 0; options && option < options.length; option++) {
        addGranted(options[option]!.grants, at);
      }
    }
  };
  const addGranted = (grants: readonly Grant[] = [], at: number) => {
    for (let index = 0; index < grants.length; index++) {
      const grant = grants[index]!;
      if (grant.type === 'choice') {
        add([grant.choice], at);
      }
    }
  };
  for (const { at, choices, grants } of entry.progression?.steps ?? []) {
    add(choices, at);
    addGranted(grants, at);
  }
  stepsOfChoices.set(entry, steps);
  return steps;
}

export function levelOfChoice(active: ActiveCharacter, key: string): number {
  const ownerId = ownerOf({ from: key });
  const owner = entriesById(active.entries).get(ownerId)?.entry;
  const at = owner && stepsOf(owner).get(splitPickKey(key).base.slice(ownerId.length + 1));
  const step = at === undefined ? {} : { step: { track: owner!.progression!.track, at } };
  return levelOf({ from: key, root: ownerId, ...step }, active);
}

/**
 * The changes of the ability scores that count for the prerequisites of a pick: without those of the pick itself, of
 * feats that the character takes at the same level, and of everything from a later level.
 */
export function scoreChangesBefore(active: ActiveCharacter, key: string): readonly ScoreChange[] {
  let level: number | undefined;
  return changesUpTo(active, () => (level ??= levelOfChoice(active, key)), key);
}

/** The changes of the ability scores that the character has at a level. */
export function scoreChangesAt(active: ActiveCharacter, level: number): readonly ScoreChange[] {
  return changesUpTo(active, () => level);
}

function changesUpTo(active: ActiveCharacter, levelOfLast: () => number, key?: string): readonly ScoreChange[] {
  const byId = entriesById(active.entries);
  const isBefore = (found: ActiveEntry, source: EntryOrigin, above: readonly ActiveEntry[] = []): boolean => {
    if (source.from === key) {
      return false;
    }
    const isPickedFeat = found.entry.type === 'feat' && !isGrant(source);
    if (isPickedFeat || (found.entry.type === 'feature' && above.length === 0)) {
      const level = levelOfLast();
      const arrival = levelOf(source, active);
      if (arrival > level || (key !== undefined && arrival === level && isPickedFeat)) {
        return false;
      }
    }
    const owner = byId.get(ownerOf(source));
    return (
      !owner || above.includes(owner) || owner.sources.some((next) => isBefore(owner, next, [...above, owner]))
    );
  };
  const changes = scoreChanges(active);
  const before = changes.filter(({ found, choiceKey }) =>
    (choiceKey === undefined ? found.sources : [pickOfChoice(found, choiceKey, active.repeated)]).some((source) =>
      isBefore(found, source),
    ),
  );
  return before.length === changes.length ? changes : before;
}
