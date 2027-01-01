import {
  type CharacterDraft,
  type CharacterEntry,
  type Entry,
  type LocalizedText,
  meetsPrerequisite,
  type Prerequisite,
  type Roll,
} from '@lorewyrm/plugin-api';

import { abilityIssues } from './ability-methods';
import { candidateIds, type Facts, factsOfCandidate, factsOfEntry } from './candidates';
import { type ActiveCharacter, entriesById, entriesOfTypes, fromsById, idsWithRole } from './character';
import type { Leveled } from './class-levels';
import { isBackgroundBonus } from './choice-steps';
import { fitsFilter } from './entry-filter';
import { heldWithRole, levelOf } from './origins';
import { canBeMet, prerequisiteNoteOf, requirementText } from './prerequisites';
import { castingTimeReason, challengeRatingReason, joinedTexts, lockReasons } from './rule-texts';
import { weaponTags } from './stats';

type LevelLimit = { maxChallengeRating?: string; flySpeed?: boolean };

export type ChoiceRule = {
  choice: string;
  fromRole?: string;
  requiresRole?: string;
  lacksRole?: string;
  requiresRoll?: string;
  minRangeFeet?: number;
  castingTime?: string;
  maxSpellLevel?: boolean;
  byLevel?: Record<string, LevelLimit>;
  ifAlready?: string;
  onlyIf?: Prerequisite;
  option?: string;
  change?: string;
  changeCount?: number;
  initial?: string;
};

export type ListLimit = { list: string; byLevel: Record<string, LevelLimit> };

export type LockRule =
  | 'requiresRole'
  | 'lacksRole'
  | 'requiresRoll'
  | 'minRangeFeet'
  | 'castingTime'
  | 'maxSpellLevel'
  | 'byLevel'
  | 'prerequisites'
  | 'pickLack';

export type Lock = { rule: LockRule; ids: string[]; reason: LocalizedText };

export const exclusiveRoles: Record<string, string[]> = {
  expertise: ['expertise'],
  mastery: ['mastery'],
  spellbook: ['spellbook'],
  prepared: ['prepared', 'always-prepared'],
  'always-prepared': ['prepared', 'always-prepared'],
};

const rulesOfEntry = new WeakMap<Entry, Map<string, ChoiceRule[]>>();
const noRules: ChoiceRule[] = [];

export function rulesOf(entry: Entry, choiceId: string): ChoiceRule[] {
  let rules = rulesOfEntry.get(entry);
  if (!rules) {
    rules = new Map();
    for (const rule of (entry.data as { choiceRules?: ChoiceRule[] } | undefined)?.choiceRules ?? []) {
      const found = rules.get(rule.choice) ?? [];
      found.push(rule);
      rules.set(rule.choice, found);
    }
    rulesOfEntry.set(entry, rules);
  }
  return rules.get(choiceId) ?? noRules;
}

export type PickLack = 'no-spell' | 'nothing' | 'all-used';

/** A character as prerequisites see it. `isHeld` answers for one entry without going through all of them. */
export type Owned = CharacterDraft & { isHeld?: (id: string) => boolean };

export type LockContext = {
  active: ActiveCharacter;
  prerequisiteLevel: Leveled;
  ownerLevel: Leveled;
  type: string | undefined;
  isSourced: boolean;
  isOwn: (from: string) => boolean;
  spellLevelTags: () => readonly string[] | undefined;
  owned: () => Owned;
  pickLack: (id: string) => PickLack | undefined;
};

type Check = (id: string, facts: () => Facts | undefined) => LocalizedText | undefined;

function missingReason(role: string, type: string | undefined): LocalizedText {
  if (role === 'proficiency') {
    return type === 'weapon' ? lockReasons.weaponNotProficient : lockReasons.notProficient;
  }
  if (role === 'cantrip') {
    return lockReasons.cantripUnknown;
  }
  return lockReasons.missing;
}

export function takenReason(role: string): LocalizedText {
  const reasons: Record<string, LocalizedText> = {
    prepared: lockReasons.prepared,
    'always-prepared': lockReasons.prepared,
    cantrip: lockReasons.cantripKnown,
    expertise: lockReasons.expertise,
  };
  return reasons[role] ?? lockReasons.taken;
}

export function lackedIds(
  active: ActiveCharacter,
  role: string,
  isOwn: (from: string) => boolean,
  classId: string | undefined,
  until?: number,
): string[] {
  const roles = exclusiveRoles[role] ?? [role];
  const byId = entriesById(active.entries);
  const isInTime = (id: string, from: string) =>
    until === undefined ||
    byId.get(id)!.sources.some((source) => source.from === from && levelOf(source, active) <= until);
  return [...fromsById(active.entries, roles, classId)]
    .filter(([id, froms]) => froms.some((from) => !isOwn(from) && isInTime(id, from)))
    .map(([id]) => id);
}

function rollReason(type: string): LocalizedText {
  return type === 'damage' ? lockReasons.noDamage : type === 'attack' ? lockReasons.noAttack : lockReasons.noRoll;
}

const noParts: NonNullable<Extract<Roll, { type: 'attack' }>['damage']> = [];

// Why: loops without callbacks here and below, because the checks run for every candidate and the engine pays for each.
function hasRollOfType(roll: Roll, type: string): boolean {
  if (roll.type === type) {
    return true;
  }
  const parts = (roll.type === 'attack' && roll.damage) || noParts;
  for (let index = 0; index < parts.length; index++) {
    if (parts[index]!.type === type) {
      return true;
    }
  }
  return false;
}

// Why: a spell that attacks with a weapon has no roll of its own, because the weapon rolls the attack and the damage.
const weaponRolls: readonly string[] = ['attack', 'damage'];

const noRolls: readonly Roll[] = [];

export function fitsRolls({ rolls = noRolls, weaponAttack }: Facts, types: readonly string[]): boolean {
  for (let index = 0; index < types.length; index++) {
    const type = types[index]!;
    if (!(weaponAttack && weaponRolls.includes(type)) && !hasRollOf(rolls, type)) {
      return false;
    }
  }
  return true;
}

function hasRollOf(rolls: readonly Roll[], type: string): boolean {
  for (let index = 0; index < rolls.length; index++) {
    if (hasRollOfType(rolls[index]!, type)) {
      return true;
    }
  }
  return false;
}

function ratingOf(text: string): number {
  const [top, bottom = '1'] = text.split('/');
  return Number(top) / Number(bottom);
}

function reachedRow(byLevel: Record<string, LevelLimit>, level: number): LevelLimit | undefined {
  const reached = Object.keys(byLevel)
    .map(Number)
    .filter((from) => from <= level);
  return reached.length > 0 ? byLevel[Math.max(...reached)] : undefined;
}

function leastStrict(first: LevelLimit, second: LevelLimit): LevelLimit {
  const ratings = [first.maxChallengeRating, second.maxChallengeRating].filter((rating) => rating !== undefined);
  const [highest] = ratings.sort((a, b) => ratingOf(b) - ratingOf(a));
  const flySpeeds = [first.flySpeed, second.flySpeed].filter((flies) => flies !== undefined);
  return {
    ...(highest === undefined ? {} : { maxChallengeRating: highest }),
    ...(flySpeeds.length > 0 ? { flySpeed: flySpeeds.includes(true) } : {}),
  };
}

export function withListLimits(rules: ChoiceRule[], limits: readonly ListLimit[]): ChoiceRule[] {
  if (limits.length === 0 || !rules.some(({ byLevel }) => byLevel)) {
    return rules;
  }
  return rules.map((rule) => {
    const own = rule.byLevel;
    if (!own) {
      return rule;
    }
    const levels = [own, ...limits.map(({ byLevel }) => byLevel)].flatMap((byLevel) => Object.keys(byLevel).map(Number));
    const merged = levels.map((level) => {
      const replaced = limits.reduce<LevelLimit>(
        (found, { byLevel }) => leastStrict(found, reachedRow(byLevel, level) ?? {}),
        {},
      );
      return [level, { ...reachedRow(own, level), ...replaced }] as const;
    });
    return { ...rule, byLevel: Object.fromEntries(merged) };
  });
}

type ValueRule = Exclude<LockRule, 'prerequisites' | 'pickLack'>;

const checks: { [K in ValueRule]: (value: NonNullable<ChoiceRule[K]>, context: LockContext) => Check | undefined } = {
  requiresRole: (role, { active, type, ownerLevel }) => {
    if (isSourceRole(role)) {
      return undefined;
    }
    const reason = missingReason(role, type);
    if (type === 'weapon') {
      const proficient = weaponTags(active);
      return (_, facts) => (facts()?.tags.some((tag) => proficient.includes(tag)) ? undefined : reason);
    }
    const held = new Set(heldWithRole(active, [role], ownerLevel));
    return (id) => (held.has(id) ? undefined : reason);
  },
  lacksRole: (role, { active, isOwn, ownerLevel }) => {
    const lacked = new Set(lackedIds(active, role, isOwn, ownerLevel.classId, ownerLevel.until));
    const reason = takenReason(role);
    return (id) => (lacked.has(id) ? reason : undefined);
  },
  requiresRoll: (roll, { isSourced }) =>
    isSourced
      ? (_, facts) => {
          const found = facts();
          return found && !fitsRolls(found, [roll]) ? rollReason(roll) : undefined;
        }
      : undefined,
  minRangeFeet: (feet, { isSourced }) =>
    isSourced ? (_, facts) => ((facts()?.rangeFeet ?? 0) < feet ? lockReasons.rangeTooShort : undefined) : undefined,
  castingTime: (castingTime) => {
    const reason = castingTimeReason(castingTime);
    return (_, facts) => {
      const found = facts();
      return found && found.castingTime !== castingTime ? reason : undefined;
    };
  },
  maxSpellLevel: (_, { spellLevelTags }) => {
    const levels = spellLevelTags();
    return levels
      ? (_, facts) => {
          const tags = facts()?.tags;
          return tags && !tags.includes('cantrip') && !levels.some((level) => tags.includes(level))
            ? lockReasons.spellLevel
            : undefined;
        }
      : undefined;
  },
  byLevel: (limits, { ownerLevel }) => {
    const row = reachedRow(limits, ownerLevel.level);
    if (!row) {
      return undefined;
    }
    const { maxChallengeRating, flySpeed } = row;
    const highest = maxChallengeRating === undefined ? Infinity : ratingOf(maxChallengeRating);
    const tooStrong = challengeRatingReason(maxChallengeRating ?? '');
    return (_, facts) => {
      const found = facts();
      if (found && maxChallengeRating !== undefined && (found.cr === undefined || found.cr > highest)) {
        return tooStrong;
      }
      return flySpeed === false && found?.fly ? lockReasons.noFlySpeed : undefined;
    };
  },
};

const lockRules = Object.keys(checks) as ValueRule[];

// Why: locksOf makes one lock per reason object, so equal prerequisites need the same one. The names in them are those of
// the entries of this character.
const requirements = new WeakMap<ActiveCharacter, Map<string, LocalizedText>>();

function requirementOf(
  prerequisites: Prerequisite | undefined,
  note: LocalizedText | undefined,
  { active, prerequisiteLevel: { classId } }: LockContext,
  isLackingSpell = false,
): LocalizedText {
  const known = requirements.get(active) ?? new Map<string, LocalizedText>();
  requirements.set(active, known);
  const isOfValue = !!prerequisites && 'value' in prerequisites && !note;
  const place = isOfValue
    ? `${prerequisites.value} ${prerequisites.min} ${isLackingSpell} ${classId}`
    : JSON.stringify([prerequisites, note, isLackingSpell, classId]);
  let reason = known.get(place);
  if (!reason) {
    reason = requirementFor(active, prerequisites, note, classId);
    if (isLackingSpell) {
      reason = joinedTexts(reason, lockReasons.spellFirst);
    }
    known.set(place, reason);
  }
  return reason;
}

// Why: the callbacks of this function and the next ones are not in their callers, which run for every option of a choice.
// The engine pays for a callback also in a call that never gets to it.
function requirementFor(
  active: ActiveCharacter,
  prerequisites: Prerequisite | undefined,
  note: LocalizedText | undefined,
  classId: string | undefined,
): LocalizedText {
  const className = classId ? active.find(classId)?.name : undefined;
  return requirementText({ prerequisites, note }, { find: (id) => active.find(id) ?? undefined, className });
}

const openScores = new WeakMap<ActiveCharacter, boolean>();

function lacksScores({ character, entries }: ActiveCharacter): boolean {
  return (
    abilityIssues(character).length > 0 ||
    entriesOfTypes(entries, ['background']).some(({ entry, choices }) =>
      choices.some(({ key, choice }) => isBackgroundBonus(choice, entry.type) && !character.choices[key]?.assign),
    )
  );
}

export function hasOpenScores(active: ActiveCharacter): boolean {
  let isOpen = openScores.get(active);
  if (isOpen === undefined) {
    isOpen = lacksScores(active);
    openScores.set(active, isOpen);
  }
  return isOpen;
}

export function isRestrictable(types: readonly string[]): boolean {
  return types.includes('feat') || types.includes('feature');
}

function noteOf(id: string, facts: Facts | undefined, active: ActiveCharacter): LocalizedText | undefined {
  return facts?.hasNote ? prerequisiteNoteOf(active.find(id)) : undefined;
}

function pickCheck(context: LockContext): Check | undefined {
  const { active, type, pickLack } = context;
  if (type === undefined || !isRestrictable([type])) {
    return undefined;
  }
  return (id, facts) => {
    const found = facts();
    const lack = found?.hasNote ? pickLack(id) : undefined;
    if (!lack) {
      return undefined;
    }
    return lack === 'all-used'
      ? lockReasons.allUsed
      : requirementOf(found?.prerequisites, noteOf(id, found, active), context, lack === 'no-spell');
  };
}

const idsOf = new WeakMap<readonly CharacterEntry[], Set<string>>();

function addIds(ids: Set<string>, entries: readonly CharacterEntry[]) {
  for (const { id, children } of entries) {
    ids.add(id);
    if (children) {
      addIds(ids, children);
    }
  }
}

function hasEntry(entries: readonly CharacterEntry[], id: string): boolean {
  let ids = idsOf.get(entries);
  if (!ids) {
    ids = new Set();
    addIds(ids, entries);
    idsOf.set(entries, ids);
  }
  return ids.has(id);
}

function hasPart(parts: readonly Prerequisite[], character: Owned, isMet: boolean): boolean {
  return parts.some((part) => meets(part, character) === isMet);
}

// Why: many options ask for the same, such as a pact, and the API searches through all the entries for each of them,
// which the engine pays for.
export function meets(prerequisites: Prerequisite, character: Owned): boolean {
  if ('has' in prerequisites) {
    const { has } = prerequisites;
    const isHeld = character.isHeld ? character.isHeld(has) : hasEntry(character.entries, has);
    return isHeld || hasEntry(character.additions ?? [], has);
  }
  if ('all' in prerequisites) {
    return !hasPart(prerequisites.all, character, false);
  }
  if ('any' in prerequisites) {
    return hasPart(prerequisites.any, character, true);
  }
  return 'not' in prerequisites ? !meets(prerequisites.not, character) : meetsPrerequisite(prerequisites, character);
}

function prerequisiteCheck(context: LockContext): Check | undefined {
  const { active, type, owned } = context;
  if (type === undefined || !isRestrictable([type])) {
    return undefined;
  }
  let character: Owned | undefined;
  return (id, facts) => {
    const found = facts();
    const prerequisites = found?.prerequisites;
    if (!prerequisites || meets(prerequisites, (character ??= owned()))) {
      return undefined;
    }
    // Why: the class comes before the ability scores, and validateStep still reports a pick that they do not allow.
    return hasOpenScores(active) && canBeMet(prerequisites, character)
      ? undefined
      : requirementOf(prerequisites, noteOf(id, found, active), context);
  };
}

// Why: the spellbook is where a choice picks from, so what is not in it is no option, and no lock.
export function isSourceRole(role: ChoiceRule['requiresRole']): boolean {
  return role === 'spellbook';
}

export function locksOptions(rules: readonly ChoiceRule[]): boolean {
  for (const rule of rules) {
    for (let index = 0; index < lockRules.length; index++) {
      const key = lockRules[index]!;
      if (rule[key] !== undefined && !(key === 'requiresRole' && isSourceRole(rule[key]))) {
        return true;
      }
    }
  }
  return false;
}

export function lockValues(rules: readonly ChoiceRule[]): unknown[] {
  const values: unknown[] = [];
  for (let index = 0; index < lockRules.length; index++) {
    const value = ruleValue(rules, lockRules[index]!);
    values.push(
      typeof value === 'object'
        ? Object.entries(value).map(([level, { maxChallengeRating, flySpeed }]) => [level, maxChallengeRating, flySpeed])
        : value,
    );
  }
  return values;
}

function ruleValue<K extends keyof ChoiceRule>(rules: readonly ChoiceRule[], key: K): ChoiceRule[K] | undefined {
  for (let index = 0; index < rules.length; index++) {
    const value = rules[index]![key];
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

export function changeValues(rules: readonly ChoiceRule[]): string {
  return rules.map(({ option, change, changeCount }) => `${option} ${change} ${changeCount}`).join();
}

function checkOf<K extends ValueRule>(key: K, rules: readonly ChoiceRule[], context: LockContext) {
  const value = ruleValue(rules, key);
  const check = value === undefined ? undefined : checks[key](value as NonNullable<ChoiceRule[K]>, context);
  return check ? [{ rule: key, check }] : [];
}

export function locksOf(rules: readonly ChoiceRule[], ids: readonly string[], context: LockContext): Lock[] {
  const found: { rule: LockRule; check: Check }[] = lockRules.flatMap((key) => checkOf(key, rules, context));
  const ofPrerequisites = prerequisiteCheck(context);
  if (ofPrerequisites) {
    found.push({ rule: 'prerequisites', check: ofPrerequisites });
  }
  const ofPicks = pickCheck(context);
  if (ofPicks) {
    found.push({ rule: 'pickLack', check: ofPicks });
  }
  if (found.length === 0) {
    return [];
  }
  const { active } = context;
  const held = entriesById(active.entries);
  const locks = new Map<LocalizedText, Lock>();
  let current = '';
  let read: Facts | undefined;
  // Why: one function for all ids, so that a long list of candidates costs little memory in the engine.
  const facts = (): Facts | undefined => {
    if (!read) {
      const entry = held.get(current)?.entry;
      const known = entry ? undefined : factsOfCandidate(current);
      const loaded = entry ?? (known ? undefined : active.find(current));
      read = known ?? (loaded ? factsOfEntry(loaded) : undefined);
    }
    return read;
  };
  for (const id of ids) {
    current = id;
    read = undefined;
    for (let index = 0; index < found.length; index++) {
      const { rule, check } = found[index]!;
      const reason = check(id, facts);
      if (reason) {
        const lock = locks.get(reason) ?? { rule, ids: [], reason };
        lock.ids.push(id);
        locks.set(reason, lock);
        break;
      }
    }
  }
  return [...locks.values()];
}

export function candidatesOf(
  active: ActiveCharacter,
  rules: readonly ChoiceRule[],
  filter: Parameters<typeof candidateIds>[0],
  classId: string | undefined,
  added: readonly string[],
): readonly string[] {
  const table = candidateIds(filter);
  const role = rules.find(({ requiresRole }) => requiresRole !== undefined)?.requiresRole;
  if (role === undefined || filter.ids) {
    return added.length > 0 ? table.concat(added) : table;
  }
  const known = new Set(table);
  const held = idsWithRole(active.entries, [role], classId).filter((id) => {
    const entry = known.has(id) ? undefined : entriesById(active.entries).get(id)?.entry;
    return entry && fitsFilter(entry, filter);
  });
  const others = added.length > 0 ? held.concat(added.filter((id) => !held.includes(id))) : held;
  return others.length > 0 ? table.concat(others) : table;
}
