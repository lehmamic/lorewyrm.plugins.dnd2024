import {
  type Choice,
  type ChoiceIssue,
  countRange,
  type HostApiV1,
  type LocalizedText,
  type OptionLimit,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { addedIds, candidateIds } from './candidates';
import { type ActiveCharacter, type ActiveEntry, idsWithRole, withChoices } from './character';
import { levelRuleOf } from './choice-changes';
import { choiceLabel } from './choice-labels';
import { changeValues, locksOptions, rulesOf } from './choice-rules';
import { isFreeLanguageChoice, type PickChoice } from './choice-steps';
import {
  applicableChoices,
  isClassSpellsWithoutList,
  type Kept,
  labelWithClass,
  located,
  type LocatedChoice,
  offerOf,
  type OfferedChoice,
  requiredRoles,
  selectedIds,
} from './choices';
import { withOptionsOf } from './known-spells';
import { classOf } from './origins';
import { isGrant, isRepeatable, timesOf } from './repeated-entries';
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

export type SwapGroup = { keys: string[]; held: Set<string>; count: number; scope: SwapScope | 'again'; drops?: number };

export type Earlier = { swap?: SwapGroup; isAgain?: boolean; swappedAway: ReadonlySet<string> };

type Applicable = ReturnType<typeof applicableChoices>[number];

const noIds: ReadonlySet<string> = new Set();
const idsSwappedAway = new WeakMap<Kept, WeakMap<ActiveCharacter, ReadonlySet<string>>>();
const charactersBefore = new WeakMap<Kept, WeakMap<ActiveCharacter, ActiveCharacter>>();

function characterBefore(active: ActiveCharacter, kept: Kept): ActiveCharacter {
  const known = charactersBefore.get(kept) ?? new WeakMap<ActiveCharacter, ActiveCharacter>();
  charactersBefore.set(kept, known);
  const before = known.get(active) ?? withChoices(active, kept);
  known.set(active, before);
  return before;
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

// Why: a pick such as the cantrip of an invocation stops fitting when the player replaces what it improves.
// Only what no replaced pick explains needs the character before, such as an option or a proficiency with a kind of
// weapon, because the engine pays for tracing a second character.
function lostPicks(
  active: ActiveCharacter,
  { key, role }: { key: string; role: string | undefined },
  classId: string | undefined,
  kept: Kept,
  swappedAway: ReadonlySet<string>,
): ReadonlySet<string> {
  if (role === undefined || swappedAway.size === 0) {
    return noIds;
  }
  const missing = notHeld(active, role, classId, selectedIds(kept[key]));
  const unexplained = missing.filter((id) => !isGivenUpAs(active, role, id, kept));
  if (unexplained.length === 0) {
    return missing.length > 0 ? new Set(missing) : noIds;
  }
  const missingBefore = notHeld(characterBefore(active, kept), role, classId, unexplained);
  return new Set(missing.filter((id) => !missingBefore.includes(id)));
}

function notHeld(
  active: ActiveCharacter,
  role: string,
  classId: string | undefined,
  ids: readonly string[],
): string[] {
  const held = idsWithRole(active.entries, [role], classId);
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
    const { key, fromRoles } = offer;
    const lost = lostPicks(active, { key, role: fromRoles?.[0] }, classOf({ from: key }, active), kept, swappedAway);
    return lost.size > 0 ? { ...offer, lost } : offer;
  });
}

type Again = { count: number; drops: number };

// Why: the picks of all times are one selection, so a level that takes an entry once more, or once less, asks for it
// again. What it adds are the only new picks, because the earlier ones do not change.
function againOf(active: ActiveCharacter, { found, key, choice }: Applicable, kept: Kept): Again | undefined {
  const { entry, sources } = found;
  if (choice.type !== 'pick' || !isRepeatable(entry)) {
    return undefined;
  }
  const picks = new Set(sources.filter((source) => !isGrant(source)).map(({ from }) => from));
  const isTaken = (choices: Kept, from: string) => !!choices[from]?.entries?.includes(entry.id);
  const added = [...picks].filter((from) => !isTaken(kept, from)).length;
  const isGivenUp = Object.keys(kept).some((from) => isTaken(kept, from) && !isTaken(active.character.choices, from));
  const { min, max } = countRange(choice.count);
  const before = selectedIds(kept[key]).length;
  const count = Math.max((added * max) / timesOf(found), min - before);
  // Why: the picks of a time that the open level-up took and gave up again stay stored.
  const hasTooMany = selectedIds(active.character.choices[key]).length > max;
  return count > 0 || isGivenUp || hasTooMany ? { count, drops: Math.max(0, before + count - max) } : undefined;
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
    const label = labelWithClass(active, choice, owner);
    const asked = { ...choice, label, ...(changes ? { changes } : {}), ...(from ? { from } : {}) };
    return { key, step: place.step, choice: asked, wholeFilter, fromRoles, isBlocked, isTaken, locks };
  };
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
      const [role] = requiredRoles(rulesOf(found.found.entry, found.choice.id));
      const lost = lostPicks(active, { key: found.key, role }, found.found.classId, kept, swappedAway);
      const again = againOf(active, found, kept);
      const swap = swapOf(found);
      if (!again) {
        return swap || lost.size > 0 ? [{ found, swap, lost, isAgain: false }] : [];
      }
      const count = again.count + (swap?.count ?? lost.size);
      const held = new Set(selectedIds(kept[found.key]));
      const group = { keys: [found.key], held, count, scope: 'again', drops: again.drops } satisfies SwapGroup;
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
  const offerFor = offersOfLists(active, lists);
  return inStep.map(({ place, swap, lost, isAgain }) =>
    earlierOffer(offerFor(place), place.found, kept, { swap, isAgain, swappedAway }, lost),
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
    // Why: a pick that no list has is named too, so that it is counted.
    const added = addedIds(choice.from, active.offered?.[key]);
    const picked = selectedIds(active.character.choices[key]).filter((id) => !added.includes(id));
    const extras = [...added, ...picked].filter((id) => !swap.held.has(id) && !listed.includes(id));
    return extras.length > 0 ? listed.concat(extras) : listed;
  };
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
      const others = swap.keys.filter((other) => other !== key);
      const elsewhere = others.reduce((sum, other) => sum + newPicks(active, other, swap), 0);
      const max = Math.max(0, swap.count - elsewhere);
      // Why: a limit that the count of the choice keeps anyway is not sent, because each one lists hundreds of ids.
      if (choice.type === 'pick' && max < countRange(choice.count).max) {
        limits.push({ options: optionIds(key, choice, swap), max, reason: host.localize(limitReason(swap)) });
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
