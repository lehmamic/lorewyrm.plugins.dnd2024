import {
  addedSource,
  type CharacterDraft,
  type Choice,
  choiceKey,
  type ChoiceSelection,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type OpenChoice,
  traceEntries,
  type TracedEntry,
} from '@lorewyrm/plugin-api';

export type RepeatedPick = { owner: Entry['id']; choiceId: string; pick: EntryOrigin };

export type RepeatedPicks = ReadonlyMap<OpenChoice['key'], RepeatedPick>;

type Trace = { traced: TracedEntry[]; repeated: RepeatedPicks };
type ById = Map<string, TracedEntry>;

export function isRepeatable(entry: Entry): boolean {
  return (entry.data as { repeatable?: boolean } | undefined)?.repeatable === true;
}

function choiceOf(pick: string, byId: ById): Choice | undefined {
  const isPick = ({ key }: OpenChoice) => key === pick;
  const owner = byId.get(pick.split('#')[0]!)?.choices.find(isPick);
  return (owner ?? [...byId.values()].flatMap(({ choices }) => choices).find(isPick))?.choice;
}

// Why: a choice of two can take two entries whose choices have the same id.
function ownPrefix(entryId: string, pick: string, byId: ById): string {
  const choice = choiceOf(pick, byId);
  const isShared = choice?.type === 'pick' && choice.count !== 1;
  return isShared ? `${pick}-${entryId.replaceAll(':', '-')}-` : `${pick}-`;
}

function picksOf({ sources }: TracedEntry): EntryOrigin[] {
  return sources.filter(({ from }, index) => sources.findIndex((source) => source.from === from) === index);
}

function arrivalOf(source: EntryOrigin, byId: ById, below: readonly string[] = []): number {
  const ownerId = source.from.split('#')[0]!;
  const owner = byId.get(ownerId);
  const at = source.step?.at ?? choiceOf(source.from, byId)?.level ?? 1;
  return !owner || below.includes(ownerId)
    ? at
    : Math.max(at, Math.min(...owner.sources.map((next) => arrivalOf(next, byId, [...below, ownerId]))));
}

// Why: the choices of the entry itself belong to one pick, so stored characters keep their keys. It is the earliest pick
// without choices of its own, and a grant has no key to put them under.
function sharingPick(found: TracedEntry, selections: CharacterDraft['choices'], byId: ById): EntryOrigin | undefined {
  const picks = picksOf(found).filter(
    ({ from }) =>
      !from.includes('#') ||
      !found.choices.some(({ choice }) => selections[ownPrefix(found.id, from, byId) + choice.id]),
  );
  if (picks.length < 2) {
    return picks[0];
  }
  const ranks = picks.map((pick) => (pick.from.includes('#') ? arrivalOf(pick, byId) : 0));
  return picks[ranks.indexOf(Math.min(...ranks))];
}

function withoutKeysOf(id: string, choices: CharacterDraft['choices']): CharacterDraft['choices'] {
  return Object.fromEntries(Object.entries(choices).filter(([key]) => !key.startsWith(`${id}#`)));
}

// Why: the API traces an entry only once. A further pick is traced on its own, as an entry with an id that nothing else
// has, and its choices then get keys below the one of the pick.
function tracePick(
  entry: Entry,
  pick: EntryOrigin,
  prefix: string,
  character: CharacterDraft,
  find: FindEntry,
): TracedEntry[] {
  const copy: Entry = { ...entry, id: `${entry.id}@${pick.from.replace('#', '@')}` };
  // Why: the other selections are only looked up, so they are not copied, which the engine pays for.
  const choices = Object.create(character.choices) as Record<string, ChoiceSelection>;
  for (const key in character.choices) {
    if (key.startsWith(prefix)) {
      choices[choiceKey(copy.id, key.slice(prefix.length))] = character.choices[key]!;
    }
  }
  const draft = { ...character, entries: [{ id: copy.id }], additions: [], choices };
  const traced = traceEntries(draft, (id) => (id === copy.id ? copy : find(id)));
  const originOf = (source: EntryOrigin): EntryOrigin => {
    const [ownerId, choiceId] = source.from.split('#');
    const from = ownerId !== copy.id ? source.from : choiceId === undefined ? entry.id : prefix + choiceId;
    return { ...source, from, root: pick.root };
  };
  return traced.map((found) =>
    found.id === copy.id
      ? {
          ...found,
          id: entry.id,
          entry,
          sources: [pick],
          choices: found.choices.map(({ choice }) => ({
            key: prefix + choice.id,
            choice: { ...choice, feature: choice.feature ?? entry.id },
          })),
        }
      : { ...found, sources: found.sources.map(originOf) },
  );
}

function addPick(byId: ById, [own, ...brought]: TracedEntry[]): void {
  const held = byId.get(own!.id)!;
  held.grants = held.grants.concat(own!.grants);
  held.choices = held.choices.concat(own!.choices);
  const known = new Set(byId.keys());
  known.delete(own!.id);
  for (const found of brought) {
    const before = byId.get(found.id);
    if (before) {
      // Why: what an entry gives that the character already had is there already.
      const added = found.sources.filter(({ from }) => !known.has(from.split('#')[0]!) || own!.choices.some(({ key }) => key === from));
      before.sources = before.sources.concat(added);
    } else {
      byId.set(found.id, found);
    }
  }
}

/** Traces a character in whom each further pick of a repeatable entry has the choices of the entry for itself. */
export function traceCharacter(character: CharacterDraft, find: FindEntry): Trace {
  const repeated = new Map<OpenChoice['key'], RepeatedPick>();
  const byId: ById = new Map(traceEntries(character, find).map((found) => [found.id, found]));
  const done = new Map<string, Set<string>>();
  // Why: a second pick can bring entries that are picked again themselves, such as a feat of an invocation. A map also
  // goes through what is added during the loop, but not twice through an entry.
  let isOpen = true;
  while (isOpen) {
    isOpen = false;
    for (const found of byId.values()) {
      const { id, entry } = found;
      if (!entry || !isRepeatable(entry) || found.choices.length === 0) {
        continue;
      }
      let traced = done.get(id);
      if (!traced) {
        const sharing = sharingPick(found, character.choices, byId);
        if (!sharing) {
          if (found.choices.some(({ key }) => character.choices[key])) {
            return traceCharacter({ ...character, choices: withoutKeysOf(id, character.choices) }, find);
          }
          found.grants = [];
          found.choices = [];
        }
        traced = new Set(sharing ? [sharing.from] : []);
        done.set(id, traced);
      }
      for (const pick of picksOf(found)) {
        if (!traced.has(pick.from) && pick.from.includes('#')) {
          traced.add(pick.from);
          const further = tracePick(entry, pick, ownPrefix(id, pick.from, byId), character, find);
          for (const { key, choice } of further[0]!.choices) {
            repeated.set(key, { owner: id, choiceId: choice.id, pick });
          }
          addPick(byId, further);
          isOpen = true;
        }
      }
    }
  }
  return { traced: [...byId.values()], repeated };
}

export function keyOfPick(
  repeated: RepeatedPicks,
  owner: Entry['id'],
  from: string | undefined,
  choiceId: string,
): OpenChoice['key'] | undefined {
  for (const [key, own] of repeated) {
    if (own.owner === owner && own.pick.from === from && own.choiceId === choiceId) {
      return key;
    }
  }
  return undefined;
}

export function pickOfChoice(
  { sources }: Pick<TracedEntry, 'sources'>,
  key: OpenChoice['key'],
  repeated: RepeatedPicks,
): EntryOrigin {
  const own = repeated.get(key)?.pick;
  if (own) {
    return own;
  }
  const others = new Set([...repeated.values()].map(({ pick }) => pick.from));
  const sharing = sources.filter(({ from }) => !others.has(from));
  return sharing.find(({ from }) => from !== addedSource) ?? sharing[0] ?? sources[0]!;
}
