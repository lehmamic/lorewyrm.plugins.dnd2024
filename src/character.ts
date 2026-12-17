import {
  type CharacterDraft,
  type CharacterEntry,
  type Choice,
  choiceKey,
  type Entry,
  type Grant,
  type HostApiV1,
  type ValueGrant,
} from '@dm-tool/system-api';

export type OwnedEntry = { owned: CharacterEntry; entry: Entry };

export type ClassData = {
  hitDie: number;
  savingThrows: string[];
  spellcastingAbility?: string;
  weaponProficiencies?: string[];
};

export type Grants = {
  roles: Map<string, string>;
  values: ValueGrant[];
  assignments: { values: Record<string, number>; mode: 'add' | 'set' }[];
};

export function requireEntry(host: HostApiV1, id: string): Entry {
  const entry = host.entries.get<Entry>(id);
  if (!entry) {
    throw new Error(`Unknown entry ${id}`);
  }
  return entry;
}

export function characterLevel(character: CharacterDraft): number {
  return character.level ?? 1;
}

export function proficiencyBonus(level: number): number {
  return 2 + Math.floor((Math.max(1, level) - 1) / 4);
}

export function characterEntries(character: CharacterDraft, host: HostApiV1): OwnedEntry[] {
  return character.entries.map((owned) => ({ owned, entry: requireEntry(host, owned.id) }));
}

export function classData(entries: OwnedEntry[]): ClassData {
  const found = entries.find(({ entry }) => entry.type === 'class');
  if (!found) {
    throw new Error('The character has no class.');
  }
  return found.entry.data as ClassData;
}

function reachedSteps(entry: Entry, level: number) {
  return (entry.progression?.steps ?? []).filter((step) => step.at <= level);
}

export function entryChoices(entry: Entry, level: number): Choice[] {
  return [...(entry.choices ?? []), ...reachedSteps(entry, level).flatMap((step) => step.choices ?? [])];
}

function entryGrants(entry: Entry, level: number): Grant[] {
  return [...(entry.grants ?? []), ...reachedSteps(entry, level).flatMap((step) => step.grants ?? [])];
}

export function progressionValues(entry: Entry, level: number): Record<string, number> {
  return Object.assign({}, ...reachedSteps(entry, level).map((step) => step.values ?? {})) as Record<string, number>;
}

export function collectGrants(character: CharacterDraft, entries: OwnedEntry[]): Grants {
  const level = characterLevel(character);
  const grants: Grants = { roles: new Map(), values: [], assignments: [] };

  function setRole(id: string, role: string) {
    if (role === 'expertise' || !grants.roles.has(id)) {
      grants.roles.set(id, role);
    }
  }

  function apply(ownerId: string, grant: Grant) {
    if (grant.type === 'entry' && grant.as) {
      setRole(grant.entry, grant.as);
    } else if (grant.type === 'value') {
      grants.values.push(grant);
    } else if (grant.type === 'choice') {
      choose(ownerId, grant.choice);
    }
  }

  function choose(ownerId: string, choice: Choice) {
    const selection = character.choices[choiceKey(ownerId, choice.id)];
    if (!selection) {
      return;
    }
    if (choice.type === 'pick') {
      if (choice.grantAs) {
        for (const id of selection.entries ?? []) {
          setRole(id, choice.grantAs);
        }
      }
      for (const optionId of selection.options ?? []) {
        for (const grant of choice.options?.find((option) => option.id === optionId)?.grants ?? []) {
          apply(ownerId, grant);
        }
      }
    } else if (choice.type === 'assign' && selection.assign) {
      grants.assignments.push({ values: selection.assign, mode: choice.mode ?? 'add' });
    }
  }

  for (const { owned, entry } of entries) {
    if (owned.as) {
      setRole(entry.id, owned.as);
    }
    for (const grant of entryGrants(entry, level)) {
      apply(entry.id, grant);
    }
    for (const choice of entryChoices(entry, level)) {
      choose(entry.id, choice);
    }
  }
  return grants;
}

export function proficiencyFactor(role: string | undefined): number {
  return role === 'expertise' ? 2 : role === 'proficiency' ? 1 : 0;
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
