import type { Entry, EntryOrigin, HostApiV1 } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById, idsWithRole, levelReached } from './character';
import type { Leveled } from './class-levels';
import { isGrant, splitPickKey } from './repeated-entries';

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

// Why: no parameters taken apart in the functions that run for each source, because the engine pays for it at each call.
export function ownerOf(source: Pick<EntryOrigin, 'from'>): string {
  const end = source.from.indexOf('#');
  return end < 0 ? source.from : source.from.slice(0, end);
}

// An origin such as `owned` or `create#languages` names no entry, and the server refuses to look it up.
export function ownerEntryOf(source: EntryOrigin, active: ActiveCharacter): Entry | null {
  const id = ownerOf(source);
  return id.includes(':') ? active.find(id) : null;
}

export function classOf(source: Pick<EntryOrigin, 'from'>, active: ActiveCharacter): string | undefined {
  return entriesById(active.entries).get(ownerOf(source))?.classId;
}

export function ownerWhere(
  source: Pick<EntryOrigin, 'from'>,
  active: ActiveCharacter,
  isWanted: (found: ActiveEntry) => boolean,
): ActiveEntry | undefined {
  const seen = new Set<string>();
  let id = ownerOf(source);
  while (!seen.has(id)) {
    seen.add(id);
    const found = entriesById(active.entries).get(id);
    if (!found) {
      return undefined;
    }
    if (isWanted(found)) {
      return found;
    }
    id = ownerOf(found.sources[0]!);
  }
  return undefined;
}

const arrivalLevels = new WeakMap<readonly ActiveEntry[], Map<string, number>>();

function arrivalOf(source: EntryOrigin, active: ActiveCharacter, below: readonly string[]): number {
  const ownerId = ownerOf(source);
  let at = source.step?.at;
  if (at === undefined && !isGrant(source)) {
    const choiceId = splitPickKey(source.from).base.slice(ownerId.length + 1);
    at = ownerEntryOf(source, active)?.choices?.find(({ id }) => id === choiceId)?.level;
  }
  const owner = entriesById(active.entries).get(ownerId);
  return Math.max(owner && at !== undefined ? levelReached(active, owner, at) : (at ?? 1), arrivalBelow(ownerId, active, below));
}

// Why: entries can grant each other, and a way that comes back to an entry never gives it at an earlier level.
function arrivalBelow(id: string, active: ActiveCharacter, below: readonly string[]): number {
  if (below.includes(id)) {
    return Infinity;
  }
  const found = entriesById(active.entries).get(id);
  if (!found) {
    return 1;
  }
  if (found.entry.type === 'class') {
    return levelReached(active, found, 1);
  }
  let levels = arrivalLevels.get(active.entries);
  if (!levels) {
    levels = new Map();
    arrivalLevels.set(active.entries, levels);
  }
  const known = levels.get(id);
  if (known !== undefined) {
    return known;
  }
  const path = below.concat(id);
  let level = Infinity;
  for (let index = 0; index < found.sources.length; index++) {
    const arrival = arrivalOf(found.sources[index]!, active, path);
    level = arrival < level ? arrival : level;
  }
  // Why: below another entry, the level can lack a way that comes back to that one.
  if (below.length === 0) {
    levels.set(id, level);
  }
  return level;
}

export function arrivalLevel(id: string, active: ActiveCharacter): number {
  return arrivalBelow(id, active, []);
}

const sourceLevels = new WeakMap<readonly ActiveEntry[], Map<string, number>>();

// Why: many entries come from one origin, and its level depends only on where and at which step it is.
export function levelOf(source: EntryOrigin, active: ActiveCharacter): number {
  let levels = sourceLevels.get(active.entries);
  if (!levels) {
    levels = new Map();
    sourceLevels.set(active.entries, levels);
  }
  const key = source.step?.at === undefined ? source.from : `${source.from} ${source.step.at}`;
  let level = levels.get(key);
  if (level === undefined) {
    level = arrivalOf(source, active, []);
    levels.set(key, level);
  }
  return level;
}

export function heldWithRole(
  active: ActiveCharacter,
  roles: readonly string[],
  { classId, until }: Omit<Leveled, 'level'>,
): string[] {
  const held = idsWithRole(active.entries, roles, classId);
  return until === undefined
    ? held
    : held.filter((id) =>
        entriesById(active.entries)
          .get(id)!
          .sources.some((source) => roles.includes(source.role ?? '') && levelOf(source, active) <= until),
      );
}

export function originEntryOf(source: EntryOrigin, active: ActiveCharacter): Entry | undefined {
  return ownerWhere(source, active, ({ entry }) => isKind(entry.type))?.entry;
}

export function originKindOf(source: EntryOrigin, active: ActiveCharacter): OriginKind | undefined {
  const type = originEntryOf(source, active)?.type;
  return type !== undefined && isKind(type) ? type : undefined;
}

export function namedOrigin(source: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string | undefined {
  const owner = originEntryOf(source, active);
  if (!owner) {
    return undefined;
  }
  const { type, name } = owner;
  return isKind(type) ? `${textsOf(host).kinds[type]} ${host.localize(name)}` : undefined;
}

const originsByOwner = new WeakMap<readonly ActiveEntry[], Map<string, string>>();

export function originOf(source: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string {
  const known = originsByOwner.get(active.entries) ?? new Map<string, string>();
  originsByOwner.set(active.entries, known);
  const place = `${host.locale} ${ownerOf(source)}`;
  const origin = known.get(place) ?? namedOrigin(source, active, host) ?? textsOf(host).sheet;
  known.set(place, origin);
  return origin;
}
