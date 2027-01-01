import {
  type Choice,
  type ChoiceIssue,
  countRange,
  type HostApiV1,
  type LocalizedText,
  type OpenChoice,
  type OptionLimit,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { addedIds, candidateIds } from './candidates';
import { type ActiveCharacter, type ActiveEntry, withChoices } from './character';
import { levelRuleOf } from './choice-changes';
import { choiceLabel } from './choice-labels';
import { isRestrictable, locksOptions, rulesOf } from './choice-rules';
import { isFreeLanguageChoice, type PickChoice } from './choice-steps';
import {
  applicableChoices,
  canTakeAgain,
  isClassSpellsWithoutList,
  type Kept,
  located,
  type LocatedChoice,
  offersOfLists,
  type OfferedChoice,
  requiredRoles,
  selectedIds,
} from './choices';
import type { Leveled } from './class-levels';
import { withinFree } from './free-picks';
import { withOptionsOf } from './known-spells';
import { classOf, heldWithRole } from './origins';
import { isGrant, isRepeatable, sourcesOfChoice, splitPickKey, takesPick, timesOf } from './repeated-entries';
import { weaponTags } from './stats';
import {
  againDescription,
  againLimitReason,
  chooseAgain,
  earlierLabel,
  swapDescription,
  swapLimitReason,
  type SwapScope,
} from './swap-texts';

export type SwapGroup = { held: Map<OpenChoice['key'], readonly string[]>; count: number; scope: SwapScope | 'again'; drops?: number };

export type Earlier = { swap?: SwapGroup; isAgain?: boolean; swappedAway: ReadonlySet<string> };

type Applicable = ReturnType<typeof applicableChoices>[number];

const noIds: ReadonlySet<string> = new Set();
const idsSwappedAway = new WeakMap<Kept, WeakMap<ActiveCharacter, ReadonlySet<string>>>();
const charactersBefore = new WeakMap<Kept, WeakMap<ActiveCharacter, ActiveCharacter>>();

export function characterBefore(active: ActiveCharacter, kept: Kept): ActiveCharacter {
  const known = charactersBefore.get(kept) ?? new WeakMap<ActiveCharacter, ActiveCharacter>();
  charactersBefore.set(kept, known);
  const before = known.get(active) ?? withChoices(active, kept);
  known.set(active, before);
  return before;
}

function addMissing(gone: Set<string>, before: readonly string[] | undefined, now: readonly string[] | undefined) {
  for (let index = 0; before && index < before.length; index++) {
    if (!now?.includes(before[index]!)) {
      gone.add(before[index]!);
    }
  }
}

// Why: loops without callbacks and copies, because this reads every earlier choice and the engine pays for each.
function swappedAwayIds(active: ActiveCharacter, kept: Kept): ReadonlySet<string> {
  const known = idsSwappedAway.get(kept) ?? new WeakMap<ActiveCharacter, ReadonlySet<string>>();
  idsSwappedAway.set(kept, known);
  const found = known.get(active);
  if (found) {
    return found;
  }
  const { character } = active;
  const gone = new Set<string>();
  for (const key in kept) {
    const before = kept[key]!;
    const now = character.choices[key];
    addMissing(gone, before.entries, now?.entries);
    addMissing(gone, before.options, now?.options);
  }
  known.set(active, gone);
  return gone;
}

function isGivenUpAs({ entries, character }: ActiveCharacter, role: string, id: string, kept: Kept): boolean {
  return entries.some(({ choices }) =>
    choices.some(
      ({ key, choice }) =>
        choice.type === 'pick' &&
        choice.grantAs === role &&
        !!kept[key]?.entries?.includes(id) &&
        !character.choices[key]?.entries?.includes(id),
    ),
  );
}

type HolderLevel = Omit<Leveled, 'level'>;

// Why: a pick such as the cantrip of an invocation stops fitting when the player replaces what it improves.
// Only what no replaced pick explains needs the character before, such as an option or a proficiency with a kind of
// weapon, because the engine pays for tracing a second character.
function lostPicks(
  active: ActiveCharacter,
  { key, role }: { key: string; role: string | undefined },
  leveled: HolderLevel,
  kept: Kept,
  swappedAway: ReadonlySet<string>,
): ReadonlySet<string> {
  if (role === undefined || swappedAway.size === 0) {
    return noIds;
  }
  const missing = notHeld(active, role, leveled, selectedIds(kept[key]));
  const unexplained = missing.filter((id) => !isGivenUpAs(active, role, id, kept));
  if (unexplained.length === 0) {
    return missing.length > 0 ? new Set(missing) : noIds;
  }
  const missingBefore = notHeld(characterBefore(active, kept), role, leveled, unexplained);
  return new Set(missing.filter((id) => !missingBefore.includes(id)));
}

function notHeld(
  active: ActiveCharacter,
  role: string,
  leveled: HolderLevel,
  ids: readonly string[],
): string[] {
  const held = heldWithRole(active, [role], leveled);
  return ids.filter((id) => {
    const entry = held.includes(id) ? undefined : active.find(id);
    return entry && !(entry.type === 'weapon' && entry.tags?.some((tag) => weaponTags(active).includes(tag)));
  });
}

/** Marks what no longer fits in the choices of a finished character that a player changes. */
export function withLostPicks(
  active: ActiveCharacter,
  offers: OfferedChoice[],
  kept: Kept | undefined,
): OfferedChoice[] {
  const swappedAway = kept ? swappedAwayIds(active, kept) : noIds;
  if (!kept || swappedAway.size === 0) {
    return offers;
  }
  return offers.map((offer) => {
    const { key, fromRoles, until } = offer;
    const leveled = { classId: classOf({ from: key }, active), until };
    const lost = lostPicks(active, { key, role: fromRoles?.[0] }, leveled, kept, swappedAway);
    return lost.size > 0 ? { ...offer, lost } : offer;
  });
}

type Again = { count: number; drops: number };

// Why: the picks of all times are one selection, so a level that takes an entry once more, or once less, asks for it
// again. What it adds are the only new picks, because the earlier ones do not change.
function againOf(active: ActiveCharacter, { found, key, choice }: Applicable, kept: Kept): Again | undefined {
  const { entry } = found;
  if (choice.type !== 'pick' || !isRepeatable(entry)) {
    return undefined;
  }
  const sources = sourcesOfChoice(found, key);
  const { pick } = splitPickKey(key);
  const picks = new Set(sources.filter((source) => !isGrant(source)).map(({ from }) => from));
  const isTaken = (from: string) => takesPick(kept, { from, pick }, entry.id);
  const timesIn = (choices: Kept, from: string) => selectedIds(choices[from]).filter((id) => id === entry.id).length;
  const added = [...picks].filter((from) => !isTaken(from)).length;
  // Why: when a pick goes, the app moves the answers of the later ones up, so each answer of the choice can be another.
  const isGivenUp = Object.keys(kept).some(
    (from) => isTaken(from) && timesIn(kept, from) > timesIn(active.character.choices, from),
  );
  const { min, max } = countRange(choice.count);
  const before = selectedIds(kept[key]).length;
  const count = Math.max((added * max) / timesOf({ sources }), min - before);
  // Why: the picks of a time that the open level-up took and gave up again stay stored.
  const hasTooMany = selectedIds(active.character.choices[key]).length > max;
  return count > 0 || isGivenUp || hasTooMany ? { count, drops: Math.max(0, before + count - max) } : undefined;
}

/** The earlier picks of a choice, with those that the app moved here from a later pick of the entry. */
function heldBy({ character }: ActiveCharacter, key: string, kept: Kept): string[] {
  const { base } = splitPickKey(key);
  const moved = Object.keys(kept).filter((other) => other !== key && splitPickKey(other).base === base);
  return [key, ...moved].flatMap((from) => {
    const now = from === key ? [] : selectedIds(character.choices[from]);
    return selectedIds(kept[from]).filter((id) => !now.includes(id));
  });
}

const listOf = (choice: Choice) => (choice.type === 'pick' ? choice.list : undefined);

function scopeOf({ found: { entry }, choice }: Applicable): { id?: string; scope: SwapScope } {
  const list = listOf(choice);
  if (list !== undefined) {
    return { id: list, scope: 'list' };
  }
  if (choice.type === 'pick' && isClassSpellsWithoutList(choice, entry)) {
    return { id: `${entry.id} ${choice.grantAs}`, scope: 'spells' };
  }
  return entry.type === 'class' || entry.type === 'subclass' ? { scope: 'own' } : { id: entry.id, scope: 'entry' };
}

function relabelled(choice: Choice, { entry }: ActiveEntry): Choice {
  const level = /-(\d+)$/.exec(choice.id)?.[1];
  const isSpellLevel = choice.id.startsWith('arcanum-');
  const isNumbered = level !== undefined && (entry.type === 'class' || entry.type === 'subclass' || isSpellLevel);
  const label = choice.label ?? choiceLabel(choice);
  return { ...choice, label: earlierLabel(label, isNumbered ? Number(level) : undefined, isSpellLevel) };
}

function earlierOffer(
  offer: OfferedChoice,
  owner: ActiveEntry,
  kept: Kept,
  earlier: Earlier,
  lost: ReadonlySet<string>,
): OfferedChoice {
  const { choice } = offer;
  const shown = selectedIds(kept[offer.key]).filter((id) => !lost.has(id));
  const from = choice.type === 'pick' && choice.from ? withOptionsOf(choice.from, shown) : undefined;
  const asked = from ? ({ ...choice, from } as Choice) : choice;
  return { ...offer, choice: earlier.isAgain ? asked : relabelled(asked, owner), earlier, lost };
}

export function earlierOffers(
  active: ActiveCharacter,
  kept: Kept,
  isInStep: (offer: Pick<OfferedChoice, 'step'>) => boolean,
): OfferedChoice[] {
  const applicable = applicableChoices(active).filter(({ choice }) => !isFreeLanguageChoice(choice));
  const added = applicable.filter(({ key }) => !kept[key]);
  const swappedAway = swappedAwayIds(active, kept);
  const groups = new Map<string, SwapGroup>();

  const rising = active.classByLevel.at(-1)?.id;
  const isOfOtherClass = ({ found: { classId } }: Applicable) => classId !== undefined && classId !== rising;
  const swapOf = (found: Applicable): SwapGroup | undefined => {
    const rule = levelRuleOf(rulesOf(found.found.entry, found.choice.id));
    const { id = found.key, scope } = scopeOf(found);
    const hasNewPicks = () => added.some((other) => (scopeOf(other).id ?? other.key) === id);
    if (!rule || isOfOtherClass(found) || (rule.change === 'new-picks' && !hasNewPicks())) {
      return undefined;
    }
    const group = groups.get(id) ?? { held: new Map(), count: rule.changeCount ?? 1, scope };
    group.held.set(found.key, selectedIds(kept[found.key]));
    groups.set(id, group);
    return group;
  };

  const earlier = applicable
    .filter(({ key }) => kept[key])
    .flatMap((found) => {
      const [role] = requiredRoles(rulesOf(found.found.entry, found.choice.id));
      const lost = lostPicks(active, { key: found.key, role }, { classId: found.found.classId }, kept, swappedAway);
      const again = againOf(active, found, kept);
      const swap = swapOf(found);
      if (!again) {
        return swap || lost.size > 0 ? [{ found, swap, lost, isAgain: false }] : [];
      }
      const count = again.count + (swap?.count ?? lost.size);
      const held = new Map([[found.key, heldBy(active, found.key, kept)]]);
      const group = { held, count, scope: 'again', drops: again.drops } satisfies SwapGroup;
      return [{ found, swap: group, lost, isAgain: true }];
    });
  const inStep = earlier.flatMap((one) => {
    const place = located(active, one.found.found, one.found);
    return isInStep(place) ? [{ ...one, place }] : [];
  });
  const lists = new Map<string, Set<string>>();
  for (const { found } of inStep) {
    const list = listOf(found.choice);
    if (list !== undefined) {
      lists.set(list, (lists.get(list) ?? new Set()).add(found.key));
    }
  }
  const offerFor = offersOfLists(active, (place) => lists.get(listOf(place.choice) ?? ''));
  const offers = withinFree(active, inStep.map(({ place }) => offerFor(place)), (index) =>
    lists.get(listOf(inStep[index]!.place.choice) ?? ''),
  );
  return inStep.map(({ place, swap, lost, isAgain }, index) =>
    earlierOffer(offers[index]!, place.found, kept, { swap, isAgain, swappedAway }, lost),
  );
}

function without(ids: readonly string[], taken: string[]): string[] {
  return ids.filter((id) => {
    const index = taken.indexOf(id);
    if (index >= 0) {
      taken.splice(index, 1);
    }
    return index < 0;
  });
}

function newPicks({ character }: ActiveCharacter, { held }: SwapGroup): Map<string, string[]> {
  // Why: an earlier pick that moved to another choice of the group is not a new one.
  const movable: string[] = [];
  const added = [...held].map(([key, ids]): [string, string[]] => {
    const own = [...ids];
    const others = without(selectedIds(character.choices[key]), own);
    movable.push(...own);
    return [key, others];
  });
  return new Map(added.map(([key, ids]) => [key, without(ids, movable)]));
}

export function swapIssues(active: ActiveCharacter, offers: readonly OfferedChoice[]): ChoiceIssue[] {
  const groups = new Set(offers.flatMap(({ earlier }) => earlier?.swap ?? []));
  return [...groups].flatMap((group) => {
    const isOffered = (key: string) => offers.some((offer) => offer.key === key);
    const picks = [...newPicks(active, group)];
    // Why: the picks of the other step count first, so that the open step names one of its own.
    let count = picks.reduce((sum, [key, { length }]) => sum + (isOffered(key) ? 0 : length), 0);
    return picks.flatMap(([key, { length: added }]) => {
      count += isOffered(key) ? added : 0;
      return isOffered(key) && added > 0 && count > group.count ? [{ choice: key, code: 'too-many-changes' }] : [];
    });
  });
}

function newOptionIds(active: ActiveCharacter) {
  // Why: the choices of a list share their long list of ids, because the engine pays for each copy.
  const known = new Map<SwapGroup, Map<readonly string[], string[]>>();
  return (key: string, choice: PickChoice, swap: SwapGroup): string[] => {
    const held = new Set([...swap.held.values()].flat());
    if (!choice.from) {
      return (choice.options ?? []).map(({ id }) => id).filter((id) => !held.has(id));
    }
    const candidates = candidateIds(choice.from);
    const ofGroup = known.get(swap) ?? new Map<readonly string[], string[]>();
    known.set(swap, ofGroup);
    const listed = ofGroup.get(candidates) ?? candidates.filter((id) => !held.has(id));
    ofGroup.set(candidates, listed);
    // Why: a pick that is in no list still counts, so it is named too.
    const added = addedIds(choice.from, active.offered?.[key]);
    const picked = selectedIds(active.character.choices[key]).filter((id) => !added.includes(id));
    const extras = [...added, ...picked].filter((id) => !held.has(id) && !listed.includes(id));
    return extras.length > 0 ? listed.concat(extras) : listed;
  };
}

function heldAgain(active: ActiveCharacter, key: string, choice: PickChoice, { held }: SwapGroup): string[] {
  if (!isRestrictable(choice.from?.types ?? [])) {
    return [];
  }
  return [...new Set([...held.values()].flat())].filter((id) => {
    const entry = active.find(id);
    return !!entry && canTakeAgain(active, key, entry);
  });
}

function sentences(choice: Choice, shown: string | undefined, added: string, host: HostApiV1): string {
  const own = shown ?? (choice.description ? host.localize(choice.description) : '');
  return own ? `${own} ${added}` : added;
}

function limitReason({ count, scope }: SwapGroup): LocalizedText {
  return scope === 'again' ? againLimitReason(count) : swapLimitReason(count);
}

function descriptionOf({ count, scope, drops = 0 }: SwapGroup): LocalizedText {
  return scope === 'again' ? againDescription(count, drops) : swapDescription(count, scope);
}

export function withSwaps(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const optionIds = newOptionIds(active);
  const newPicksOf = new Map<SwapGroup, Map<string, string[]>>();
  let isSwapping = false;
  for (const offer of offers) {
    const { key, choice, earlier } = offer;
    if (!earlier) {
      continue;
    }
    isSwapping = true;
    const { swap } = earlier;
    const limits: OptionLimit[] = [...(states[key]?.limits ?? [])];
    if (swap) {
      const picks = newPicksOf.get(swap) ?? newPicks(active, swap);
      newPicksOf.set(swap, picks);
      const elsewhere = [...picks].reduce((sum, [other, { length }]) => sum + (other === key ? 0 : length), 0);
      const max = Math.max(0, swap.count - elsewhere);
      // Why: a limit that the count of the choice keeps anyway is not sent, because each one lists hundreds of ids.
      if (choice.type === 'pick' && max < countRange(choice.count).max) {
        // Why: a further pick of an earlier entry is a swap too, so the entry is named and what stays of it counts on top.
        const again = heldAgain(active, key, choice, swap);
        const count = (ids: readonly string[]) => ids.filter((id) => again.includes(id)).length;
        const options = optionIds(key, choice, swap);
        limits.push({
          options: again.length > 0 ? options.concat(again) : options,
          max: max + count(selectedIds(active.character.choices[key])) - count(picks.get(key) ?? []),
          reason: host.localize(limitReason(swap)),
        });
      }
    }
    const added = host.localize(swap ? descriptionOf(swap) : chooseAgain);
    states[key] = {
      ...states[key],
      description: sentences(choice, states[key]?.description, added, host),
      limits,
    };
  }
  return isSwapping ? { ...options, states } : options;
}
