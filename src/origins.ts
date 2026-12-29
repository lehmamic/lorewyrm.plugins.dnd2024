import type { Entry, EntryOrigin, HostApiV1 } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById } from './character';

const en = {
  kinds: { species: 'Species', class: 'Class', subclass: 'Subclass', feat: 'Feat', background: 'Background' },
  sheet: 'Character sheet',
};

const de: typeof en = {
  kinds: { species: 'Spezies', class: 'Klasse', subclass: 'Unterklasse', feat: 'Talent', background: 'Hintergrund' },
  sheet: 'Charakterbogen',
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

type OriginKind = keyof typeof en.kinds;

function isKind(type: string): type is OriginKind {
  return Object.hasOwn(en.kinds, type);
}

export const originKinds = Object.keys(en.kinds).filter(isKind);

export function ownerOf({ from }: Pick<EntryOrigin, 'from'>, { repeated }: Pick<ActiveCharacter, 'repeated'>): string {
  const again = repeated.get(from);
  if (again) {
    return again.owner;
  }
  const end = from.indexOf('#');
  return end < 0 ? from : from.slice(0, end);
}

// An origin such as `owned` or `create#languages` names no entry, and the server refuses to look it up.
export function ownerEntryOf(source: EntryOrigin, active: ActiveCharacter): Entry | null {
  const id = ownerOf(source, active);
  return id.includes(':') ? active.find(id) : null;
}

export function isGrant({ from }: EntryOrigin): boolean {
  return !from.includes('#');
}

export function ownerWhere(
  source: Pick<EntryOrigin, 'from'>,
  active: ActiveCharacter,
  isWanted: (found: ActiveEntry) => boolean,
): ActiveEntry | undefined {
  const seen = new Set<string>();
  let id = ownerOf(source, active);
  while (!seen.has(id)) {
    seen.add(id);
    const found = entriesById(active.entries).get(id);
    if (!found) {
      return undefined;
    }
    if (isWanted(found)) {
      return found;
    }
    id = ownerOf(found.sources[0]!, active);
  }
  return undefined;
}

type EntryLevels = Map<string, number>;

const entryLevels = new WeakMap<readonly ActiveEntry[], EntryLevels>();

function arrivalOf(source: EntryOrigin, levels: EntryLevels, active: ActiveCharacter): number {
  const again = active.repeated.get(source.from);
  if (again) {
    return arrivalOf(again.pick, levels, active);
  }
  const ownerId = ownerOf(source, active);
  let at = source.step?.at;
  if (at === undefined && !isGrant(source)) {
    const choiceId = source.from.slice(ownerId.length + 1);
    at = ownerEntryOf(source, active)?.choices?.find(({ id }) => id === choiceId)?.level;
  }
  return Math.max(at ?? 1, levels.get(ownerId) ?? 1);
}

function levelsOf(active: ActiveCharacter): EntryLevels {
  const known = entryLevels.get(active.entries);
  if (known) {
    return known;
  }
  const levels: EntryLevels = new Map(active.entries.map(({ entry }) => [entry.id, Infinity]));
  // Why: entries can grant each other, so the levels go down from Infinity until none changes.
  let isSettled = false;
  while (!isSettled) {
    isSettled = true;
    for (const { entry, sources } of active.entries) {
      let level = Infinity;
      for (const source of sources) {
        level = Math.min(level, arrivalOf(source, levels, active));
      }
      if (level < levels.get(entry.id)!) {
        levels.set(entry.id, level);
        isSettled = false;
      }
    }
  }
  entryLevels.set(active.entries, levels);
  return levels;
}

export function arrivalLevel(id: string, active: ActiveCharacter): number {
  return levelsOf(active).get(id) ?? 1;
}

export function levelOf(source: EntryOrigin, active: ActiveCharacter): number {
  return arrivalOf(source, levelsOf(active), active);
}

export function originKindOf(source: EntryOrigin, active: ActiveCharacter): OriginKind | undefined {
  const type = ownerWhere(source, active, ({ entry }) => isKind(entry.type))?.entry.type;
  return type !== undefined && isKind(type) ? type : undefined;
}

export function namedOrigin(source: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string | undefined {
  const owner = ownerWhere(source, active, ({ entry }) => isKind(entry.type));
  if (!owner) {
    return undefined;
  }
  const { type, name } = owner.entry;
  return isKind(type) ? `${textsOf(host).kinds[type]} ${host.localize(name)}` : undefined;
}

const originsByOwner = new WeakMap<readonly ActiveEntry[], Map<string, string>>();

export function originOf(source: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string {
  const known = originsByOwner.get(active.entries) ?? new Map<string, string>();
  originsByOwner.set(active.entries, known);
  const place = `${host.locale} ${ownerOf(source, active)}`;
  const origin = known.get(place) ?? namedOrigin(source, active, host) ?? textsOf(host).sheet;
  known.set(place, origin);
  return origin;
}
