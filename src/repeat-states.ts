import { countRange, type Entry, type HostApiV1, type OptionLimit, type StepOptions } from '@lorewyrm/plugin-api';

import { addedIds, candidateIds, factsOfCandidate } from './candidates';
import { type ActiveCharacter, entriesById } from './character';
import { isRestrictable } from './choice-rules';
import { type OfferedChoice, possibleTimes, selectedIds } from './choices';
import { ownerOf } from './origins';
import { isRepeatable, keysBelowPick, timesOf } from './repeated-entries';
import { lockReasons } from './rule-texts';

function repeatableEntries(active: ActiveCharacter, { key, choice, wholeFilter }: OfferedChoice): Entry[] {
  if (choice.type !== 'pick' || !wholeFilter) {
    return [];
  }
  if (countRange(choice.count).max < 2 && choice.list === undefined) {
    return [];
  }
  const held = entriesById(active.entries);
  // Why: a key has one number only, so nothing can be taken again inside what is itself taken again.
  const owner = held.get(ownerOf({ from: key }))?.entry;
  if (owner && isRepeatable(owner)) {
    return [];
  }
  const seen = new Set<string>();
  const found: Entry[] = [];
  // Why: loops without callbacks, because the engine pays for each call and a filter can have hundreds of ids.
  for (const ids of [
    candidateIds(wholeFilter),
    addedIds(wholeFilter, active.offered?.[key]),
    selectedIds(active.character.choices[key]),
  ]) {
    for (const id of ids) {
      if (!seen.has(id)) {
        seen.add(id);
        // Why: the engine pays for each entry that is read, and the table has the facts of the SRD.
        const known = held.has(id) ? undefined : factsOfCandidate(id);
        const entry = known && !known.isRepeatable ? null : active.find(id);
        if (entry && isRepeatable(entry)) {
          found.push(entry);
        }
      }
    }
  }
  return found;
}

/** Marks what a choice can take more than once, as often as the choices of the entry leave something to pick. */
export function withRepeats(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
  { isJoined }: { isJoined: boolean },
): StepOptions {
  const listOf = ({ choice }: OfferedChoice) => (choice.type === 'pick' ? choice.list : undefined);
  const states: NonNullable<StepOptions['states']> = {};
  for (const offer of offers.filter(({ wholeFilter }) => isRestrictable(wholeFilter?.types ?? []))) {
    const { key, choice } = offer;
    const entries = repeatableEntries(active, offer);
    if (choice.type !== 'pick' || entries.length === 0) {
      continue;
    }
    // Why: the app shows the choices of a list as one field and counts a limit over all of it. An earlier choice that a
    // level-up offers again stands alone.
    const isInField = (other: OfferedChoice) =>
      other === offer ||
      (isJoined && !offer.earlier && !other.earlier && choice.list !== undefined && listOf(other) === choice.list);
    const field = offers.filter(isInField);
    const inField = field.flatMap((other) => selectedIds(active.character.choices[other.key]));
    const size = field.reduce((sum, other) => sum + (other.choice.type === 'pick' ? countRange(other.choice.count).max : 0), 0);
    const before = options.states?.[key];
    const marked = { ...before?.options };
    const limits: OptionLimit[] = [];
    for (const entry of entries) {
      const { id } = entry;
      const own = keysBelowPick(entry, key, entriesById(active.entries));
      marked[id] = { ...marked[id], repeatable: true, ...(own.length > 0 ? { choices: own } : {}) };
      const held = entriesById(active.entries).get(id);
      const elsewhere = (held ? timesOf(held) : 0) - inField.filter((picked) => picked === id).length;
      const max = possibleTimes(active, key, choice, entry) - elsewhere;
      if (max > 0 && max < size) {
        limits.push({ options: [id], max, reason: host.localize(lockReasons.allUsed) });
      }
    }
    states[key] = {
      ...before,
      options: marked,
      ...(limits.length > 0 ? { limits: (before?.limits ?? []).concat(limits) } : {}),
    };
  }
  return Object.keys(states).length > 0 ? { ...options, states: { ...options.states, ...states } } : options;
}
