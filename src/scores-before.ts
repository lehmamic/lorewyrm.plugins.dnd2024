import type { Choice, Entry, EntryOrigin } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById } from './character';
import { levelOf, ownerOf } from './origins';
import { isGrant, pickOfChoice, splitPickKey } from './repeated-entries';
import { type ScoreChange, scoreChanges } from './stats';

function holdsChoice(choice: Choice, id: string): boolean {
  return (
    choice.id === id ||
    (choice.type === 'pick' &&
      !!choice.options?.some(({ grants = [] }) =>
        grants.some((grant) => grant.type === 'choice' && holdsChoice(grant.choice, id)),
      ))
  );
}

function stepWith({ progression }: Entry, id: string) {
  const step = progression?.steps.find(
    ({ choices = [], grants = [] }) =>
      choices.some((choice) => holdsChoice(choice, id)) ||
      grants.some((grant) => grant.type === 'choice' && holdsChoice(grant.choice, id)),
  );
  return step && { track: progression!.track, at: step.at };
}

function levelOfChoice(active: ActiveCharacter, key: string): number {
  const ownerId = ownerOf({ from: key });
  const owner = entriesById(active.entries).get(ownerId)?.entry;
  const step = owner && stepWith(owner, splitPickKey(key).base.slice(ownerId.length + 1));
  return levelOf({ from: key, root: ownerId, ...(step ? { step } : {}) }, active);
}

/**
 * The changes of the ability scores that count for the prerequisites of a pick: without those of the pick itself, of
 * feats that the character takes at the same level, and of everything from a later level.
 */
export function scoreChangesBefore(active: ActiveCharacter, key: string): readonly ScoreChange[] {
  const byId = entriesById(active.entries);
  let level: number | undefined;
  const isBefore = (found: ActiveEntry, source: EntryOrigin, above: readonly ActiveEntry[] = []): boolean => {
    if (source.from === key) {
      return false;
    }
    const isPickedFeat = found.entry.type === 'feat' && !isGrant(source);
    if (isPickedFeat || (found.entry.type === 'feature' && above.length === 0)) {
      level ??= levelOfChoice(active, key);
      const arrival = levelOf(source, active);
      if (arrival > level || (arrival === level && isPickedFeat)) {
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
