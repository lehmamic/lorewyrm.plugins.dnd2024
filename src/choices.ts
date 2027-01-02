import {
  type CharacterDraft,
  type Choice,
  type ChoiceChange,
  type ChoiceIssue,
  choiceKey,
  type ChoiceOption,
  type ChoiceSelection,
  countRange,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  type LocalizedText,
  meetsPrerequisite,
  type OpenChoice,
  type Prerequisite,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import {
  type ActiveCharacter,
  activeCharacter,
  type ActiveEntry,
  copiedSpellIds,
  entriesById,
  entriesOfTypes,
  fromsById,
  holdersOf,
  linkedChoices,
  maxScoreOf,
  proficiencyBonus,
  progressionValue,
  rootEntry,
} from './character';
import { distinctClasses, type Leveled, leveledAt } from './class-levels';
import { addedIds, factsOfEntry } from './candidates';
import { changesFor, isChangedAtRest, levelChangesFor, levelRuleOf, type ListChange } from './choice-changes';
import { choiceLabel } from './choice-labels';
import {
  candidatesOf,
  changeValues,
  type ChoiceRule,
  exclusiveRoles,
  fitsRolls,
  isRestrictable,
  isSourceRole,
  lackedIds,
  type Lock,
  type LockContext,
  type LockRule,
  locksOf,
  locksOptions,
  meets,
  lockValues,
  type Owned,
  type ListLimit,
  type PickLack,
  rulesOf,
  takenReason,
  withListLimits,
} from './choice-rules';
import {
  type ChoiceStep,
  choiceSteps,
  isFreeLanguageChoice,
  isUnpickableLanguage,
  type PickChoice,
  pickableLanguages,
  stepOfChoice,
} from './choice-steps';
import { fitsFilter } from './entry-filter';
import { withinFree } from './free-picks';
import { arrivalLevel, heldWithRole, levelOf, ownerOf, ownerWhere } from './origins';
import { ownLevelOf } from './own-level';
import { prerequisiteNoteOf } from './prerequisites';
import { isGrant, isRepeatable, pickOfChoice, sourcesOfChoice, takesPick, timesOf } from './repeated-entries';
import { lockReasons } from './rule-texts';
import { scoreChangesAt, scoreChangesBefore } from './scores-before';
import { assignedScores, prerequisiteValues, type ScoreChange, scoreChanges } from './stats';
import type { Earlier } from './swaps';
import { abilityKeys, ruleEntryIds, skills } from './tables';

export type OfferedChoice = {
  key: string;
  choice: Choice;
  step: ChoiceStep;
  isBlocked: boolean;
  isBlockedOnlyInStep?: boolean;
  maxScore?: number;
  isTaken?: (id: string) => boolean;
  taken?: readonly string[];
  wholeFilter?: EntryFilter;
  fromRoles?: string[];
  pickedIn?: string;
  locks?: Lock[];
  earlier?: Earlier;
  /** Kept picks that no longer fit, because the player replaced what they need. */
  lost?: ReadonlySet<string>;
  until?: number;
  /** The highest spell level at the level of the choice. Only choices of a list with the same one are one field. */
  maxSpellLevel?: number;
};

// Why: a key with every id, such as a whole spellbook, for each choice is too expensive for the server.
export function rememberedByFilter<V>(): (offer: OfferedChoice, calculate: () => V) => V {
  const known = new Map<string, { ids: EntryFilter['ids']; value: V }[]>();
  const knownByFilter = new Map<EntryFilter, V>();
  const valueFor = ({ choice, wholeFilter = {}, fromRoles }: OfferedChoice, calculate: () => V): V => {
    const { ids, types, tags, anyTags, exceptIds } = wholeFilter;
    const key = JSON.stringify([listOf(choice), types, tags, anyTags, exceptIds, fromRoles]);
    const sameKey = known.get(key) ?? [];
    const found = sameKey.find((other) => other.ids === ids);
    if (found) {
      return found.value;
    }
    const value = calculate();
    known.set(key, [...sameKey, { ids, value }]);
    return value;
  };
  return (offer, calculate) => {
    const { wholeFilter } = offer;
    // Why: offersOfLists gives alike choices of a list one filter object, so most choices need no key.
    if (!wholeFilter || !knownByFilter.has(wholeFilter)) {
      const value = valueFor(offer, calculate);
      if (!wholeFilter) {
        return value;
      }
      knownByFilter.set(wholeFilter, value);
    }
    return knownByFilter.get(wholeFilter)!;
  };
}

export type LocatedChoice = Pick<
  OfferedChoice,
  'key' | 'choice' | 'step' | 'pickedIn' | 'until' | 'maxSpellLevel'
> & { found: ActiveEntry };

type SharedStep = (pick: LocatedChoice, offer: LocatedChoice) => boolean;

type OfferFilter = {
  isInStep?: (offer: LocatedChoice) => boolean;
  isShownTogether?: SharedStep;
  isOpen?: (offer: LocatedChoice) => boolean;
  sharesLists?: boolean;
  isAtOwnLevel?: boolean;
};

const exclusiveTypes = ['feat', 'feature', 'language', 'subclass'];

type Known<V, K extends object = ActiveCharacter> = WeakMap<K, Map<string, V>>;

function remembered<V, K extends object>(known: Known<V, K>, owner: K, place: string, calculate: () => V): V {
  const found = known.get(owner) ?? new Map<string, V>();
  known.set(owner, found);
  if (!found.has(place)) {
    found.set(place, calculate());
  }
  return found.get(place)!;
}

const ownedCharacters: Known<CharacterDraft> = new WeakMap();
const ownedBeforePicks: Known<Owned> = new WeakMap();

// Why: the ability scores and the entries are the same at every level, and the engine pays for them at every call.
export function ownedOf(active: ActiveCharacter, level: number): CharacterDraft {
  return remembered(ownedCharacters, active, `${level}`, () => {
    if (level !== active.level) {
      const owned = ownedOf(active, active.level);
      return { ...owned, level, values: { ...owned.values, level } };
    }
    return {
      ...active.character,
      // Why: the entries below have the additions, and each check of a prerequisite would copy them again.
      additions: [],
      level,
      values: { ...prerequisiteValues(active), level },
      entries: active.entries.map((found) => ({ id: found.entry.id })),
    };
  });
}

function ownedForPrerequisites(active: ActiveCharacter, leveled: Leveled, key: string): Owned {
  return remembered(ownedBeforePicks, active, `${leveled.level} ${leveled.until} ${key}`, () =>
    ownedWithScores(active, leveled, scoreChangesBefore(active, key)),
  );
}

export function ownedAt(active: ActiveCharacter, level: number): Owned {
  return ownedWithScores(active, { level, until: level }, scoreChangesAt(active, level));
}

function ownedWithScores(
  active: ActiveCharacter,
  { level, until }: Leveled,
  changes: readonly ScoreChange[],
): Owned {
  const owned = ownedOf(active, level);
  if (until === undefined && changes === scoreChanges(active)) {
    return owned;
  }
  const values = {
    ...prerequisiteValues(active, changes),
    level,
    proficiencyBonus: proficiencyBonus(until ?? active.level),
  };
  if (until === undefined) {
    return { ...owned, values };
  }
  let entries: CharacterDraft['entries'] | undefined;
  return {
    ...owned,
    values,
    isHeld: (id) => entriesById(active.entries).has(id) && arrivalLevel(id, active) <= until,
    get entries() {
      entries ??= owned.entries.filter(({ id }) => arrivalLevel(id, active) <= until);
      return entries;
    },
  };
}

function scoresOf({ values }: CharacterDraft): string {
  return abilityKeys.map((ability) => values[ability]).join();
}

// Why: a class asks for its own level, such as for an invocation, but a feat asks for that of the character.
function requiredLevel(active: ActiveCharacter, owner: Leveled, choice: Choice): Leveled {
  return isOfFeats(choice) ? { level: owner.until ?? active.level, until: owner.until } : owner;
}

function isOfFeats(choice: Choice): boolean {
  return choice.type === 'pick' && !!choice.from?.types?.includes('feat');
}

function sourcesOfEverySkill(active: ActiveCharacter): string[] {
  const proficiencies = entriesOfTypes(active.entries, ['skill']).flatMap(({ sources }) =>
    sources.filter(({ role }) => role === 'proficiency').map(({ from }) => from),
  );
  return [...new Set(proficiencies)].filter(
    (from) => proficiencies.filter((other) => other === from).length === Object.keys(skills).length,
  );
}

export function proficiencyElsewhere(
  active: ActiveCharacter,
  key: string,
): (source: Pick<EntryOrigin, 'from' | 'role'>) => boolean {
  const everySkill = sourcesOfEverySkill(active);
  return ({ from, role }) => from !== key && role === 'proficiency' && !everySkill.includes(from);
}

function isChoiceKey(from: string): boolean {
  return from.includes('#');
}

export function isFromFeat(from: string, active: ActiveCharacter): boolean {
  return from.startsWith('feat:', from.indexOf(':') + 1);
}

function listOf(choice: Choice): string | undefined {
  return choice.type === 'pick' ? choice.list : undefined;
}

const listsOf = new WeakMap<ActiveCharacter, Map<string, OpenChoice[]>>();

function listMembers(active: ActiveCharacter, list: string): OpenChoice[] {
  let lists = listsOf.get(active);
  if (!lists) {
    lists = new Map();
    for (const found of active.entries) {
      for (let index = 0; index < found.choices.length; index++) {
        const open = found.choices[index]!;
        const name = listOf(open.choice);
        if (name !== undefined && !active.linkedKeys.has(open.key)) {
          const members = lists.get(name) ?? [];
          members.push(open);
          lists.set(name, members);
        }
      }
    }
    listsOf.set(active, lists);
  }
  return lists.get(list) ?? [];
}

const picksOfList = new WeakMap<ActiveCharacter, Map<string, { id: string; key: string }[]>>();

export function listPicks(active: ActiveCharacter, list: string): { id: string; key: string }[] {
  const lists = picksOfList.get(active) ?? new Map<string, { id: string; key: string }[]>();
  picksOfList.set(active, lists);
  let picks = lists.get(list);
  if (!picks) {
    picks = listMembers(active, list).flatMap(({ key }) => {
      const selection = active.character.choices[key];
      return [...(selection?.entries ?? []), ...(selection?.options ?? [])]
        .filter((id) => {
          const entry = active.find(id);
          return !entry || !isRepeatable(entry);
        })
        .map((id) => ({ id, key }));
    });
    lists.set(list, picks);
  }
  return picks;
}

export function picksOfOthers(active: ActiveCharacter, { key, choice }: OpenChoice): Map<string, string> {
  const picks = new Map<string, string>();
  const list = listOf(choice);
  for (const pick of list === undefined ? [] : listPicks(active, list)) {
    if (pick.key !== key) {
      picks.set(pick.id, pick.key);
    }
  }
  return picks;
}

const keptDoublesKey = 'doublePicks';

function keptDoubles({ data }: CharacterDraft): string[] {
  const found = data?.[keptDoublesKey];
  return Array.isArray(found) ? found.filter((id) => typeof id === 'string') : [];
}

export function withKeptDoubles(character: CharacterDraft, active: ActiveCharacter): CharacterDraft {
  const doubles = applicableChoices(active).flatMap(({ key, choice }) => {
    const others = picksOfOthers({ ...active, character }, { key, choice });
    return (character.choices[key]?.entries ?? []).filter((id) => others.has(id));
  });
  return doubles.length > 0
    ? {
        ...character,
        data: { ...character.data, [keptDoublesKey]: [...new Set([...keptDoubles(character), ...doubles])] },
      }
    : character;
}

const keptPicksKey = 'keptPicks';

export function storedPicks({ data }: CharacterDraft, key: string): string[] {
  const found = (data?.[keptPicksKey] as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(found) ? found.filter((id) => typeof id === 'string') : [];
}

// Why: a stored pick that the player replaced since is not theirs to take again, and kept knows what is left.
function sparedPicks(character: CharacterDraft, kept: Kept | undefined, key: string): string[] {
  return kept ? selectedIds(kept[key]) : storedPicks(character, key);
}

/** Whether a choice can take the entry more than once. */
export function canTakeAgain(active: ActiveCharacter, key: string, entry: Entry): boolean {
  // Why: a key has one number only, so nothing can be taken again inside what is itself taken again.
  const owner = entriesById(active.entries).get(ownerOf({ from: key }))?.entry;
  return isRepeatable(entry) && !(owner && isRepeatable(owner));
}

export function countPicked(selection: ChoiceSelection | undefined): number {
  return (selection?.entries?.length ?? 0) + (selection?.options?.length ?? 0);
}

export function isShort(choice: Choice, selection: ChoiceSelection | undefined): choice is PickChoice {
  return (
    choice.type === 'pick' &&
    countPicked(selection) < (typeof choice.count === 'number' ? choice.count : choice.count.min)
  );
}

export function selectedIds(selection: ChoiceSelection | undefined): string[] {
  return [...(selection?.entries ?? []), ...(selection?.options ?? [])];
}

// Why: a rule that a release adds must not turn a finished character invalid, and a migration has no kept picks.
export function withKeptPicks(character: CharacterDraft, active: ActiveCharacter): CharacterDraft {
  const found = offeredChoices({ ...active, character }).flatMap(({ key, locks = [] }): [string, string[]][] => {
    const refused = new Set(
      locks.filter(({ rule }) => !rulesOfEveryCharacter.includes(rule)).flatMap(({ ids }) => ids),
    );
    const ids = selectedIds(character.choices[key]).filter((id) => refused.has(id));
    return ids.length > 0 ? [[key, [...new Set([...storedPicks(character, key), ...ids])]]] : [];
  });
  if (found.length === 0) {
    return character;
  }
  const before = character.data?.[keptPicksKey] as object | undefined;
  return { ...character, data: { ...character.data, [keptPicksKey]: { ...before, ...Object.fromEntries(found) } } };
}

const doubledLists: Known<boolean> = new WeakMap();

// Why: every choice of a list asks for the same, and the engine pays for each list of ids.
function hasDoubles(active: ActiveCharacter, choice: Choice): boolean {
  const list = listOf(choice);
  return (
    list !== undefined &&
    remembered(doubledLists, active, list, () => {
      const picks = listPicks(active, list);
      return new Set(picks.map(({ id }) => id)).size < picks.length;
    })
  );
}

function refusedDoubles(active: ActiveCharacter, { key, choice }: OpenChoice, shared?: ReadonlySet<string>): string[] {
  const list = listOf(choice);
  const refused: string[] = [];
  if (list === undefined) {
    return refused;
  }
  const kept = keptDoubles(active.character);
  for (const pick of listPicks(active, list)) {
    if (pick.key !== key && !shared?.has(pick.key) && !kept.includes(pick.id)) {
      refused.push(pick.id);
    }
  }
  return refused;
}

type AllowedChange = { by: Entry['id']; change: ListChange };

const changingOf: Known<boolean> = new WeakMap();
type ListEntry = { id: string; data?: { listChanges?: ListChange[]; listLimits?: ListLimit[] } };

function hasListRules(entry: ListEntry): boolean {
  return entry.data?.listChanges !== undefined || entry.data?.listLimits !== undefined;
}

type ListRules = { changes: AllowedChange[]; limits: ListLimit[] };

const listRulesOfActive = new WeakMap<ActiveCharacter, ListRules>();
function listRules(active: ActiveCharacter): ListRules {
  let found = listRulesOfActive.get(active);
  if (!found) {
    // Why: a page of the spell book gives only its spell, and reading the rest of its entry costs the engine.
    const ofEntries = active.entries.flatMap((found) => (found.page ? [] : (found.entry as ListEntry))).filter(hasListRules);
    found = {
      changes: ofEntries.flatMap(({ id, data }) => (data?.listChanges ?? []).map((change) => ({ by: id, change }))),
      limits: ofEntries.flatMap(({ data }) => data?.listLimits ?? []),
    };
    listRulesOfActive.set(active, found);
  }
  return found;
}

function listChanges(active: ActiveCharacter): AllowedChange[] {
  return listRules(active).changes;
}

function limitedRules(active: ActiveCharacter, choice: PickChoice, rules: ChoiceRule[]): ChoiceRule[] {
  const { limits } = listRules(active);
  return limits.length > 0 ? withListLimits(rules, limits.filter(({ list }) => list === choice.list)) : rules;
}

function changesAfterRest(active: ActiveCharacter, { entry, choices }: ActiveEntry, choice: Choice): boolean {
  const source = linkedChoices(entry).find((link) => link.choice === choice.id)?.sameAs;
  const asked = choices.find((open) => open.choice.id === source)?.choice ?? choice;
  return isChangedAtRest({ ...asked, ...changesAtRest(active, asked, entry) });
}

function changesOpen(active: ActiveCharacter, found: ActiveEntry, { key, choice }: OpenChoice): boolean {
  let known = changingOf.get(active);
  if (!known) {
    known = new Map();
    changingOf.set(active, known);
  }
  let changes = known.get(key);
  if (changes === undefined) {
    changes = changesAfterRest(active, found, choice);
    known.set(key, changes);
  }
  return changes;
}

function isGivenByChange(active: ActiveCharacter, id: string, from: string): boolean {
  const found = entriesById(active.entries).get(ownerOf({ from }));
  if (!found) {
    return false;
  }
  if (isChoiceKey(from)) {
    // Why: a loop without a callback, because this runs for every held spell of a wizard and the engine pays for each.
    for (let index = 0; index < found.choices.length; index++) {
      const open = found.choices[index]!;
      if (open.key === from && changesOpen(active, found, open)) {
        return true;
      }
    }
    return false;
  }
  const changing = found.choices.filter((open) => changesOpen(active, found, open));
  const changingGrants = changing.flatMap(({ choice }) =>
    choice.type === 'pick' ? (choice.options ?? []).flatMap(({ grants = [] }) => grants) : [],
  );
  return found.grants.every((grant) => grant.type !== 'entry' || grant.entry !== id || changingGrants.includes(grant));
}

function isFromSpellbook(rules: ChoiceRule[]): boolean {
  return rules.some(({ requiresRole }) => requiresRole === 'spellbook');
}

const spellbookPicks: Known<PickChoice | undefined> = new WeakMap();

function spellbookPickOf(active: ActiveCharacter, from: string): PickChoice | undefined {
  if (!isChoiceKey(from)) {
    return undefined;
  }
  return remembered(spellbookPicks, active, from, () => {
    const found = entriesById(active.entries).get(ownerOf({ from }));
    const choice = found?.choices.find(({ key }) => key === from)?.choice;
    return found && choice?.type === 'pick' && isFromSpellbook(rulesOf(found.entry, choice.id)) ? choice : undefined;
  });
}

function mayTakeFromRole(active: ActiveCharacter, from: string, role: string | undefined): boolean {
  const pick = spellbookPickOf(active, from);
  return pick !== undefined && pick.grantAs !== role;
}

const heldFor: Known<string[], ReadonlySet<string>> = new WeakMap();
const heldFromFor: Known<Held, ReadonlySet<string>> = new WeakMap();

/** The ids that are held elsewhere, with the level of the character that each is held from when it matters. */
type Held = { ids: string[]; from?: number[] };
const arrivalsOf: Known<{ from: string; level: number }[]> = new WeakMap();

function arrivalsIn(active: ActiveCharacter, id: string): { from: string; level: number }[] {
  let known = arrivalsOf.get(active);
  if (!known) {
    known = new Map();
    arrivalsOf.set(active, known);
  }
  let arrivals = known.get(id);
  if (!arrivals) {
    arrivals = (entriesById(active.entries).get(id)?.sources ?? []).map((source) => ({
      from: source.from,
      level: levelOf(source, active),
    }));
    known.set(id, arrivals);
  }
  return arrivals;
}

function arrivalFrom(active: ActiveCharacter, id: string, from: string): number {
  const sources = entriesById(active.entries).get(id)?.sources ?? [];
  let level = Infinity;
  for (let index = 0; index < sources.length; index++) {
    if (sources[index]!.from === from) {
      level = Math.min(level, levelOf(sources[index]!, active));
    }
  }
  // Why: an origin without a known level counts from the start, as before the level of a choice counted.
  return level === Infinity ? -Infinity : level;
}

function comesLater(active: ActiveCharacter, id: string, from: string, isOwn: (from: string) => boolean): boolean {
  const arrivals = arrivalsIn(active, id);
  let theirs = Infinity;
  let own = -Infinity;
  for (const arrival of arrivals) {
    if (arrival.from === from) {
      theirs = Math.min(theirs, arrival.level);
    }
    if (isOwn(arrival.from)) {
      own = Math.max(own, arrival.level);
    }
  }
  return theirs > own;
}

const picksOfShared = new WeakMap<ReadonlySet<string>, string[]>();

function picksIn(active: ActiveCharacter, key: string, shared: ReadonlySet<string> | undefined): string[] {
  if (!shared) {
    return active.character.choices[key]?.entries ?? [];
  }
  let picks = picksOfShared.get(shared);
  if (!picks) {
    picks = [...shared].flatMap((member) => active.character.choices[member]?.entries ?? []);
    picksOfShared.set(shared, picks);
  }
  return picks;
}

function takenElsewhere(
  active: ActiveCharacter,
  key: string,
  shared: ReadonlySet<string> | undefined,
  choice: PickChoice,
  rules: ChoiceRule[],
  { classId, until }: Leveled,
): string[] {
  const isInList = (from: string) => (shared ? shared.has(from) : from === key);
  const isElsewhereInList = (from: string) => !isInList(from);
  // Why: what the character gets after the level of the choice does not hold an option, as in a level-up at that level.
  // Before the level of the character nothing arrives later, so the levels are worked out only for an earlier choice.
  const isEarlier = until !== undefined && until < active.level;
  const isElsewhere = (id: string, from: string) =>
    !isInList(from) && (!isEarlier || arrivalFrom(active, id, from) <= until!);
  if (!choice.grantAs) {
    const types = exclusiveTypesOf(choice.from?.types ?? []);
    return shared
      ? remembered(heldFor, shared, `types ${types.join()}`, () => heldOfTypes(active, types, isElsewhereInList))
      : heldOfTypes(active, types, isElsewhereInList);
  }
  const picked = picksIn(active, key, shared);
  const isFixed = !isChangedAtRest(choice);
  const isOwn = (from: string) => !isElsewhereInList(from);
  const isExcused = (id: string, from: string) =>
    ((isFixed || !isChoiceKey(from)) && isGivenByChange(active, id, from)) ||
    mayTakeFromRole(active, from, choice.grantAs) ||
    comesLater(active, id, from, isOwn);
  const staysValid = (id: string, froms: readonly string[], counts: (id: string, from: string) => boolean) => {
    for (let index = 0; index < froms.length; index++) {
      if (counts(id, froms[index]!) && !isExcused(id, froms[index]!)) {
        return false;
      }
    }
    return true;
  };
  if (choice.grantAs === 'cantrip') {
    // Why: a class and a feat may teach the same cantrip. The SRD has too few cleric cantrips to forbid it.
    const counts = (id: string, from: string) =>
      isElsewhere(id, from) && isFromFeat(from, active) === isFromFeat(key, active);
    const held: string[] = [];
    for (const { entry, froms } of holdersOf(active.entries, ['cantrip'], classId)) {
      const { id } = entry;
      if (picked.includes(id) ? !staysValid(id, froms, counts) : froms.some((from) => counts(id, from))) {
        held.push(id);
      }
    }
    return held;
  }
  if (choice.grantAs === 'proficiency') {
    const isOtherProficiency = proficiencyElsewhere(active, key);
    return holdersOf(active.entries, ['proficiency'])
      .filter(({ entry, froms }) =>
        froms.some(
          (from) =>
            isElsewhere(entry.id, from) &&
            isOtherProficiency({ from, role: 'proficiency' }) &&
            !(picked.includes(entry.id) && comesLater(active, entry.id, from, isOwn)),
        ),
      )
      .map((holder) => holder.entry.id);
  }
  const drawsFromSpellbook = isFromSpellbook(rules);
  const roles = drawsFromSpellbook ? [choice.grantAs] : (exclusiveRoles[choice.grantAs] ?? []);
  const blocks = drawsFromSpellbook
    ? (from: string) => !isInList(from) && spellbookPickOf(active, from) !== undefined
    : isElsewhereInList;
  // Why: choices of one list at other levels share what is held, and only the level it is held from differs.
  const heldElsewhere = (): Held => {
    const ids: string[] = [];
    const levels: number[] = [];
    for (const holder of holdersOf(active.entries, roles, classId)) {
      const { id } = holder.entry;
      const isPicked = picked.includes(id);
      let from = Infinity;
      for (let index = 0; index < holder.froms.length && from !== -Infinity; index++) {
        const source = holder.froms[index]!;
        if (!isPicked && isInList(source)) {
          from = -Infinity;
        } else if (blocks(source) && (!isPicked || !isExcused(id, source))) {
          from = isEarlier ? Math.min(from, arrivalFrom(active, id, source)) : -Infinity;
        }
      }
      if (from !== Infinity) {
        ids.push(id);
        levels.push(from);
      }
    }
    return isEarlier ? { ids, from: levels } : { ids };
  };
  const heldBy = ({ ids, from }: Held) => (from ? ids.filter((_, index) => from[index]! <= until!) : ids);
  if (!shared) {
    return heldBy(heldElsewhere());
  }
  const place = `${roles.join()} ${choice.grantAs} ${isFixed} ${drawsFromSpellbook} ${isEarlier}`;
  const held = remembered(heldFromFor, shared, place, heldElsewhere);
  return isEarlier ? remembered(heldFor, shared, `${place} ${until}`, () => heldBy(held)) : held.ids;
}

function exclusiveTypesOf(types: readonly string[]): string[] {
  const found: string[] = [];
  for (let index = 0; index < types.length; index++) {
    if (exclusiveTypes.includes(types[index]!)) {
      found.push(types[index]!);
    }
  }
  return found;
}

function heldOfTypes(
  active: ActiveCharacter,
  types: readonly string[],
  isElsewhere: (from: string) => boolean,
): string[] {
  const held: string[] = [];
  const found = entriesOfTypes(active.entries, types);
  for (let index = 0; index < found.length; index++) {
    const { entry, sources } = found[index]!;
    if (!isRepeatable(entry) && hasSourceElsewhere(sources, isElsewhere)) {
      held.push(entry.id);
    }
  }
  return held;
}

function hasSourceElsewhere(sources: readonly EntryOrigin[], isElsewhere: (from: string) => boolean): boolean {
  for (let index = 0; index < sources.length; index++) {
    if (isElsewhere(sources[index]!.from)) {
      return true;
    }
  }
  return false;
}

const requiredOf: Known<string[]> = new WeakMap();
const spellLevelTagsOf: Known<string[] | undefined> = new WeakMap();

export function requiredRoles(rules: ChoiceRule[]): string[] {
  const roles: string[] = [];
  for (let index = 0; index < rules.length; index++) {
    const { fromRole, requiresRole } = rules[index]!;
    const role = fromRole ?? requiresRole;
    if (role !== undefined) {
      roles.push(role);
    }
  }
  return roles;
}

function requiredIds(
  active: ActiveCharacter,
  rules: ChoiceRule[],
  roles: string[],
  leveled: Leveled,
): string[] | undefined {
  if (roles.length === 0) {
    return undefined;
  }
  const rolls = rules.flatMap(({ requiresRoll }) => requiresRoll ?? []);
  const minRange = Math.max(0, ...rules.map(({ minRangeFeet }) => minRangeFeet ?? 0));
  const { classId, until } = leveled;
  return remembered(requiredOf, active, [roles, rolls, minRange, classId, until].join(' '), () =>
    heldWithRole(active, roles, leveled).filter((id) => {
      const { entry } = entriesById(active.entries).get(id)!;
      return (
        (minRange === 0 || (factsOfEntry(entry).rangeFeet ?? 0) >= minRange) &&
        (rolls.length === 0 || fitsRolls(factsOfEntry(entry), rolls))
      );
    }),
  );
}

const originsOfSpells: readonly string[] = ['class', 'feat', 'species', 'background'];
const givenSpells: Known<string[]> = new WeakMap();
const nothingGiven: { given: string[]; otherTags: string[] } = { given: [], otherTags: [] };

const slugsOfClasses = new WeakMap<ActiveCharacter, string[]>();

function classSlugs(active: ActiveCharacter): string[] {
  const known = slugsOfClasses.get(active);
  const slugs = known ?? distinctClasses(active.classByLevel).map(({ id }) => id.slice(id.lastIndexOf(':') + 1));
  slugsOfClasses.set(active, slugs);
  return slugs;
}

// Why: a spell that a feature of a class gives counts as a spell of that class, also without its tag.
function spellsGivenByClass(
  active: ActiveCharacter,
  rules: ChoiceRule[],
  { types, tags = [], ids }: EntryFilter,
): { given: string[]; otherTags: string[] } {
  const role = ids || !types?.includes('spell') ? undefined : rules.find(({ requiresRole }) => requiresRole)?.requiresRole;
  const slug = role === undefined ? undefined : classSlugs(active).find((name) => tags.includes(name));
  if (role === undefined || slug === undefined) {
    return nothingGiven;
  }
  const otherTags = tags.filter((tag) => tag !== slug);
  const isOfClass = (source: EntryOrigin) =>
    source.role === role &&
    ownerWhere(source, active, ({ entry }) => originsOfSpells.includes(entry.type))?.entry.id.endsWith(`:${slug}`) === true;
  const given = remembered(givenSpells, active, `${role} ${slug} ${otherTags.join()}`, () =>
    holdersOf(active.entries, [role])
      .filter(({ entry }) => !entry.tags?.includes(slug) && fitsFilter(entry, { types, tags: otherTags }))
      .filter(({ entry }) => entriesById(active.entries).get(entry.id)!.sources.some(isOfClass))
      .map((holder) => holder.entry.id),
  );
  return { given, otherTags };
}

function leveledOf(active: ActiveCharacter, id: string): Leveled {
  return entriesById(active.entries).get(id) ?? active;
}

const spellLevels = Array.from({ length: 9 }, (_, index) => `level-${index + 1}`);

const castersOfActive = new WeakMap<ActiveCharacter, ActiveEntry[]>();

function castersOf(active: ActiveCharacter): ActiveEntry[] {
  let casters = castersOfActive.get(active);
  if (!casters) {
    casters = active.entries.filter(
      (found) =>
        !found.page &&
        !!found.entry.progression &&
        progressionValue(found.entry, found.level, 'maxSpellLevel') !== undefined,
    );
    castersOfActive.set(active, casters);
  }
  return casters;
}

function spellLevelTags(active: ActiveCharacter, owner: Entry, leveled: Leveled): string[] | undefined {
  const { level, classId, until } = leveled;
  return remembered(spellLevelTagsOf, active, `${owner.id} ${classId} ${until}`, () => {
    let highest = progressionValue(owner, level, 'maxSpellLevel');
    if (highest === undefined) {
      highest = 0;
      for (const found of castersOf(active)) {
        if (classId === undefined || found.classId === classId) {
          const at = until === undefined ? found : leveledAt(active.classByLevel, found, until);
          highest = Math.max(highest, progressionValue(found.entry, at.level, 'maxSpellLevel') ?? 0);
        }
      }
    }
    // Why: a choice from before the first spell slots has no limit of its own, so the one of today counts.
    if (highest === 0 && until !== undefined) {
      return spellLevelTags(active, owner, leveledOf(active, owner.id));
    }
    return highest > 0 ? spellLevels.slice(0, highest) : undefined;
  });
}

// Why: the choice of an entry that is not picked yet has no list, so an entry of a content pack that fits can be missing.
// Only what the character has to hold is known without one.
function mayFitUnlisted(active: ActiveCharacter, entry: Entry, key: string, { id, from }: PickChoice): boolean {
  const hasToHold = rulesOf(entry, id).some(({ requiresRole }) => requiresRole !== undefined);
  return !!from && !from.ids && !active.offered?.[key] && !hasToHold;
}

const freePicksOf: Known<number> = new WeakMap();

function freePicks(active: ActiveCharacter, entry: Entry, choice: Choice, giver: Leveled): number {
  if (choice.type !== 'pick' || choice.optional) {
    return Infinity;
  }
  const key = choiceKey(entry.id, choice.id);
  if (mayFitUnlisted(active, entry, key, choice)) {
    return Infinity;
  }
  const leveled = entriesById(active.entries).get(entry.id) ?? giver;
  // Why: several choices offer the same entry, and the engine pays for each count.
  return remembered(freePicksOf, active, `${key} ${leveled.level} ${leveled.classId} ${leveled.until}`, () => {
    const { isBlocked, countFree } = narrowedFilter(active, entry, key, choice, leveled);
    return isBlocked ? 0 : countFree();
  });
}

/** How often the character can have an entry, by what the choices of the entry leave to pick. */
export function possibleTimes(active: ActiveCharacter, key: string, choice: Choice, entry: Entry): number {
  const giver = requiredLevel(active, leveledOf(active, ownerOf({ from: key })), choice);
  return Math.min(
    ...(entry.choices ?? []).map((asked) => {
      const { min } = countRange(asked.type === 'pick' ? asked.count : 1);
      return Math.floor(freePicks(active, entry, asked, giver) / Math.max(1, min));
    }),
  );
}

// Why: an entry such as an invocation that improves a cantrip is of no use while its own choice has nothing to pick.
function pickLack(active: ActiveCharacter, id: string, giver: Leveled, pickKey?: string): PickLack | undefined {
  const entry = active.find(id);
  const isHeld = entriesById(active.entries).has(id);
  if (!entry || (isHeld && pickKey === undefined && !isRepeatable(entry))) {
    return undefined;
  }
  const held = isRepeatable(entry) ? entriesById(active.entries).get(id) : undefined;
  const times = held ? timesOf(held) + (pickKey === undefined ? 1 : 0) : 1;
  for (const choice of entry.choices ?? []) {
    const free = freePicks(active, entry, choice, giver);
    if (free === 0) {
      return isOfSpells(choice) ? 'no-spell' : 'nothing';
    }
    if (choice.type === 'pick' && times > 1 && free < times * countRange(choice.count).min) {
      return 'all-used';
    }
  }
  return undefined;
}

function idsInBoth(left: string[] | undefined, right: string[] | undefined): string[] | undefined {
  return left && right ? left.filter((id) => right.includes(id)) : (left ?? right);
}

function isOwnChoice(active: ActiveCharacter, key: string, choice: Choice): (from: string) => boolean {
  const list = listOf(choice);
  const members = list === undefined ? [] : listMembers(active, list);
  return (from) => from === key || members.some((member) => member.key === from);
}

const noIds: ReadonlySet<string> = new Set();

type Locking = { isOwn: (from: string) => boolean; lacked: ReadonlySet<string> };

function lockingOf(
  active: ActiveCharacter,
  key: string,
  choice: Choice,
  rules: ChoiceRule[],
  { classId, until }: Leveled,
): Locking {
  const isOwn = isOwnChoice(active, key, choice);
  const role = rules.find((rule) => rule.lacksRole !== undefined)?.lacksRole;
  return { isOwn, lacked: role === undefined ? noIds : new Set(lackedIds(active, role, isOwn, classId, until)) };
}

type Locked = { locks: Lock[]; isAllLocked: boolean; isBlockedOnlyInStep?: boolean; countFree?: () => number };

const unlocked: Locked = { locks: [], isAllLocked: false };

const locksOfActive: Known<Lock[]> = new WeakMap();

// Why: a picked entry lacks something only when its own choice does, not when it could not be picked once more.
function withLackOfPicked(active: ActiveCharacter, key: string, locks: Lock[], context: LockContext): Lock[] {
  const picks = picksIn(active, key, undefined);
  const picked: string[] = [];
  for (let index = 0; index < picks.length; index++) {
    if (prerequisiteNoteOf(active.find(picks[index]!))) {
      picked.push(picks[index]!);
    }
  }
  if (picked.length === 0) {
    return locks;
  }
  const ofOthers = locks
    .map((lock) => (lock.rule === 'pickLack' ? { ...lock, ids: lock.ids.filter((id) => !picked.includes(id)) } : lock))
    .filter(({ ids }) => ids.length > 0);
  const own = { ...context, pickLack: (id: string) => pickLack(active, id, context.prerequisiteLevel, key) };
  return ofOthers.concat(locksOf([], picked, own).filter(({ rule }) => rule === 'pickLack'));
}

function timesHeld(active: ActiveCharacter, id: string, role: string, { classId }: Leveled): number {
  return fromsById(active.entries, exclusiveRoles[role] ?? [role], classId).get(id)?.length ?? 0;
}

function lockedOptions(
  active: ActiveCharacter,
  key: string,
  options: readonly ChoiceOption[],
  rules: ChoiceRule[],
  lacked: ReadonlySet<string>,
  leveled: Leveled,
): Locked {
  const lacksRole = rules.find((rule) => rule.lacksRole !== undefined)?.lacksRole;
  const chosen = selectedIds(active.character.choices[key]);
  const givesLacked = ({ id, grants = [] }: ChoiceOption) =>
    grants.some(
      (grant) =>
        grant.type === 'entry' &&
        lacked.has(grant.entry) &&
        // Why: the entry that a chosen option gives is there because of that option.
        !(chosen.includes(id) && timesHeld(active, grant.entry, lacksRole!, leveled) === 1),
    );
  const ids = options.filter(givesLacked).map(({ id }) => id);
  return {
    locks: ids.length > 0 ? [{ rule: 'lacksRole', ids, reason: takenReason(lacksRole ?? '') }] : [],
    isAllLocked: ids.length === options.length,
    isBlockedOnlyInStep: true,
    countFree: () => options.length - ids.length,
  };
}

function locked(
  active: ActiveCharacter,
  owner: Entry,
  key: string,
  choice: PickChoice,
  ownRules: ChoiceRule[],
  filter: EntryFilter,
  { isOwn, lacked }: Locking,
  hidden: string[],
  leveled: Leveled,
  given: readonly string[] = [],
): Locked {
  const rules = limitedRules(active, choice, ownRules);
  const prerequisiteLevel = requiredLevel(active, leveled, choice);
  const { level, until } = prerequisiteLevel;
  const isStrict = isOfFeats(choice) || until !== undefined;
  const owned = () => (isStrict ? ownedForPrerequisites(active, prerequisiteLevel, key) : ownedOf(active, level));
  const context: LockContext = {
    active,
    prerequisiteLevel,
    ownerLevel: leveled,
    type: filter.types?.length === 1 ? filter.types[0] : undefined,
    isSourced: requiredRoles(rules).length > 0,
    isOwn,
    spellLevelTags: () => spellLevelTags(active, owner, leveled),
    owned,
    pickLack: (id: string) => pickLack(active, id, prerequisiteLevel),
  };
  if (choice.options) {
    return lockedOptions(active, key, choice.options, rules, lacked, leveled);
  }
  const { exceptIds: _, ...whole } = filter;
  const ofPacks = addedIds(whole, active.offered?.[key]);
  const added = withGiven(ofPacks, given);
  const place = JSON.stringify(
    (locksOptions(rules)
      ? [owner.id, listOf(choice) ?? key, whole, lockValues(rules)]
      : [whole, prerequisiteLevel.classId]
    ).concat(isStrict ? [until, scoresOf(owned())] : [], added),
  );
  const candidates = candidatesOf(active, rules, whole, leveled.classId, added);
  const ofCandidates = remembered(locksOfActive, active, place, () => locksOf(rules, candidates, context));
  const picked = picksIn(active, key, undefined);
  // Why: the list follows the answered filter, which leaves out what is taken, and a stored character has no lists.
  const named = lacked.size > 0 ? picked.concat([...lacked].filter((id) => !picked.includes(id))) : picked;
  const extras = extraIds(active, named, candidates, whole);
  const ofAll = extras.length > 0 ? ofCandidates.concat(locksOf(rules, extras, context)) : ofCandidates;
  const locks = withLackOfPicked(active, key, ofAll, context);
  const ofRules = blockingLocks(ofAll);
  const isAllLocked = ofRules.length > 0 && isLeftNoneBy(ofRules, hidden, candidates, extras);
  const always = isAllLocked ? ofAll.filter(({ rule }) => rulesOfEveryCharacter.includes(rule)) : [];
  return {
    locks,
    isAllLocked,
    isBlockedOnlyInStep: isAllLocked && !(always.length > 0 && isLeftNoneBy(always, hidden, candidates, extras)),
    // Why: the app sends no list for a choice of an unpicked entry, so only what has to be held can be counted.
    countFree: () => {
      if (!rules.some(({ requiresRole }) => requiresRole !== undefined)) {
        return Infinity;
      }
      const unavailable = new Set(ofRules.flatMap(({ ids }) => ids).concat(hidden));
      return candidates.filter((id) => !unavailable.has(id)).length;
    },
  };
}

function extraIds(
  active: ActiveCharacter,
  named: readonly string[],
  candidates: readonly string[],
  whole: EntryFilter,
): string[] {
  const extras: string[] = [];
  for (let index = 0; index < named.length; index++) {
    const id = named[index]!;
    // Why: a set of the candidates costs the engine more than it saves, because a choice has few picks.
    const entry = candidates.includes(id) ? null : active.find(id);
    if (entry && fitsFilter(entry, whole)) {
      extras.push(id);
    }
  }
  return extras;
}

// Why: a later step can still meet a prerequisite, such as a cantrip, so prerequisites alone never block a choice.
function blockingLocks(locks: readonly Lock[]): Lock[] {
  const blocking: Lock[] = [];
  for (let index = 0; index < locks.length; index++) {
    const { rule } = locks[index]!;
    if (rule !== 'prerequisites' && rule !== 'pickLack') {
      blocking.push(locks[index]!);
    }
  }
  return blocking;
}

function isLeftNoneBy(
  some: readonly Lock[],
  hidden: readonly string[],
  candidates: readonly string[],
  extras: readonly string[],
): boolean {
  const unavailable = new Set(some.flatMap(({ ids }) => ids).concat(hidden));
  return candidates.every((id) => unavailable.has(id)) && extras.every((id) => unavailable.has(id));
}

function namedIds(
  active: ActiveCharacter,
  key: string,
  rules: ChoiceRule[],
  from: EntryFilter,
  { classId }: Leveled,
): string[] {
  const ids = [...candidatesOf(active, rules, from, classId, addedIds(from, active.offered?.[key]))];
  for (const id of picksIn(active, key, undefined)) {
    const entry = ids.includes(id) ? null : active.find(id);
    if (entry && fitsFilter(entry, from)) {
      ids.push(id);
    }
  }
  return ids;
}

function withGiven<Ids extends readonly string[]>(ids: Ids, given: readonly string[]): Ids | string[] {
  return given.length > 0 ? ids.concat(given) : ids;
}

function narrowedFilter(
  active: ActiveCharacter,
  owner: Entry,
  key: string,
  choice: PickChoice,
  leveled: Leveled,
  shared?: ReadonlySet<string>,
): {
  from: EntryFilter;
  isBlocked: boolean;
  isBlockedOnlyInStep: boolean;
  locks: Lock[];
  countFree: () => number;
} & Required<
  Pick<OfferedChoice, 'isTaken' | 'taken' | 'wholeFilter' | 'fromRoles'>
> {
  const from = choice.from ?? {};
  const types = from.types ?? [];
  const rules = rulesOf(owner, choice.id);
  const held = takenElsewhere(active, key, shared, choice, rules, leveled);
  const keepsSkills = choice.grantAs === 'proficiency' && rules.some(({ ifAlready }) => ifAlready);
  const elsewhere = keepsSkills
    ? held.filter((id) => !id.includes(':skill:') || isExpertElsewhere(active, id, key))
    : held;
  const doubles = withoutIds(refusedDoubles(active, { key, choice }, shared), elsewhere);
  const others = types.includes('language') ? doubles.concat(ruleEntryIds.common) : doubles;
  const locking = locksOptions(rules) || isRestrictable(types) ? lockingOf(active, key, choice, rules, leveled) : undefined;
  const all = others.length > 0 ? elsewhere.concat(others) : elsewhere;
  const taken = locking && locking.lacked.size > 0 ? all.filter((id) => !locking.lacked.has(id)) : all;
  const isWeapon = types.length === 1 && types[0] === 'weapon';
  const fromRoles = requiredRoles(rules);
  const isLockedByRole = isLockedByRoleOf(rules);
  const { given, otherTags } = isLockedByRole ? spellsGivenByClass(active, rules, from) : nothingGiven;
  const withRole = isWeapon ? undefined : requiredIds(active, rules, fromRoles, leveled);
  const required =
    given.length > 0 ? withRole?.filter((id) => given.includes(id) || fitsFilter(active.find(id)!, from)) : withRole;
  const ids = idsInBoth(from.ids, required);
  // Why: the first request of the app has no list for a choice of a picked entry. It asks again with the lists of the filters
  // that this answer gives, so ids without those of a content pack would hide its entries for good.
  const isListPending = active.offered !== undefined && active.offered[key] === undefined;
  const namesIds = isLockedByRole && !from.ids && !isWeapon && !isListPending;
  const offeredIds = namesIds
    ? withGiven(namedIds(active, key, rules, from, leveled), given)
    : isLockedByRole
      ? from.ids
      : ids;
  const mayBeLanguage = types.length === 0 || types.includes('language');
  const left = offeredIds && leftIds(active, offeredIds, taken, mayBeLanguage);
  const levels = isOfLeveledSpells(choice) ? spellLevelTags(active, owner, leveled) : undefined;
  const tagged = types.length === 1 && types[0] === 'language' ? pickableLanguages.anyTags : undefined;
  const anyTags = levels ?? from.anyTags ?? tagged;

  const open = namesIds && given.length > 0 ? { ...from, tags: otherTags } : from;
  const wholeFilter = filterWith(open, anyTags, ids);
  const offeredFilter = offeredIds === ids ? wholeFilter : filterWith(open, anyTags, offeredIds);
  const lockedFilter = namesIds ? { ...offeredFilter, tags: from.tags, ids: undefined } : offeredFilter;
  const { locks, isAllLocked, isBlockedOnlyInStep, countFree } = locking
    ? locked(active, owner, key, choice, rules, lockedFilter, locking, taken, leveled, given)
    : unlocked;
  const isNoneLeft = left?.length === 0;
  return {
    locks,
    wholeFilter,
    fromRoles,
    taken,
    isTaken: (id) => {
      const entry = taken.includes(id) ? active.find(id) : null;
      return !!entry && fitsFilter(entry, wholeFilter);
    },
    from: left
      ? { ...offeredFilter, ids: left }
      : taken.length > 0
        ? { ...offeredFilter, exceptIds: taken }
        : offeredFilter,
    isBlocked: isNoneLeft || isAllLocked,
    isBlockedOnlyInStep: !isNoneLeft && !!isBlockedOnlyInStep,
    countFree: countFree ?? (() => left?.length ?? Infinity),
  };
}

// Why: functions of their own and loops without callbacks, because every choice of a step comes to narrowedFilter, and
// the engine pays for each callback that a call makes, also for one that it never calls.
function isExpertElsewhere(active: ActiveCharacter, id: string, key: string): boolean {
  return (
    entriesById(active.entries)
      .get(id)
      ?.sources.some(({ from, role }) => role === 'expertise' && from !== key) === true
  );
}

function withoutIds(ids: string[], others: readonly string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < ids.length; index++) {
    if (!others.includes(ids[index]!)) {
      kept.push(ids[index]!);
    }
  }
  return kept;
}

function isLockedByRoleOf(rules: readonly ChoiceRule[]): boolean {
  for (let index = 0; index < rules.length; index++) {
    const { requiresRole } = rules[index]!;
    if (requiresRole !== undefined && !isSourceRole(requiresRole)) {
      return true;
    }
  }
  return false;
}

function leftIds(
  active: ActiveCharacter,
  ids: readonly string[],
  taken: readonly string[],
  mayBeLanguage: boolean,
): string[] {
  const left: string[] = [];
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index]!;
    if (!taken.includes(id) && !(mayBeLanguage && isUnpickableId(active, id))) {
      left.push(id);
    }
  }
  return left;
}

function isUnpickableId(active: ActiveCharacter, id: string): boolean {
  const entry = active.find(id);
  return !!entry && isUnpickableLanguage(entry);
}

function filterWith(filter: EntryFilter, anyTags: string[] | undefined, ids: string[] | undefined): EntryFilter {
  if (!anyTags && !ids) {
    return filter;
  }
  const narrowed = { ...filter };
  if (anyTags) {
    narrowed.anyTags = anyTags;
  }
  if (ids) {
    narrowed.ids = ids;
  }
  return narrowed;
}

function isOfSpells(choice: Choice): boolean {
  return choice.type === 'pick' && !!choice.from?.types?.includes('spell');
}

export function isOfLeveledSpells(choice: Choice): boolean {
  return choice.type === 'pick' && !!choice.from?.tags?.includes('leveled');
}

function isMasteryPick(choice: Choice): choice is PickChoice {
  return choice.type === 'pick' && choice.grantAs === 'mastery';
}

function labelWithClass(active: ActiveCharacter, choice: Choice, { classId }: Leveled): LocalizedText {
  const label = choiceLabel(choice);
  const className = classId !== undefined ? active.find(classId)?.name : undefined;
  const names = className ? [className.en, className.de] : [];
  // Why: the label of an app that already translated it can be in another language than the first name.
  const isNamed = names.some((name) => name && (label.en.includes(name) || label.de?.includes(name)));
  return className && !isNamed
    ? { en: `${label.en} (${className.en})`, de: `${label.de ?? label.en} (${className.de ?? className.en})` }
    : label;
}

function labelOf(active: ActiveCharacter, choice: Choice, found: ActiveEntry): LocalizedText {
  const { choices } = found;
  const label = labelWithClass(active, choice, found);
  if (!isMasteryPick(choice)) {
    return label;
  }
  const level = /-(\d+)$/.exec(choice.id)?.[1];
  const isOneOfSeveral = choices.filter((found) => isMasteryPick(found.choice)).length > 1;
  if (!level || !isOneOfSeveral) {
    return label;
  }
  const namesTheList =
    listOf(choice) !== undefined && choices.find((found) => listOf(found.choice) === listOf(choice))?.choice === choice;
  if (namesTheList) {
    return label;
  }
  return { en: `${label.en} (Level ${level})`, ...(label.de ? { de: `${label.de} (Stufe ${level})` } : {}) };
}

// Why: a pick without a list is a pencil of its own, so a class would get one for every level.
export function isClassSpellsWithoutList(choice: PickChoice, { type }: Entry): boolean {
  return (type === 'class' || type === 'subclass') && isOfSpells(choice) && !choice.list;
}

const changesOfList: Known<ChoiceChange[]> = new WeakMap();

export function changesAtRest(active: ActiveCharacter, choice: Choice, entry: Entry): Pick<PickChoice, 'changes'> {
  if (choice.type !== 'pick' || choice.changes || choice.changeAt) {
    return {};
  }
  const rules = rulesOf(entry, choice.id);
  if (isClassSpellsWithoutList(choice, entry)) {
    const atLevel = levelChangesFor(rules);
    return atLevel.length > 0 ? { changes: atLevel } : {};
  }
  const list = choice.list;
  if (rules.length === 0 && (list === undefined || !listChanges(active).some(({ change }) => change.list === list))) {
    return {};
  }
  const calculate = () => {
    const rested = changesFor(
      rules,
      list === undefined ? [] : listChanges(active).filter(({ change }) => change.list === list),
    );
    const levelled = levelChangesFor(rules);
    return levelled.length > 0 ? rested.concat(levelled) : rested;
  };
  const changes =
    list === undefined ? calculate() : remembered(changesOfList, active, `${list} ${changeValues(rules)}`, calculate);
  return changes.length > 0 ? { changes } : {};
}

// Why: what replaces a pick of a list can come from where the newest choice of the list picks, such as Magical Secrets.
function replacementsOf(active: ActiveCharacter, choice: PickChoice, entry: Entry): PickChoice {
  const list = choice.list;
  if (list === undefined || !choice.from || !levelRuleOf(rulesOf(entry, choice.id))) {
    return choice;
  }
  const newest = listMembers(active, list).at(-1)?.choice;
  return newest?.type === 'pick' && newest.from ? { ...choice, from: newest.from } : choice;
}

export function located(active: ActiveCharacter, found: ActiveEntry, open: OpenChoice): LocatedChoice {
  const { type } = found.entry;
  if (type !== 'feat') {
    const root = rootEntry(active, found.sources[0]!.root);
    return { found, key: open.key, choice: open.choice, step: stepOfChoice(open.choice, type, root?.type) };
  }
  const { entry, sources } = found;
  const { key, choice } = open;
  const stepOf = ({ root }: EntryOrigin) => stepOfChoice(choice, type, rootEntry(active, root)?.type);
  // Why: the picks of all times are one choice, and the player reaches the last of their steps with all of them.
  const isForAll = choice.type === 'pick' && sources.length > 1 && isRepeatable(entry);
  const source = isForAll
    ? sourcesOfChoice(found, key).reduce((last, next) =>
        choiceSteps.indexOf(stepOf(next)) > choiceSteps.indexOf(stepOf(last)) ? next : last,
      )
    : pickOfChoice(found, key, active.repeated);
  return { found, key, choice, step: stepOf(source), pickedIn: source.from };
}

// Why: a spell that was added to the spell book is no new one for a pick, but the same one picked before stays.
function copiedPicks(character: CharacterDraft, key: string, choice: Choice): string[] {
  if (!character.additions || choice.type !== 'pick' || choice.grantAs !== 'spellbook') {
    return [];
  }
  const copied = copiedSpellIds(character);
  return selectedIds(character.choices[key]).filter((id) => copied.has(id));
}

// Why: the picks of each time in one choice have a key of their own, and the SRD asks for another one each time.
function locksOfTaken(active: ActiveCharacter, found: ActiveEntry, place: OpenChoice): Lock[] {
  const ids = copiedPicks(active.character, place.key, place.choice);
  // Why: a loop without a callback, because the engine pays for each call and a class has dozens of choices.
  for (let index = 0; index < found.choices.length; index++) {
    const open = found.choices[index]!;
    if (open.choice.id === place.choice.id && open.key !== place.key && open.choice.type === 'pick') {
      ids.push(...selectedIds(active.character.choices[open.key]));
    }
  }
  return ids.length > 0 ? [{ rule: 'lacksRole', ids: [...new Set(ids)], reason: lockReasons.taken }] : [];
}

function offerOf(
  active: ActiveCharacter,
  place: LocatedChoice,
  keys?: ReadonlySet<string>,
): OfferedChoice {
  const { found, key, step, choice, until } = place;
  const { entry } = found;
  const leveled = until === undefined ? found : leveledAt(active.classByLevel, found, until);
  const ofTaken = locksOfTaken(active, found, place);
  const labelled = { ...choice, label: labelOf(active, choice, found) };
  const { changes } = changesAtRest(active, choice, entry);
  // Why: changed in place, because the engine pays for every copy of an object.
  if (labelled.type === 'pick' && changes) {
    labelled.changes = changes;
  }
  const maxScore = maxScoreOf(entry);
  if (labelled.type !== 'pick' || !labelled.from) {
    const scoreCap = maxScore === undefined ? {} : { maxScore };
    const rules = labelled.type === 'pick' ? rulesOf(entry, choice.id) : [];
    const { locks, isAllLocked, isBlockedOnlyInStep } =
      labelled.type === 'pick' && locksOptions(rules)
        ? locked(active, entry, key, labelled, rules, {}, lockingOf(active, key, labelled, rules, found), [], leveled)
        : unlocked;
    const allLocks = locks.concat(ofTaken);
    const offer = { key, step, choice: labelled, isBlocked: isAllLocked, isBlockedOnlyInStep, locks: allLocks, ...scoreCap };
    return withPlace(offer, place);
  }
  const widened = replacementsOf(active, labelled, entry);
  const narrowed = narrowedFilter(active, entry, key, widened, leveled, keys);
  const { from, wholeFilter, fromRoles, isBlocked, isBlockedOnlyInStep, isTaken, taken, locks } = narrowed;
  labelled.from = from;
  // Why: a further class can come without the proficiencies that its features build on. They then give nothing.
  if (isBlocked && distinctClasses(active.classByLevel).length > 1) {
    labelled.optional = true;
  }
  const offer = {
    key,
    step,
    choice: labelled,
    wholeFilter,
    fromRoles,
    isBlocked,
    isBlockedOnlyInStep,
    isTaken,
    taken,
    locks: locks.concat(ofTaken),
  };
  return withPlace(offer, place);
}

const applicableOf = new WeakMap<ActiveCharacter, (OpenChoice & { found: ActiveEntry })[]>();

export function applicableChoices(active: ActiveCharacter): (OpenChoice & { found: ActiveEntry })[] {
  let applicable = applicableOf.get(active);
  if (!applicable) {
    applicable = withMetRules(active);
    applicableOf.set(active, applicable);
  }
  return applicable;
}

function meetsRules(active: ActiveCharacter, found: ActiveEntry, rules: readonly ChoiceRule[]): boolean {
  for (let index = 0; index < rules.length; index++) {
    const { onlyIf } = rules[index]!;
    if (onlyIf && !meetsPrerequisite(onlyIf, ownedOf(active, found.level))) {
      return false;
    }
  }
  return true;
}

function hasOnlyIf(rules: readonly ChoiceRule[]): boolean {
  for (let index = 0; index < rules.length; index++) {
    if (rules[index]!.onlyIf) {
      return true;
    }
  }
  return false;
}

/**
 * The stored picks of choices that the character no longer meets the rules of, so that no step offers them.
 * A choice is judged without its own pick, which `withoutPick` traces.
 */
export function closedChoiceKeys(active: ActiveCharacter, withoutPick: (key: string) => ActiveCharacter): string[] {
  const closed: string[] = [];
  for (let at = 0; at < active.entries.length; at++) {
    const found = active.entries[at]!;
    if (
      found.choices.length === 0 ||
      !hasOnlyIf((found.entry.data as { choiceRules?: ChoiceRule[] } | undefined)?.choiceRules ?? [])
    ) {
      continue;
    }
    for (let index = 0; index < found.choices.length; index++) {
      const { key, choice } = found.choices[index]!;
      const rules = rulesOf(found.entry, choice.id);
      if (!active.character.choices[key] || !hasOnlyIf(rules)) {
        continue;
      }
      if (!meetsRules(active, found, rules) || !metWithoutPick(withoutPick(key), key, rules)) {
        closed.push(key);
      }
    }
  }
  return closed;
}

function metWithoutPick(other: ActiveCharacter, key: string, rules: readonly ChoiceRule[]): boolean {
  const owner = other.entries.find(({ choices }) => choices.some((open) => open.key === key));
  return !owner || meetsRules(other, owner, rules);
}

function withMetRules(active: ActiveCharacter): (OpenChoice & { found: ActiveEntry })[] {
  const met: (OpenChoice & { found: ActiveEntry })[] = [];
  for (const found of active.entries) {
    for (let index = 0; index < found.choices.length; index++) {
      const { key, choice } = found.choices[index]!;
      if (!active.linkedKeys.has(key) && meetsRules(active, found, rulesOf(found.entry, choice.id))) {
        met.push({ found, key, choice });
      }
    }
  }
  return met;
}

function afterTheirPicks(offers: readonly LocatedChoice[], isShownTogether: SharedStep): LocatedChoice[] {
  const byKey = new Map(offers.map((offer) => [offer.key, offer]));
  if (!offers.some(({ pickedIn }) => pickedIn !== undefined && byKey.has(pickedIn))) {
    return [...offers];
  }
  const below = new Map<string, LocatedChoice[]>();
  const tops: LocatedChoice[] = [];
  for (const offer of offers) {
    const pick = byKey.get(offer.pickedIn ?? '');
    if (pick && isShownTogether(pick, offer)) {
      below.set(pick.key, [...(below.get(pick.key) ?? []), offer]);
    } else {
      tops.push(offer);
    }
  }
  const placed = new Set<LocatedChoice>();
  const place = (offer: LocatedChoice): LocatedChoice[] => {
    if (placed.has(offer)) {
      return [];
    }
    placed.add(offer);
    return [offer, ...(below.get(offer.key) ?? []).flatMap(place)];
  };
  const belowTops = tops.flatMap(place);
  const pickingEachOther = offers.flatMap(place);
  return [...belowTops, ...pickingEachOther];
}

/** Makes the offers of a step. `sharedBy` gives the keys of the choices that are one field with a choice. */
export function offersOfLists(
  active: ActiveCharacter,
  sharedBy: (place: LocatedChoice) => ReadonlySet<string> | undefined,
): (place: LocatedChoice) => OfferedChoice {
  const made = new Map<string, OfferedChoice>();
  return (place) => {
    const { found, choice } = place;
    const shared = sharedBy(place);
    const list = listOf(choice);
    const rules = rulesOf(found.entry, choice.id);
    // Why: what restricts an option, such as the prerequisites of a feat, can depend on the picks of this one choice.
    const isOwn = locksOptions(rules) || (choice.type === 'pick' && isRestrictable(choice.from?.types ?? []));
    if (choice.type !== 'pick' || !shared || isOwn || locksOfTaken(active, found, place).length > 0) {
      return offerOf(active, place, shared);
    }
    // Why: the choices of a list mostly differ only in their level, and the engine pays for each filter.
    const { grantAs, optional: isOptional, changes: ownChanges, changeAt } = choice;
    const ofRules = rules.map((rule) => ({ ...rule, choice: undefined }));
    const alike = JSON.stringify([
      place.step,
      list,
      found.entry.id,
      grantAs,
      isOptional,
      ownChanges,
      changeAt,
      choice.from,
      ofRules,
      place.maxSpellLevel,
    ]);
    const same = made.get(alike);
    if (!same || same.choice.type !== 'pick') {
      const offer = offerOf(active, place, shared);
      made.set(alike, offer);
      return offer;
    }
    const { changes, from, optional } = same.choice;
    const asked = { ...choice, label: labelOf(active, choice, found) };
    if (changes) {
      asked.changes = changes;
    }
    if (from) {
      asked.from = from;
    }
    if (optional) {
      asked.optional = optional;
    }
    return withPlace({ ...same, choice: asked }, place);
  };
}

function withPlace(offer: OfferedChoice, { key, step, pickedIn, until, maxSpellLevel }: LocatedChoice): OfferedChoice {
  offer.key = key;
  offer.step = step;
  offer.pickedIn = pickedIn;
  offer.until = until;
  offer.maxSpellLevel = maxSpellLevel;
  return offer;
}

function atOwnLevel(active: ActiveCharacter, place: LocatedChoice): LocatedChoice {
  const { found, key, choice } = place;
  const until = ownLevelOf(active, found, { key, choice });
  // Why: changed in place, because the engine pays for a second copy of every choice.
  place.until = until;
  if (isOfLeveledSpells(choice)) {
    const leveled = until === undefined ? found : leveledAt(active.classByLevel, found, until);
    place.maxSpellLevel = spellLevelTags(active, found.entry, leveled)?.length;
  }
  return place;
}

function sharedKeys(offers: readonly LocatedChoice[]): (offer: LocatedChoice) => ReadonlySet<string> | undefined {
  const placeOf = ({ choice, step, maxSpellLevel }: LocatedChoice) => `${step} ${listOf(choice)} ${maxSpellLevel}`;
  const shared = new Map<string, Set<string>>();
  const sharedOf = new Map<LocatedChoice, Set<string>>();
  for (const offer of offers) {
    if (listOf(offer.choice) !== undefined) {
      const place = placeOf(offer);
      const keys = shared.get(place) ?? new Set();
      shared.set(place, keys.add(offer.key));
      sharedOf.set(offer, keys);
    }
  }
  return (offer) => sharedOf.get(offer);
}

export function offeredChoices(
  active: ActiveCharacter,
  {
    isInStep = () => true,
    isShownTogether = (pick, offer) => pick.step === offer.step,
    isOpen = () => true,
    sharesLists = false,
    isAtOwnLevel = false,
  }: OfferFilter = {},
): OfferedChoice[] {
  const inStep = applicableChoices(active)
    .filter(({ choice }) => !isFreeLanguageChoice(choice))
    .map((open) => located(active, open.found, open))
    .filter(isInStep)
    .map((place) => (isAtOwnLevel ? atOwnLevel(active, place) : place));
  // Why: only what is offered together is one field, so an earlier pick of a level-up stays taken.
  const sharedBy = sharesLists ? sharedKeys(inStep.filter(isOpen)) : undefined;
  const places = afterTheirPicks(inStep, isShownTogether).filter(isOpen);
  const offers = places.map(offersOfLists(active, (offer) => sharedBy?.(offer)));
  return withinFree(active, offers, (index) => sharedBy?.(places[index]!));
}

function assignIssues(
  active: ActiveCharacter,
  { key, maxScore }: OfferedChoice,
  choice: Extract<Choice, { type: 'assign' }>,
  selection: ChoiceSelection,
): ChoiceIssue[] {
  const assigned = Object.entries(selection.assign ?? {});
  const amounts = assigned.map(([, amount]) => amount).sort((a, b) => b - a);
  const fits = choice.patterns.some((pattern) => [...pattern].sort((a, b) => b - a).join() === amounts.join());
  if (!fits || !assigned.every(([target]) => choice.targets.includes(target))) {
    return [{ choice: key, code: 'pattern-mismatch' }];
  }
  const scores = maxScore === undefined ? {} : assignedScores(active, maxScore);
  return maxScore !== undefined && assigned.some(([target]) => (scores[target] ?? 0) > maxScore)
    ? [{ choice: key, code: 'score-too-high', params: { max: maxScore } }]
    : [];
}

function pickIssues(
  active: ActiveCharacter,
  offer: OfferedChoice,
  choice: PickChoice,
  selection: ChoiceSelection,
  context: IssueContext,
  locked: ReadonlySet<string>,
  kept: readonly string[],
  { spared, unchanged, swappedAway }: Sparing,
): ChoiceIssue[] {
  const { key, locks = [] } = offer;
  const issues: ChoiceIssue[] = [];
  const entries = selection.entries ?? [];
  const options = selection.options ?? [];
  const { min, max } = countRange(choice.count);
  const picked = entries.length + options.length;
  if (!unchanged && (picked < min || picked > max)) {
    issues.push({ choice: key, code: 'count-mismatch', params: { min, max } });
  }
  const doubles = picked > 0 && hasDoubles(active, choice) ? refusedDoubles(active, { key, choice }) : [];
  const outside: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const id = entries[index]!;
    if (spared.has(id)) {
      continue;
    }
    const entry = active.find(id);
    if (
      locked.has(id) ||
      doubles.includes(id) ||
      !choice.from ||
      !entry ||
      !fitsPick(active, offer, choice, entry, isKept(entries, kept, entry.id, index)) ||
      isUnpickableLanguage(entry) ||
      (entries.indexOf(id) !== index && !canTakeAgain(active, key, entry))
    ) {
      outside.push(id);
    }
  }
  for (let index = 0; index < options.length; index++) {
    const id = options[index]!;
    if (
      !spared.has(id) &&
      (locked.has(id) || doubles.includes(id) || !hasOption(choice, id) || options.indexOf(id) !== index)
    ) {
      outside.push(id);
    }
  }
  if (outside.length > 0) {
    issues.push({ choice: key, code: 'not-allowed', params: { entries: outside.join(',') } });
  }
  const unmet: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const id = entries[index]!;
    if (isLacking(locks, id) && !outside.includes(id) && !isKept(entries, kept, id, index)) {
      unmet.push(id);
      continue;
    }
    const prerequisites = active.find(id)?.prerequisites;
    const owned = prerequisites
      ? ownedForPick(active, offer, context, !isKept(entries, kept, id, index), prerequisites)
      : undefined;
    if (!prerequisites || !owned || outside.includes(id) || meets(prerequisites, owned)) {
      continue;
    }
    // Why: a pick from before is refused only when what the player replaced is what it needs.
    if (!spared.has(id) || meetsPrerequisite(prerequisites, ownedWith(owned, swappedAway))) {
      unmet.push(id);
    }
  }
  if (unmet.length > 0) {
    issues.push({ choice: key, code: 'prerequisite-unmet', params: { entries: unmet.join(',') } });
  }
  return issues;
}

function timesIn(ids: readonly string[], id: string, end: number): number {
  let times = 0;
  for (let index = 0; index < end; index++) {
    if (ids[index] === id) {
      times++;
    }
  }
  return times;
}

function isKept(entries: readonly string[], kept: readonly string[], id: string, index: number): boolean {
  return timesIn(entries, id, index + 1) <= timesIn(kept, id, kept.length);
}

// Why: a release before offered the spell levels of the finished character, and such a pick stays valid.
function fitsPick(
  active: ActiveCharacter,
  { key, until }: OfferedChoice,
  choice: PickChoice,
  entry: Entry,
  wasKept: boolean,
): boolean {
  return (
    fitsFilter(entry, choice.from) ||
    (until !== undefined &&
      isOfLeveledSpells(choice) &&
      wasKept &&
      fitsFilter(entry, { ...choice.from, anyTags: currentSpellLevels(active, key) }))
  );
}

function hasOption(choice: PickChoice, id: string): boolean {
  for (const option of choice.options ?? []) {
    if (option.id === id) {
      return true;
    }
  }
  return false;
}

function isLacking(locks: readonly Lock[], id: string): boolean {
  for (const { rule, ids } of locks) {
    if (rule === 'pickLack' && ids.includes(id)) {
      return true;
    }
  }
  return false;
}

// Why: a release before let a pick meet its prerequisite with its own increase or a later level, and it stays valid.
function ownedForPick(
  active: ActiveCharacter,
  { key, choice, until }: OfferedChoice,
  { before, isStep }: IssueContext,
  isNew: boolean,
  prerequisites: Prerequisite,
): Owned {
  const owner = leveledOf(active, ownerOf({ from: key }));
  if (isStep && (isOfFeats(choice) || until !== undefined) && (isNew || before)) {
    const ownLevel = until === undefined ? owner : leveledAt(active.classByLevel, owner, until);
    const required = requiredLevel(active, ownLevel, choice);
    const strict = ownedForPrerequisites(active, required, key);
    if (
      isNew ||
      (!meets(prerequisites, strict) && meets(prerequisites, ownedForPrerequisites(before!(), required, key)))
    ) {
      return strict;
    }
  }
  return ownedOf(active, requiredLevel(active, owner, choice).level);
}

function currentSpellLevels(active: ActiveCharacter, key: string): string[] | undefined {
  const owner = entriesById(active.entries).get(ownerOf({ from: key }));
  return owner && spellLevelTags(active, owner.entry, owner);
}

// Why: these rules held before a finished character was stored, so they hold without its kept picks too.
const rulesOfEveryCharacter: readonly LockRule[] = ['requiresRole', 'requiresRoll', 'minRangeFeet', 'prerequisites'];

export type Kept = NonNullable<StepRequest['kept']>['choices'];

type IssueContext = { kept?: Kept; isStep?: boolean; before?: () => ActiveCharacter };

export function keptPicks(kept: Kept | undefined, key: string): string[] {
  return selectedIds(kept?.[key]);
}

function refusedByRules(
  { key, locks = [], lost }: OfferedChoice,
  { kept, isStep }: IssueContext,
  character: CharacterDraft,
): ReadonlySet<string> {
  if (locks.length === 0) {
    return noIds;
  }
  const spared = new Set(sparedPicks(character, kept, key).filter((id) => !lost?.has(id)));
  return new Set(
    locks
      // Why: pickIssues reports an unmet prerequisite as an issue of its own.
      .filter(({ rule }) => rule !== 'prerequisites' && rule !== 'pickLack' && (isStep || rulesOfEveryCharacter.includes(rule)))
      .flatMap(({ ids }) => ids)
      .filter((id) => !spared.has(id)),
  );
}

function isStuck(
  { isBlocked, isBlockedOnlyInStep, key, lost }: OfferedChoice,
  active: ActiveCharacter,
  { kept, isStep }: IssueContext,
): boolean {
  if (!isBlocked || (isBlockedOnlyInStep && !isStep)) {
    return false;
  }
  const spared = sparedPicks(active.character, kept, key);
  return !selectedIds(active.character.choices[key]).some((id) => spared.includes(id) && !lost?.has(id));
}

// Why: a choice that only rules block stays in the step, so that the player sees the reasons.
export function isHidden(offer: OfferedChoice, active: ActiveCharacter, kept: Kept | undefined): boolean {
  return !offer.locks?.length && isStuck(offer, active, { kept, isStep: true });
}

function isUnchanged({ character }: ActiveCharacter, key: string, kept: Kept | undefined): boolean {
  const before = [...keptPicks(kept, key)].sort();
  const now = selectedIds(character.choices[key]).sort();
  return before.length === now.length && now.every((id, index) => before[index] === id);
}

function ownedWith(owned: CharacterDraft, ids: ReadonlySet<string>): CharacterDraft {
  return { ...owned, entries: owned.entries.concat([...ids].map((id) => ({ id }))) };
}

type Sparing = { spared: ReadonlySet<string>; unchanged: boolean; swappedAway: ReadonlySet<string> };

const nothingSpared: Sparing = { spared: noIds, unchanged: false, swappedAway: noIds };

function sparingOf(active: ActiveCharacter, { key, earlier, lost }: OfferedChoice, kept: Kept | undefined): Sparing {
  if (!earlier) {
    return nothingSpared;
  }
  const spared = new Set(keptPicks(kept, key).filter((id) => !lost?.has(id)));
  return { spared, unchanged: !earlier.isAgain && isUnchanged(active, key, kept), swappedAway: earlier.swappedAway };
}

// Why: a new content pack can make an answered choice short again, and that must not stop a change of another one.
function isStillShort(
  active: ActiveCharacter,
  { key, choice }: OfferedChoice,
  { kept, before }: IssueContext,
): boolean {
  if (!kept || !before || !isShort(choice, active.character.choices[key]) || !isUnchanged(active, key, kept)) {
    return false;
  }
  // Why: tracing the character before is expensive for the engine, and an answer shows that the choice was open.
  if (!kept[key]) {
    return before().entries.some(({ choices }) => choices.some((open) => open.key === key));
  }
  const owner = entriesById(active.entries).get(ownerOf({ from: key }));
  return (
    !owner ||
    !isRepeatable(owner.entry) ||
    owner.sources.every((source) => isGrant(source) || takesPick(kept, source, owner.entry.id))
  );
}

export function choiceIssues(
  active: ActiveCharacter,
  offered: readonly OfferedChoice[],
  context: IssueContext = {},
): ChoiceIssue[] {
  return offered.flatMap((offer) => {
    const { key, choice, until } = offer;
    const selection = active.character.choices[key];
    const isOptional =
      ('optional' in choice && choice.optional) || (choice.type === 'pick' && countRange(choice.count).min === 0);
    if (!selection && isOptional) {
      return [];
    }
    if (isStuck(offer, active, context)) {
      if (choice.type === 'assign') {
        const isOfChoice = Object.keys(selection?.assign ?? {}).every((target) => choice.targets.includes(target));
        return isOfChoice ? [] : [{ choice: key, code: 'pattern-mismatch' }];
      }
      return isOptional && selectedIds(selection).length === 0 ? [] : [{ choice: key, code: 'blocked' }];
    }
    const wasShort = isStillShort(active, offer, context);
    if (!selection) {
      return wasShort ? [] : [{ choice: key, code: 'missing' }];
    }
    if (choice.type === 'assign') {
      return assignIssues(active, offer, choice, selection);
    }
    const issues = choice.type === 'pick'
      ? pickIssues(
          active,
          offer,
          choice,
          selection,
          context,
          refusedByRules(offer, context, active.character),
          sparedPicks(active.character, context.kept, key),
          sparingOf(active, offer, context.kept),
        )
      : [];
    return wasShort ? issues.filter(({ code }) => code !== 'count-mismatch') : issues;
  });
}

export function withInitialPicks(character: CharacterDraft, active: ActiveCharacter): CharacterDraft {
  const picks = applicableChoices(active).flatMap(({ found, key, choice }): [string, ChoiceSelection][] => {
    const initial = rulesOf(found.entry, choice.id).find((rule) => rule.initial !== undefined)?.initial;
    return initial !== undefined && !character.choices[key] && active.find(initial)
      ? [[key, { entries: [initial] }]]
      : [];
  });
  return picks.length > 0
    ? { ...character, choices: { ...character.choices, ...Object.fromEntries(picks) } }
    : character;
}

export function validateChoices(draft: CharacterDraft, host: HostApiV1): ChoiceIssue[] {
  const active = activeCharacter(draft, host);
  return choiceIssues(active, offeredChoices(active));
}
