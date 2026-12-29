import {
  type CharacterDraft,
  type CharacterEntry,
  choiceKey,
  type ChoiceSelection,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type Grant,
  type HostApiV1,
  type OpenChoice,
  ownedSource,
  type ValueGrant,
} from '@lorewyrm/plugin-api';

import type { Attunement } from './attunement';
import { type RepeatedPicks, traceCharacter } from './repeated-entries';

export type ActiveEntry = {
  entry: Entry;
  sources: EntryOrigin[];
  grants: Grant[];
  choices: OpenChoice[];
  equipped: boolean;
  dormant?: Exclude<Attunement, 'works'>;
};

export type ClassData = {
  hitDie: number;
  savingThrows: string[];
  spellcastingAbility?: string;
  weaponProficiencies?: string[];
  primaryAbilities?: string[];
  standardArray?: Partial<Record<string, number>>;
};

type LinkedChoice = { choice: string; sameAs: string };

const noLinks: LinkedChoice[] = [];

export type ActiveCharacter = {
  character: CharacterDraft;
  level: number;
  entries: ActiveEntry[];
  linkedKeys: Set<string>;
  repeated: RepeatedPicks;
  unknownIds: string[];
  find: FindEntry;
};

const linkRounds = 3;

export function characterLevel(character: CharacterDraft): number {
  return character.level ?? 1;
}

export function proficiencyBonus(level: number): number {
  return 2 + Math.floor((Math.max(1, level) - 1) / 4);
}

export function overridesOf(character: CharacterDraft): Record<string, number> {
  return character.play?.overrides ?? {};
}

function cachedFind(host: HostApiV1): FindEntry {
  const known = new Map<string, Entry | null>();
  return (id) => {
    const cached = known.get(id);
    if (cached !== undefined) {
      return cached;
    }
    const entry = host.entries.get<Entry>(id);
    known.set(id, entry);
    return entry;
  };
}

export function ownedEntries(entries: readonly CharacterEntry[]): CharacterEntry[] {
  return entries.flatMap((entry) => [entry, ...ownedEntries(entry.children ?? [])]);
}

export function linkedChoices(entry: Entry): LinkedChoice[] {
  return (entry.data as { linkedChoices?: LinkedChoice[] } | undefined)?.linkedChoices ?? noLinks;
}

function calculate(draft: CharacterDraft, find: FindEntry): ActiveCharacter {
  const linkedKeys = new Set<string>();
  let character = draft;

  const applyLinks = (entries: readonly (Entry | null)[]): 'unchanged' | 'changed' => {
    const added: { key: string; selection: ChoiceSelection | undefined }[] = [];
    for (const entry of entries) {
      for (const { choice, sameAs } of entry ? linkedChoices(entry) : noLinks) {
        const key = choiceKey(entry!.id, choice);
        if (!linkedKeys.has(key)) {
          added.push({ key, selection: character.choices[choiceKey(entry!.id, sameAs)] });
          linkedKeys.add(key);
        }
      }
    }
    if (added.every(({ key, selection }) => character.choices[key] === selection)) {
      return 'unchanged';
    }
    const choices = { ...character.choices };
    for (const { key, selection } of added) {
      delete choices[key];
      if (selection) {
        choices[key] = selection;
      }
    }
    character = { ...character, choices };
    return 'changed';
  };

  // Why: a trace is what costs the engine of the server most. The links of the own entries, such as a species, are known before it.
  applyLinks(draft.entries.map(({ id }) => find(id)));
  let { traced, repeated } = traceCharacter(character, find);
  for (let round = 0; round < linkRounds; round++) {
    if (applyLinks(traced.map(({ entry }) => entry)) === 'unchanged') {
      break;
    }
    ({ traced, repeated } = traceCharacter(character, find));
  }

  const equipped = new Set(ownedEntries(draft.entries).flatMap(({ id, as }) => (as === 'equipped' ? id : [])));
  // Why: loops without callbacks, because every entry passes here and the engine pays for each call.
  const active: ActiveEntry[] = [];
  for (const { entry, sources, grants, choices } of traced) {
    if (entry) {
      active.push({ entry, sources, grants, choices, equipped: equipped.has(entry.id) });
    }
  }
  const unknownIds = traced
    .filter(({ entry, sources }) => !entry && sources.some(({ from }) => from === ownedSource))
    .map(({ id }) => id);
  return {
    character,
    level: characterLevel(character),
    entries: active,
    linkedKeys,
    repeated,
    unknownIds,
    find,
  };
}

export function activeCharacter(
  draft: CharacterDraft,
  host: HostApiV1,
  { isTolerant = false }: { isTolerant?: boolean } = {},
): ActiveCharacter {
  const active = calculate(draft, cachedFind(host));
  if (active.unknownIds.length > 0 && !isTolerant) {
    throw new Error(`Unknown entry ${active.unknownIds[0]}`);
  }
  return active;
}

/** The character with the choices that it had before the open workflow. */
export function withChoices({ character, find }: ActiveCharacter, choices: CharacterDraft['choices']): ActiveCharacter {
  return calculate({ ...character, choices }, find);
}

export function atLevel({ character, find }: ActiveCharacter, level: number): ActiveCharacter {
  return calculate({ ...character, level }, find);
}

export function classData(entries: readonly ActiveEntry[]): ClassData {
  const found = entries.find(({ entry }) => entry.type === 'class');
  if (!found) {
    throw new Error('The character has no class.');
  }
  return found.entry.data as ClassData;
}

export function progressionValue(entry: Entry, level: number, key: string): number | undefined {
  const steps = entry.progression?.steps ?? [];
  return steps.findLast(({ at, values }) => at <= level && values?.[key] !== undefined)?.values?.[key];
}

export function progressionValues(entry: Entry, level: number): Record<string, number> {
  return Object.assign(
    {},
    ...(entry.progression?.steps ?? []).filter((step) => step.at <= level).map((step) => step.values ?? {}),
  ) as Record<string, number>;
}

const typed = new WeakMap<readonly ActiveEntry[], Map<string, readonly ActiveEntry[]>>();

export function entriesOfTypes(entries: readonly ActiveEntry[], types: readonly string[]): readonly ActiveEntry[] {
  const known = typed.get(entries) ?? new Map<string, readonly ActiveEntry[]>();
  typed.set(entries, known);
  const key = types.join();
  const found = known.get(key) ?? entries.filter(({ entry }) => types.includes(entry.type));
  known.set(key, found);
  return found;
}

type RoleHolder = { entry: Entry; froms: string[] };

const holders = new WeakMap<readonly ActiveEntry[], Map<string, RoleHolder[]>>();

export function holdersOf(entries: readonly ActiveEntry[], roles: readonly string[]): RoleHolder[] {
  const known = holders.get(entries) ?? new Map<string, RoleHolder[]>();
  holders.set(entries, known);
  const key = roles.join();
  let found = known.get(key);
  if (!found) {
    found = [];
    // Why: loops without callbacks, because every entry passes here for each role and the engine pays for each call.
    for (const { entry, sources } of entries) {
      let froms: string[] | undefined;
      for (const { from, role } of sources) {
        if (role !== undefined && roles.includes(role)) {
          (froms ??= []).push(from);
        }
      }
      if (froms) {
        found.push({ entry, froms });
      }
    }
    known.set(key, found);
  }
  return found;
}

const activeById = new WeakMap<readonly ActiveEntry[], ReadonlyMap<string, ActiveEntry>>();

export function entriesById(entries: readonly ActiveEntry[]): ReadonlyMap<string, ActiveEntry> {
  const byId = activeById.get(entries) ?? new Map(entries.map((found) => [found.entry.id, found]));
  activeById.set(entries, byId);
  return byId;
}

const fromsOfHolders = new WeakMap<readonly RoleHolder[], Map<string, string[]>>();

export function fromsById(entries: readonly ActiveEntry[], roles: readonly string[]): ReadonlyMap<string, string[]> {
  const found = holdersOf(entries, roles);
  const froms = fromsOfHolders.get(found) ?? new Map(found.map(({ entry, froms }) => [entry.id, froms]));
  fromsOfHolders.set(found, froms);
  return froms;
}

export function idsWithRole(entries: readonly ActiveEntry[], roles: readonly string[]): string[] {
  return holdersOf(entries, roles).map(({ entry }) => entry.id);
}

export function hasRole(entries: readonly ActiveEntry[], id: string, role: string): boolean {
  return entries.some(({ entry, sources }) => entry.id === id && sources.some((source) => source.role === role));
}

export function valueGrants(entries: readonly ActiveEntry[]): ValueGrant[] {
  return entries.flatMap(({ grants }) => grants.filter((grant) => grant.type === 'value'));
}

export function maxScoreOf(entry: Entry): number | undefined {
  return (entry.data as { maxScore?: number } | undefined)?.maxScore;
}

export function scoreAssignments({ character, entries }: ActiveCharacter) {
  return entries.flatMap(({ entry, choices }) =>
    choices.flatMap(({ key, choice }) => {
      const values = character.choices[key]?.assign;
      return choice.type === 'assign' && values
        ? [{ values, mode: choice.mode ?? 'add', maxScore: maxScoreOf(entry) }]
        : [];
    }),
  );
}

export function proficiencyFactor(entries: readonly ActiveEntry[], id: string): number {
  return hasRole(entries, id, 'expertise') ? 2 : hasRole(entries, id, 'proficiency') ? 1 : 0;
}

export function applyValue(values: Record<string, number>, grant: ValueGrant, fallback = 0) {
  const current = values[grant.target] ?? fallback;
  switch (grant.mode ?? 'add') {
    case 'set':
      values[grant.target] = grant.amount;
      break;
    case 'min':
      values[grant.target] = Math.max(current, grant.amount);
      break;
    case 'max':
      values[grant.target] = Math.min(current, grant.amount);
      break;
    default:
      values[grant.target] = current + grant.amount;
  }
}
