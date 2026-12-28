import {
  type Choice,
  type ChoiceIssue,
  countRange,
  type HostApiV1,
  type OptionLimit,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { candidateIds } from './candidates';
import { type ActiveCharacter, type ActiveEntry, idsWithRole } from './character';
import { levelRuleOf } from './choice-changes';
import { choiceLabel } from './choice-labels';
import { changeValues, locksOptions, rulesOf } from './choice-rules';
import { isFreeLanguageChoice, type PickChoice } from './choice-steps';
import {
  applicableChoices,
  isClassSpellsWithoutList,
  type Kept,
  located,
  type LocatedChoice,
  offerOf,
  type OfferedChoice,
  requiredRoles,
  selectedIds,
} from './choices';
import { withOptionsOf } from './known-spells';
import { chooseAgain, earlierLabel, swapDescription, swapLimitReason, type SwapScope } from './swap-texts';

export type SwapGroup = { keys: string[]; held: Set<string>; count: number; scope: SwapScope };

export type Earlier = { swap?: SwapGroup; lost: ReadonlySet<string>; swappedAway: ReadonlySet<string> };

type Applicable = ReturnType<typeof applicableChoices>[number];

const noIds: ReadonlySet<string> = new Set();

// Why: loops without callbacks and copies, because this reads every earlier choice and the engine pays for each.
function swappedAwayIds({ character }: ActiveCharacter, kept: Kept): ReadonlySet<string> {
  const gone = new Set<string>();
  for (const key in kept) {
    const before = kept[key]!;
    const now = character.choices[key];
    for (const id of before.entries ?? []) {
      if (!now?.entries?.includes(id)) {
        gone.add(id);
      }
    }
    for (const id of before.options ?? []) {
      if (!now?.options?.includes(id)) {
        gone.add(id);
      }
    }
  }
  return gone;
}

// Why: a pick such as the cantrip of an invocation stops fitting when the player replaces what it improves.
function lostPicks(
  active: ActiveCharacter,
  { found, key, choice }: Applicable,
  kept: Kept,
  swappedAway: ReadonlySet<string>,
): ReadonlySet<string> {
  const rule = rulesOf(found.entry, choice.id).find((candidate) => candidate.requiresRole ?? candidate.fromRole);
  const role = rule?.requiresRole ?? rule?.fromRole;
  if (role === undefined || swappedAway.size === 0) {
    return noIds;
  }
  const picked = selectedIds(kept[key]).filter((id) => swappedAway.has(id));
  if (picked.length === 0) {
    return noIds;
  }
  const held = idsWithRole(active.entries, [role]);
  return new Set(picked.filter((id) => !held.includes(id)));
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

// Why: the choices of a list that no rule locks offer the same, and the engine pays for each one that is worked out.
function offersOfLists(active: ActiveCharacter, lists: ReadonlyMap<string, ReadonlySet<string>>) {
  const made = new Map<string, OfferedChoice>();
  return (place: LocatedChoice): OfferedChoice => {
    const { found: owner, key, choice } = place;
    const list = listOf(choice);
    const shared = list === undefined ? undefined : lists.get(list);
    const rules = rulesOf(owner.entry, choice.id);
    if (choice.type !== 'pick' || list === undefined || locksOptions(rules)) {
      return offerOf(active, place, shared);
    }
    const source = `${owner.entry.id} ${requiredRoles(rules).join()} ${JSON.stringify(choice.from)}`;
    const alike = `${list} ${changeValues(rules)} ${source}`;
    const same = made.get(alike);
    if (!same || same.choice.type !== 'pick') {
      const offer = offerOf(active, place, shared);
      made.set(alike, offer);
      return offer;
    }
    const { changes, from } = same.choice;
    const { wholeFilter, fromRoles, isBlocked, isTaken, locks } = same;
    const asked = { ...choice, label: choiceLabel(choice), ...(changes ? { changes } : {}), ...(from ? { from } : {}) };
    return { key, step: place.step, choice: asked, wholeFilter, fromRoles, isBlocked, isTaken, locks };
  };
}

function earlierOffer(offer: OfferedChoice, owner: ActiveEntry, kept: Kept, earlier: Earlier): OfferedChoice {
  const { choice } = offer;
  const shown = selectedIds(kept[offer.key]).filter((id) => !earlier.lost.has(id));
  const from = choice.type === 'pick' && choice.from ? withOptionsOf(choice.from, shown) : undefined;
  return {
    ...offer,
    choice: relabelled(from ? ({ ...choice, from } as Choice) : choice, owner),
    earlier,
  };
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

  const swapOf = (found: Applicable): SwapGroup | undefined => {
    const rule = levelRuleOf(rulesOf(found.found.entry, found.choice.id));
    const { id = found.key, scope } = scopeOf(found);
    const hasNewPicks = () => added.some((other) => (scopeOf(other).id ?? other.key) === id);
    if (!rule || (rule.change === 'new-picks' && !hasNewPicks())) {
      return undefined;
    }
    const group = groups.get(id) ?? { keys: [], held: new Set(), count: rule.changeCount ?? 1, scope };
    group.keys.push(found.key);
    for (const pick of selectedIds(kept[found.key])) {
      group.held.add(pick);
    }
    groups.set(id, group);
    return group;
  };

  const earlier = applicable
    .filter(({ key }) => kept[key])
    .flatMap((found) => {
      const swap = swapOf(found);
      const lost = lostPicks(active, found, kept, swappedAway);
      return swap || lost.size > 0 ? [{ found, swap, lost }] : [];
    });
  const inStep = earlier.flatMap(({ found, swap, lost }) => {
    const place = located(active, found.found, found);
    return isInStep(place) ? [{ found, place, swap, lost }] : [];
  });
  const lists = new Map<string, Set<string>>();
  for (const { found } of inStep) {
    const list = listOf(found.choice);
    if (list !== undefined) {
      lists.set(list, (lists.get(list) ?? new Set()).add(found.key));
    }
  }
  const offerFor = offersOfLists(active, lists);
  return inStep.map(({ place, swap, lost }) =>
    earlierOffer(offerFor(place), place.found, kept, { swap, lost, swappedAway }),
  );
}

function newPicks({ character }: ActiveCharacter, key: string, { held }: SwapGroup): number {
  return selectedIds(character.choices[key]).filter((id) => !held.has(id)).length;
}

export function swapIssues(active: ActiveCharacter, offers: readonly OfferedChoice[]): ChoiceIssue[] {
  const groups = new Set(offers.flatMap(({ earlier }) => earlier?.swap ?? []));
  return [...groups].flatMap((group) => {
    const isOffered = (key: string) => offers.some((offer) => offer.key === key);
    // Why: the picks of the other step count first, so that the open step names one of its own.
    let count = group.keys.reduce((sum, key) => sum + (isOffered(key) ? 0 : newPicks(active, key, group)), 0);
    return group.keys.filter(isOffered).flatMap((key) => {
      const added = newPicks(active, key, group);
      count += added;
      return added > 0 && count > group.count ? [{ choice: key, code: 'too-many-changes' }] : [];
    });
  });
}

function newOptionIds(active: ActiveCharacter) {
  // Why: the choices of a list share their long list of ids, because the engine pays for each copy.
  const known = new Map<SwapGroup, Map<readonly string[], string[]>>();
  return (key: string, choice: PickChoice, swap: SwapGroup): string[] => {
    if (!choice.from) {
      return (choice.options ?? []).map(({ id }) => id).filter((id) => !swap.held.has(id));
    }
    const candidates = candidateIds(choice.from);
    const ofGroup = known.get(swap) ?? new Map<readonly string[], string[]>();
    known.set(swap, ofGroup);
    const listed = ofGroup.get(candidates) ?? candidates.filter((id) => !swap.held.has(id));
    ofGroup.set(candidates, listed);
    // Why: an entry of a content pack is in no table, so a pick of one is named to be counted.
    const picked = selectedIds(active.character.choices[key]);
    const extras = picked.filter((id) => !swap.held.has(id) && !listed.includes(id));
    return extras.length > 0 ? listed.concat(extras) : listed;
  };
}

function sentences(choice: Choice, shown: string | undefined, added: string, host: HostApiV1): string {
  const own = shown ?? (choice.description ? host.localize(choice.description) : '');
  return own ? `${own} ${added}` : added;
}

export function withSwaps(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const optionIds = newOptionIds(active);
  let isSwapping = false;
  for (const offer of offers) {
    const { key, choice, earlier, locks = [] } = offer;
    if (!earlier) {
      continue;
    }
    isSwapping = true;
    const { swap, lost } = earlier;
    const limits: OptionLimit[] = [...(states[key]?.limits ?? [])];
    // Why: the locks of rules spare kept picks, but a pick that the swap took the ground from has to go.
    for (const { ids, reason } of locks) {
      const gone = ids.filter((id) => lost.has(id));
      if (gone.length > 0) {
        limits.push({ options: gone, max: 0, reason: host.localize(reason) });
      }
    }
    if (swap) {
      const others = swap.keys.filter((other) => other !== key);
      const elsewhere = others.reduce((sum, other) => sum + newPicks(active, other, swap), 0);
      const max = Math.max(0, swap.count - elsewhere);
      // Why: a limit that the count of the choice keeps anyway is not sent, because each one lists hundreds of ids.
      if (choice.type === 'pick' && max < countRange(choice.count).max) {
        limits.push({ options: optionIds(key, choice, swap), max, reason: host.localize(swapLimitReason(swap.count)) });
      }
    }
    const added = host.localize(swap ? swapDescription(swap.count, swap.scope) : chooseAgain);
    states[key] = {
      ...states[key],
      description: sentences(choice, states[key]?.description, added, host),
      limits,
    };
  }
  return isSwapping ? { ...options, states } : options;
}
