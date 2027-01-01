import { type Choice, countRange, type EntryFilter } from '@lorewyrm/plugin-api';

import { addedIds, candidateIds, hasCandidates } from './candidates';
import type { ActiveCharacter } from './character';
import { isRestrictable } from './choice-rules';
import type { PickChoice } from './choice-steps';
import {
  applicableChoices,
  canTakeAgain,
  countPicked,
  isShort,
  located,
  type OfferedChoice,
  offersOfLists,
  selectedIds,
} from './choices';
import { fitsFilter } from './entry-filter';
import { ownerOf } from './origins';
import { prerequisiteNoteOf } from './prerequisites';
import { assignedScores } from './stats';

type AssignChoice = Extract<Choice, { type: 'assign' }>;

const descending = (left: number, right: number) => right - left;

function asNothingLeft<C extends Choice>(offer: OfferedChoice, choice: C): OfferedChoice {
  return { ...offer, choice: { ...choice, optional: true }, isBlocked: true, isBlockedOnlyInStep: false };
}

/** Asks for no more points than the scores can take below their maximum. */
function withinMaximum(active: ActiveCharacter, offer: OfferedChoice, choice: AssignChoice): OfferedChoice {
  const { key, maxScore } = offer;
  if (maxScore === undefined || choice.mode === 'set') {
    return offer;
  }
  const own = active.character.choices[key]?.assign ?? {};
  const scores = assignedScores(active, maxScore);
  const rooms = choice.targets
    .map((target) => Math.max(0, maxScore - ((scores[target] ?? 10) - (own[target] ?? 0))))
    .sort(descending);
  const patterns = choice.patterns.map((pattern) => [...pattern].sort(descending));
  if (patterns.some((pattern) => pattern.every((amount, index) => amount <= (rooms[index] ?? 0)))) {
    return offer;
  }
  const possible = patterns.map((pattern) =>
    pattern.map((amount, index) => Math.min(amount, rooms[index] ?? 0)).filter((amount) => amount > 0),
  );
  const totalOf = (pattern: readonly number[]) => pattern.reduce((total, amount) => total + amount, 0);
  const most = Math.max(...possible.map(totalOf));
  if (most === 0) {
    return asNothingLeft(offer, choice);
  }
  const left = new Map(possible.filter((pattern) => totalOf(pattern) === most).map((pattern) => [pattern.join(), pattern]));
  return { ...offer, choice: { ...choice, patterns: [...left.values()] } };
}

/**
 * What can be picked, with the own picks. Undefined when it is not known, such as before the app has sent its list, or
 * when an option can be taken again.
 */
function freeIds(active: ActiveCharacter, { key, locks = [] }: OfferedChoice, choice: PickChoice): string[] | undefined {
  const isLocked = (id: string) =>
    locks.some(({ rule, ids }) => rule !== 'prerequisites' && rule !== 'pickLack' && ids.includes(id));
  const { from } = choice;
  if (!from) {
    return (choice.options ?? []).map(({ id }) => id).filter((id) => !isLocked(id));
  }
  const known = idsOf(active, key, from);
  const free = known?.filter((id) => !from.exceptIds?.includes(id) && !isLocked(id));
  const canRepeat = (id: string) => {
    const entry = active.find(id);
    return !!entry && canTakeAgain(active, key, entry);
  };
  return isRestrictable(from.types ?? []) && free?.some(canRepeat) ? undefined : free;
}

// Why: the table of the plugin knows the SRD, and only the list of the app names what a content pack adds.
function idsOf(active: ActiveCharacter, key: string, from: EntryFilter): string[] | undefined {
  const fits = (id: string) => {
    const entry = active.find(id);
    return !!entry && fitsFilter(entry, from);
  };
  if (from.ids) {
    return from.ids.filter(fits);
  }
  const offered = active.offered?.[key];
  if (active.offered && !offered) {
    return undefined;
  }
  const isInTable = from.types?.every(hasCandidates) === true;
  const known = isInTable ? candidateIds(from).concat(addedIds(from, offered)) : offered;
  return known?.concat(selectedIds(active.character.choices[key]).filter((id) => !known.includes(id) && fits(id)));
}

// Why: an open choice can still give what this one picks from, such as the skills of a class for its Expertise.
function mayGetMore(active: ActiveCharacter, { fromRoles = [], key }: OfferedChoice, { from }: PickChoice): boolean {
  const offerFor = offersOfLists(active, () => undefined);
  const sharesType = ({ from: other }: PickChoice) =>
    !other?.types || !from?.types || other.types.some((type) => from.types!.includes(type));
  return (
    fromRoles.length > 0 &&
    applicableChoices(active).some((open) => {
      const picks = active.character.choices[open.key];
      const { choice } = open;
      if (
        open.key === key ||
        !isShort(choice, picks) ||
        !choice.grantAs ||
        !fromRoles.includes(choice.grantAs) ||
        !sharesType(choice)
      ) {
        return false;
      }
      const offer = offerFor(located(active, open.found, open));
      const free = offer.choice.type === 'pick' ? freeIds(active, offer, offer.choice) : undefined;
      return !free || free.length > countPicked(picks);
    })
  );
}

// Why: an entry such as an invocation that improves a cantrip needs something to pick, so the player takes another one.
function isRefusedWith(active: ActiveCharacter, key: string, free: readonly string[]): boolean {
  return free.length === 0 && prerequisiteNoteOf(active.find(ownerOf({ from: key }))) !== undefined;
}

function minimumOf(offers: readonly OfferedChoice[], key: string): number {
  const choice = offers.find((offer) => offer.key === key)?.choice;
  return choice?.type === 'pick' ? countRange(choice.count).min : 0;
}

/** Makes every choice ask for no more than what is still free. `sharedBy` gives the keys that are one field with an offer. */
export function withinFree(
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  sharedBy: (index: number) => ReadonlySet<string> | undefined,
): OfferedChoice[] {
  const { choices } = active.character;
  const asked = new Map<string, number>();
  const pickWithin = (offer: OfferedChoice, choice: PickChoice, index: number): OfferedChoice => {
    const { key } = offer;
    const { min } = countRange(choice.count);
    const own = countPicked(choices[key]);
    const others = [...(sharedBy(index) ?? [])].filter((other) => other !== key);
    const picked = others.flatMap((other) => selectedIds(choices[other]));
    const open = others.reduce(
      (sum, other) => sum + Math.max(0, (asked.get(other) ?? minimumOf(offers, other)) - selectedIds(choices[other]).length),
      0,
    );
    const free = freeIds(active, offer, choice);
    if (!free || isRefusedWith(active, key, free)) {
      return offer;
    }
    const left = free.filter((id) => !picked.includes(id)).length - open;
    const count = Math.max(0, left, own);
    if (count >= min || mayGetMore(active, offer, choice)) {
      return offer;
    }
    asked.set(key, count);
    return count === 0 ? asNothingLeft(offer, choice) : { ...offer, choice: { ...choice, count } };
  };
  const within: OfferedChoice[] = [];
  // Why: a loop without a callback, because the engine pays for each call and most choices have all their picks.
  for (let index = 0; index < offers.length; index++) {
    const offer = offers[index]!;
    const { choice } = offer;
    within.push(
      isShort(choice, choices[offer.key])
        ? pickWithin(offer, choice, index)
        : choice.type === 'assign'
          ? withinMaximum(active, offer, choice)
          : offer,
    );
  }
  return within;
}
