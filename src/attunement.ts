import type { Entry, Explanation, Inventory, InventoryItem } from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import { type ActiveCharacter, type ActiveEntry, entriesById, overridesOf } from './character';
import { isItem } from './inventory';
import { ownerEntryOf, ownerOf } from './origins';

export const attunedState = 'attuned';
export const attunementResource = 'attunement';

const usualPlaces = 3;

const spellcaster = 'spellcaster';
const castingRoles = ['cantrip', 'prepared', 'always-prepared', 'at-will', 'arcanum'];

type Requirement =
  | { kind: 'none' }
  | { kind: 'anyone' }
  | { kind: 'some'; keys: readonly [string, ...string[]] };

export type Attunement = 'works' | 'open' | 'locked' | 'full';

type CompendiumItem = Extract<InventoryItem, { entry: string }>;

const en = {
  spellcaster: 'spellcaster',
  attunedTo: (name: string) => `a creature attuned to “${name}”`,
  or: 'or',
  onlyBy: (who: string) => `Attunement only by: ${who}.`,
};

const de: typeof en = {
  spellcaster: 'Zauberwirker',
  attunedTo: (name) => `ein Wesen, das auf „${name}“ eingestimmt ist`,
  or: 'oder',
  onlyBy: (who) => `Einstimmung nur durch: ${who}.`,
};

export function requirementOf(entry: Entry | null | undefined): Requirement {
  const { attunement, attunementBy } = (entry?.data ?? {}) as { attunement?: unknown; attunementBy?: unknown };
  if (attunement !== true) {
    return { kind: 'none' };
  }
  const [first, ...more] =
    typeof attunementBy === 'object' && attunementBy !== null
      ? Object.entries(attunementBy).flatMap(([key, value]) => (value === true ? [key] : []))
      : [];
  return first === undefined ? { kind: 'anyone' } : { kind: 'some', keys: [first, ...more] };
}

function ownEntries(active: ActiveCharacter) {
  const byId = entriesById(active.entries);
  const isWithoutItem = (source: ActiveEntry['sources'][number], seen: ReadonlySet<string>): boolean => {
    const id = ownerOf(source);
    if (seen.has(id)) {
      return false;
    }
    const owner = ownerEntryOf(source, active);
    if (!owner) {
      return true;
    }
    return !isItem(owner) && (byId.get(id)?.sources.some((next) => isWithoutItem(next, new Set([...seen, id]))) ?? true);
  };
  return { byId, isWithoutItem: (source: ActiveEntry['sources'][number]) => isWithoutItem(source, new Set()) };
}

function metKeys(attunedItems: ReadonlySet<string>, active: ActiveCharacter) {
  const { byId, isWithoutItem } = ownEntries(active);
  const casts = active.entries.some(({ entry, sources }) => {
    if (entry.type === 'spell') {
      return sources.some((source) => castingRoles.includes(source.role ?? '') && isWithoutItem(source));
    }
    const isCastingClass =
      (entry.type === 'class' || entry.type === 'subclass') &&
      !!(entry.data as { spellcastingAbility?: string } | undefined)?.spellcastingAbility;
    return isCastingClass && sources.some(isWithoutItem);
  });
  return (key: string, itself: string): boolean => {
    if (key === spellcaster) {
      return casts;
    }
    const found = byId.get(key);
    return (
      (!!found && !isItem(found.entry) && found.sources.some(isWithoutItem)) ||
      (key !== itself && attunedItems.has(key))
    );
  };
}

function inWords(key: string): string {
  return key
    .split(':')
    .at(-1)!
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function reasonFor(keys: readonly string[], { find }: ActiveCharacter): Explanation {
  const inLanguage = (locale: 'en' | 'de') => {
    const texts = locale === 'de' ? de : en;
    const names = keys.map((key) => {
      if (key === spellcaster) {
        return texts.spellcaster;
      }
      const entry = find(key);
      const name = entry ? (entry.name[locale] ?? entry.name.en!) : inWords(key);
      return isItem({ type: entry?.type ?? key.split(':')[1] ?? '' }) ? texts.attunedTo(name) : name;
    });
    const last = names.pop()!;
    return withinLimit(texts.onlyBy(names.length > 0 ? `${names.join(', ')} ${texts.or} ${last}` : last));
  };
  return { en: inLanguage('en'), de: inLanguage('de') };
}

function withLocks(inventory: Inventory, active: ActiveCharacter, attunedItems: ReadonlySet<string>): Inventory {
  const isMet = metKeys(attunedItems, active);
  const resolve = (item: CompendiumItem): CompendiumItem => {
    const { states, stateLocks: _, ...rest } = item;
    const requirement = requirementOf(active.find(item.entry));
    if (requirement.kind === 'none') {
      return rest;
    }
    const isLocked = requirement.kind === 'some' && !requirement.keys.some((key) => isMet(key, item.entry));
    return {
      ...rest,
      states: { [attunedState]: states?.[attunedState] === true },
      ...(isLocked ? { stateLocks: { [attunedState]: reasonFor(requirement.keys, active) } } : {}),
    };
  };
  return Object.fromEntries(
    Object.entries(inventory).map(([id, item]) => [id, 'entry' in item ? resolve(item) : item]),
  );
}

export function withAttunement(inventory: Inventory, active: ActiveCharacter): Inventory {
  const isAttuned = (item: Inventory[string]): item is CompendiumItem =>
    'entry' in item && item.states?.[attunedState] === true;
  const attuned = Object.values(inventory).filter(isAttuned).map(({ entry }) => entry);
  const unlocked = withLocks(inventory, active, new Set(attuned));
  const attunements = attunementsOf(unlocked, active);
  const working = Object.entries(unlocked).flatMap(([row, item]) =>
    isAttuned(item) && attunements.get(row) === 'works' ? [item.entry] : [],
  );
  return withLocks(inventory, active, new Set(working));
}

export function attunementPlaces({ entries }: Pick<ActiveCharacter, 'entries'>): number {
  const granted = entries
    .filter((found) => found.grants.length > 0 && !isItem(found.entry))
    .flatMap(({ grants }) =>
      grants.flatMap((grant) =>
        grant.type === 'resource' && grant.resource === attunementResource ? [grant.max] : [],
      ),
    );
  return Math.max(usualPlaces, ...granted);
}

export function attunementsOf(inventory: Inventory, active: ActiveCharacter): Map<string, Attunement> {
  const places = overridesOf(active.character)[`${attunementResource}.max`] ?? attunementPlaces(active);
  const attuned = new Set<string>();
  const attunementOf = ({ entry, states, stateLocks }: CompendiumItem): Attunement => {
    if (states?.[attunedState] === undefined) {
      return 'works';
    }
    if (stateLocks?.[attunedState]) {
      return 'locked';
    }
    if (!states[attunedState]) {
      return 'open';
    }
    if (!attuned.has(entry) && attuned.size >= places) {
      return 'full';
    }
    attuned.add(entry);
    return 'works';
  };
  return new Map(
    Object.entries(inventory).flatMap(([row, item]) => ('entry' in item ? [[row, attunementOf(item)] as const] : [])),
  );
}
