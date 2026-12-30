import {
  addedSource,
  type CharacterDraft,
  type Choice,
  countRange,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type OpenChoice,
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
  return (
    (entry.data as { repeatable?: boolean } | undefined)?.repeatable === true &&
    !entry.choices?.some(({ id }) => id === abilityChoiceOf(entry))
  );
}

export function isGrant({ from }: Pick<EntryOrigin, 'from'>): boolean {
  return !from.includes('#');
}

/** How often the character takes the entry: once for each pick, and once for everything that gives it. */
export function timesOf({ sources }: Sources): number {
  return occasionsOf(sources).length;
}

function occasionsOf(sources: readonly EntryOrigin[]): EntryOrigin[] {
  const isSame = (one: EntryOrigin, other: EntryOrigin) => one.from === other.from || (isGrant(one) && isGrant(other));
  return sources.filter((source, index) => sources.findIndex((other) => isSame(other, source)) === index);
}

function choiceOf(pick: string, byId: ById): Choice | undefined {
  const isPick = ({ key }: OpenChoice) => key === pick;
  return byId.get(pick.split('#')[0]!)?.choices.find(isPick)?.choice;
}

// Why: a choice that takes several entries can take two whose choices have the same id.
function ownKey(entryId: string, pick: string, choiceId: string, byId: ById): string {
  const owner = byId.get(pick.split('#')[0]!)?.entry;
  const ofPick = choiceOf(pick, byId);
  const isShared = (owner && isRepeatable(owner)) || (ofPick?.type === 'pick' && ofPick.count !== 1);
  return isShared ? `${pick}-${entryId.replaceAll(':', '-')}-${choiceId}` : `${pick}-${choiceId}`;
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
  const keyOf = ({ from }: EntryOrigin, choice: Choice) => ownKey(id, from, choice.id, byId);

  // Why: the choices under the key of the entry belong to one occasion, so stored characters keep their keys. It is the
  // earliest one without choices of its own, and a grant has no key to put them under.
  const free = occasions.filter(
    (source) => isGrant(source) || !ofEntry.some((choice) => character.choices[keyOf(source, choice)]),
  );
  const ranks = free.map((source) => (isGrant(source) ? 0 : arrivalOf(source, arrival)));
  const sharing = free[ranks.indexOf(Math.min(...ranks))];

  const own = occasions
    .filter((source) => source !== sharing)
    .flatMap((source) =>
      ofEntry.map((choice) => ({
        source,
        open: { key: keyOf(source, choice), choice: { ...choice, feature: choice.feature ?? id } },
      })),
    );
  const shared = found.choices.flatMap(({ key, choice }): OpenChoice[] => {
    if (choice.type === 'pick') {
      return [{ key, choice: times === 1 ? choice : { ...choice, count: timesCount(choice.count, times) } }];
    }
    return sharing || !ofEntry.includes(choice) ? [{ key, choice }] : [];
  });
  if (times > 1) {
    const again = grantsOfEntry(entry, character, found.level);
    found.grants = occasions.slice(1).reduce((grants) => grants.concat(again), found.grants);
  }
  found.choices = shared.concat(own.map(({ open }) => open));
  return own.map(({ source, open }) => [open.key, source]);
}

/**
 * Traces a character in whom a repeatable entry counts once for each time it is taken. Its picks stay under the key of
 * the entry, with a count for all times, because the API finds what is picked only there.
 */
export function traceCharacter(character: CharacterDraft, find: FindEntry): Trace {
  const level = character.level ?? 1;
  const all = traceEntries(character, find, levelsFor(character, find));
  const { byLevel: classByLevel, unknownIds: unknownClasses } = classesOf(character, level, all, find);
  const leveledOf = levelsOfEntries(all, classByLevel, level);
  const lacksLevel = (found: TracedEntry) =>
    found.entry?.type === 'class' && !classByLevel.some(({ id }) => id === found.entry!.id);
  const traced = all.some(lacksLevel) ? all.filter((found) => !lacksLevel(found)) : all;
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

export function pickOfChoice({ sources }: Sources, key: OpenChoice['key'], repeated: RepeatedPicks): EntryOrigin {
  const own = repeated.get(key);
  if (own) {
    return own;
  }
  const others = new Set([...repeated.values()].map(({ from }) => from));
  const sharing = sources.filter(({ from }) => !others.has(from));
  return sharing.find(({ from }) => from !== addedSource) ?? sharing[0] ?? sources[0]!;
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
