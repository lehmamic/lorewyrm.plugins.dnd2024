import {
  addedSource,
  type CharacterDraft,
  type Choice,
  countRange,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type OpenChoice,
  numberedPicks,
  pickKey,
  pickWithin,
  splitPickKey as splitNumbered,
  traceEntries,
  type TracedEntry,
} from '@lorewyrm/plugin-api';

import {
  characterLevelAt,
  classesOf,
  type ClassTimeline,
  type Leveled,
  levelsFor,
  levelsOfEntries,
} from './class-levels';

/** The pick that a choice belongs to, for a further pick of an entry whose choices cannot be asked as one. */
export type RepeatedPicks = ReadonlyMap<OpenChoice['key'], EntryOrigin>;

type Trace = {
  traced: TracedEntry[];
  repeated: RepeatedPicks;
  classByLevel: ClassTimeline;
  unknownClasses: string[];
  leveledOf: (id: string) => Leveled;
};
type Held = Pick<TracedEntry, 'entry' | 'sources' | 'choices'>;
type ById = ReadonlyMap<string, Held>;
type Sources = Pick<TracedEntry, 'sources'>;

export const castingAbilityChoice = 'spellcasting-ability';

export function abilityChoiceOf(entry: Entry): string {
  const named = (entry.data as { spellcastingAbilityChoice?: unknown } | undefined)?.spellcastingAbilityChoice;
  return typeof named === 'string' && named !== '' ? named : castingAbilityChoice;
}

// Why: the picks of all times are one selection, so the spells of each time could not keep an ability of their own.
export function isRepeatable(entry: Entry): boolean {
  return (entry.data as { repeatable?: boolean } | undefined)?.repeatable === true && !hasAbilityChoice(entry);
}

// Why: a function of its own, because a callback makes the engine pay at every call, also for an entry that is not repeatable.
function hasAbilityChoice(entry: Entry): boolean {
  return !!entry.choices?.some(({ id }) => id === abilityChoiceOf(entry));
}

export function isGrant(source: Pick<EntryOrigin, 'from'>): boolean {
  return !source.from.includes('#');
}

/** How often the character takes the entry: once for each pick, and once for everything that gives it. */
export function timesOf({ sources }: Sources): number {
  return occasionsOf(sources).length;
}

/** `splitPickKey` of the API. */
export function splitPickKey(key: string): { base: string; pick: number } {
  // Why: the engine pays for each match of an expression, and most keys have no number.
  return key.includes('@') ? splitNumbered(key) : { base: key, pick: 1 };
}

const numberOf = ({ pick = 1 }: EntryOrigin) => pick;

function isSamePick(one: EntryOrigin, other: EntryOrigin): boolean {
  return one.from === other.from && numberOf(one) === numberOf(other);
}

/** The origins that share the choice with this key: the API numbers the choices of a further pick in one choice. */
export function sourcesOfChoice({ sources }: Sources, key: string): EntryOrigin[] {
  const { pick } = splitPickKey(key);
  return sources.filter((source) => numberOf(source) === pick);
}

export function takesPick(
  choices: CharacterDraft['choices'],
  source: Pick<EntryOrigin, 'from' | 'pick'>,
  id: string,
): boolean {
  const around = splitPickKey(source.from).pick;
  return numberedPicks(choices[source.from]?.entries ?? []).some(
    (one) => one.id === id && pickWithin(around, one.pick) === (source.pick ?? 1),
  );
}

function occasionsOf(sources: readonly EntryOrigin[]): EntryOrigin[] {
  const isSame = (one: EntryOrigin, other: EntryOrigin) =>
    isSamePick(one, other) || (isGrant(one) && isGrant(other) && numberOf(one) === numberOf(other));
  return sources.filter((source, index) => sources.findIndex((other) => isSame(other, source)) === index);
}

function choiceOf(pick: string, byId: ById): Choice | undefined {
  const isPick = ({ key }: OpenChoice) => key === pick;
  return byId.get(pick.split('#')[0]!)?.choices.find(isPick)?.choice;
}

// Why: a choice that takes several entries can take two whose choices have the same id.
function ownKey(entryId: string, from: string, choiceId: string, byId: ById): string {
  const pick = splitPickKey(from).base;
  const owner = byId.get(pick.split('#')[0]!)?.entry;
  const ofPick = choiceOf(pick, byId);
  const isShared = (owner && isRepeatable(owner)) || (ofPick?.type === 'pick' && ofPick.count !== 1);
  return isShared ? `${pick}-${entryId.replaceAll(':', '-')}-${choiceId}` : `${pick}-${choiceId}`;
}

/** The keys that the choices of an entry can have below the choice that takes it, without the number of the pick. */
export function keysBelowPick(entry: Entry, key: string, byId: ById): OpenChoice['key'][] {
  return choicesPerPick(entry).map(({ id }) => ownKey(entry.id, key, id, byId));
}

type Arrival = { byId: ById; classByLevel: ClassTimeline; leveledOf: Trace['leveledOf'] };

function arrivalOf(source: EntryOrigin, arrival: Arrival, below: readonly string[] = []): number {
  const { byId, classByLevel, leveledOf } = arrival;
  const ownerId = source.from.split('#')[0]!;
  const owner = byId.get(ownerId);
  const at = characterLevelAt(
    classByLevel,
    leveledOf(ownerId).classId,
    source.step?.at ?? choiceOf(source.from, byId)?.level ?? 1,
  );
  return !owner || below.includes(ownerId)
    ? at
    : Math.max(at, Math.min(...owner.sources.map((next) => arrivalOf(next, arrival, [...below, ownerId]))));
}

function choicesPerPick({ choices = [] }: Entry): Choice[] {
  return choices.filter(({ type }) => type !== 'pick');
}

function timesCount(count: Extract<Choice, { type: 'pick' }>['count'], times: number) {
  const { min, max } = countRange(count);
  return { min: min * times, max: max * times };
}

function grantsOfEntry(entry: Entry, character: CharacterDraft, level: number) {
  const alone = { ...character, level, entries: [{ id: entry.id }], additions: [], choices: {} };
  const [found] = traceEntries(alone, (id) => (id === entry.id ? entry : null));
  return found!.grants.filter(({ type }) => type !== 'entry' && type !== 'choice');
}

function takeAgain(
  found: TracedEntry,
  entry: Entry,
  occasions: readonly EntryOrigin[],
  character: CharacterDraft,
  arrival: Arrival,
): [OpenChoice['key'], EntryOrigin][] {
  const { id } = found;
  const { byId } = arrival;
  const times = occasions.length;
  const ofEntry = choicesPerPick(entry);
  const keyOf = (source: EntryOrigin, choice: Choice) =>
    pickKey(ownKey(id, source.from, choice.id, byId), numberOf(source));

  // Why: the choices under the key of the entry belong to one occasion, so stored characters keep their keys. It is the
  // earliest one without choices of its own, and a grant has no key to put them under.
  const earliestOf = (sources: readonly EntryOrigin[]) => {
    const free = sources.filter(
      (source) => isGrant(source) || !ofEntry.some((choice) => character.choices[keyOf(source, choice)]),
    );
    const ranks = free.map((source) => (isGrant(source) ? 0 : arrivalOf(source, arrival)));
    return free[ranks.indexOf(Math.min(...ranks))];
  };
  const first = occasions.filter((source) => numberOf(source) === 1);
  const sharingFirst = earliestOf(first);
  const sharing = new Map([[1, sharingFirst]]);
  for (const number of new Set(occasions.map(numberOf))) {
    // Why: the app moves the answers of a later pick to the key of the one before it, so both have the same kind of key.
    const mayShare = ({ from }: EntryOrigin) => from === sharingFirst?.from || !first.some((one) => one.from === from);
    if (number > 1) {
      sharing.set(number, earliestOf(occasions.filter((source) => numberOf(source) === number && mayShare(source))));
    }
  }

  const own = occasions
    .filter((source) => source !== sharing.get(numberOf(source)))
    .flatMap((source) =>
      ofEntry.map((choice) => ({
        source,
        open: { key: keyOf(source, choice), choice: { ...choice, feature: choice.feature ?? id } },
      })),
    );
  const shared = found.choices.flatMap(({ key, choice }): OpenChoice[] => {
    const { pick } = splitPickKey(key);
    if (choice.type === 'pick') {
      const ofPick = times === 1 ? 1 : occasions.filter((source) => numberOf(source) === pick).length;
      return [{ key, choice: ofPick === 1 ? choice : { ...choice, count: timesCount(choice.count, ofPick) } }];
    }
    return sharing.get(pick) || !ofEntry.includes(choice) ? [{ key, choice }] : [];
  });
  if (times > 1) {
    const again = grantsOfEntry(entry, character, found.level);
    found.grants = occasions.slice(1).reduce((grants) => grants.concat(again), found.grants);
  }
  found.choices = shared.concat(own.map(({ open }) => open));
  return own.map(({ source, open }) => [open.key, source]);
}

// Why: the API builds lists for each entry that it finds, twice with several classes, and the engine pays for them. An
// entry that gives nothing, such as a spell, has none, so the API traces it like an unknown one.
function traceGiving(character: CharacterDraft, find: FindEntry): TracedEntry[] {
  const findGiving = (id: string) => {
    const entry = find(id);
    // Why: a further class can give something in its data.
    const mayGive = entry?.grants || entry?.choices || entry?.progression || entry?.type === 'class';
    return mayGive || entry?.id !== id ? entry : null;
  };
  const traced = traceEntries(character, findGiving, levelsFor(character, find));
  for (const found of traced) {
    found.entry ??= find(found.id);
  }
  return traced;
}

/**
 * Traces a character in whom a repeatable entry counts once for each time it is taken. Its picks stay under the key of
 * the entry, with a count for all times, because the API finds what is picked only there.
 */
export function traceCharacter(character: CharacterDraft, find: FindEntry): Trace {
  const level = character.level ?? 1;
  const all = traceGiving(character, find);
  const { byLevel: classByLevel, unknownIds: unknownClasses } = classesOf(character, level, all, find);
  const leveledOf = levelsOfEntries(all, classByLevel, level);
  const traced: TracedEntry[] = [];
  for (const found of all) {
    if (found.entry?.type !== 'class' || classByLevel.some(({ id }) => id === found.entry!.id)) {
      traced.push(found);
    }
  }
  let arrival: Arrival | undefined;
  const repeated: [OpenChoice['key'], EntryOrigin][] = [];
  for (const found of traced) {
    const { entry } = found;
    if (entry && isRepeatable(entry)) {
      const occasions = occasionsOf(found.sources);
      // Why: a further pick keeps its own choices when it is the only one that is left.
      if (occasions.length > 1 || choicesPerPick(entry).length > 0) {
        arrival ??= { byId: new Map(traced.map((one) => [one.id, one])), classByLevel, leveledOf };
        repeated.push(...takeAgain(found, entry, occasions, character, arrival));
      }
    }
  }
  return { traced, repeated: new Map(repeated), classByLevel, unknownClasses, leveledOf };
}

export function pickOfChoice(found: Sources, key: OpenChoice['key'], repeated: RepeatedPicks): EntryOrigin {
  const own = repeated.get(key);
  if (own) {
    return own;
  }
  const others = [...repeated.values()];
  const sharing = sourcesOfChoice(found, key).filter((source) => !others.some((other) => isSamePick(other, source)));
  return sharing.find(({ from }) => from !== addedSource) ?? sharing[0] ?? found.sources[0]!;
}

/** Moves what a version before 1.29.0 stored below a choice of several entries, without the id of the entry. */
export function withOwnKeysOfPicks(character: CharacterDraft, entries: readonly Held[]): CharacterDraft {
  const byId: ById = new Map(entries.map((found) => [found.entry!.id, found]));
  const choices = { ...character.choices };
  let hasMoved = false;
  for (const { entry, sources } of entries) {
    for (const { from } of entry && isRepeatable(entry) ? sources.filter((source) => !isGrant(source)) : []) {
      for (const { id } of choicesPerPick(entry!)) {
        const former = `${from}-${id}`;
        const key = ownKey(entry!.id, from, id, byId);
        if (former !== key && character.choices[former]) {
          choices[key] ??= character.choices[former];
          delete choices[former];
          hasMoved = true;
        }
      }
    }
  }
  return hasMoved ? { ...character, choices } : character;
}
