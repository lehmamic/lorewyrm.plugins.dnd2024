import {
  type CharacterDraft,
  type CharacterEntry,
  choiceKey,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type Grant,
  type HostApiV1,
  type OpenChoice,
  ownedSource,
  traceEntries,
  type ValueGrant,
} from '@lorewyrm/plugin-api';

import { choicesPerPick } from './repeated-feats';

export type ActiveEntry = {
  entry: Entry;
  sources: EntryOrigin[];
  grants: Grant[];
  choices: OpenChoice[];
  equipped: boolean;
};

export type ClassData = {
  hitDie: number;
  savingThrows: string[];
  spellcastingAbility?: string;
  weaponProficiencies?: string[];
};

type LinkedChoice = { choice: string; sameAs: string };

export type ActiveCharacter = {
  character: CharacterDraft;
  level: number;
  entries: ActiveEntry[];
  linkedKeys: Set<string>;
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

function linkedChoices(entry: Entry): LinkedChoice[] {
  return (entry.data as { linkedChoices?: LinkedChoice[] } | undefined)?.linkedChoices ?? [];
}

export function activeCharacter(
  draft: CharacterDraft,
  host: HostApiV1,
  { isTolerant = false }: { isTolerant?: boolean } = {},
): ActiveCharacter {
  const find = cachedFind(host);
  const linkedKeys = new Set<string>();
  let character = draft;
  let traced = traceEntries(character, find);

  for (let round = 0; round < linkRounds; round++) {
    const links = traced.flatMap(({ entry }) =>
      entry
        ? linkedChoices(entry).map(({ choice, sameAs }) => ({
            key: choiceKey(entry.id, choice),
            selection: character.choices[choiceKey(entry.id, sameAs)],
          }))
        : [],
    );
    const added = links.filter(({ key }) => !linkedKeys.has(key));
    if (added.length === 0) {
      break;
    }
    const choices = { ...character.choices };
    for (const { key, selection } of added) {
      linkedKeys.add(key);
      delete choices[key];
      if (selection) {
        choices[key] = selection;
      }
    }
    character = { ...character, choices };
    traced = traceEntries(character, find);
  }

  const owned = ownedEntries(draft.entries);
  const unknownIds = traced
    .filter(({ entry, sources }) => !entry && sources.some(({ from }) => from === ownedSource))
    .map(({ id }) => id);
  if (unknownIds.length > 0 && !isTolerant) {
    throw new Error(`Unknown entry ${unknownIds[0]}`);
  }
  return {
    character,
    level: characterLevel(character),
    entries: traced.flatMap(({ entry, sources, grants, choices }) =>
      entry
        ? [
            {
              entry,
              sources,
              grants,
              choices: choicesPerPick({ entry, sources, choices }, character.choices),
              equipped: owned.some(({ id, as }) => id === entry.id && as === 'equipped'),
            },
          ]
        : [],
    ),
    linkedKeys,
    unknownIds,
    find,
  };
}

export function classData(entries: readonly ActiveEntry[]): ClassData {
  const found = entries.find(({ entry }) => entry.type === 'class');
  if (!found) {
    throw new Error('The character has no class.');
  }
  return found.entry.data as ClassData;
}

export function progressionValues(entry: Entry, level: number): Record<string, number> {
  return Object.assign(
    {},
    ...(entry.progression?.steps ?? []).filter((step) => step.at <= level).map((step) => step.values ?? {}),
  ) as Record<string, number>;
}

export function idsWithRole(entries: readonly ActiveEntry[], roles: readonly string[], exceptFrom?: string): string[] {
  return entries
    .filter(({ sources }) =>
      sources.some(({ from, role }) => from !== exceptFrom && role !== undefined && roles.includes(role)),
    )
    .map(({ entry }) => entry.id);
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
