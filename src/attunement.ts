import type { Entry, Explanation, Inventory, InventoryItem } from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import type { ActiveCharacter, ActiveEntry } from './character';
import { isItem } from './inventory';
import { ownerEntryOf, ownerOf } from './origins';

export const attunedState = 'attuned';
export const attunementPlaces = 3;

const spellcaster = 'spellcaster';
const castingRoles = ['cantrip', 'prepared', 'always-prepared', 'at-will', 'arcanum'];

type Requirement =
  | { kind: 'none' }
  | { kind: 'anyone' }
  | { kind: 'some'; keys: readonly [string, ...string[]] };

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

function ownEntries(active: ActiveCharacter, entries: readonly ActiveEntry[]) {
  const byId = new Map(entries.map((found) => [found.entry.id, found]));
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

function metKeys(inventory: Inventory, active: ActiveCharacter, entries: readonly ActiveEntry[]) {
  const { byId, isWithoutItem } = ownEntries(active, entries);
  const casts = entries.some(({ entry, sources }) => {
    if (entry.type === 'spell') {
      return sources.some((source) => castingRoles.includes(source.role ?? '') && isWithoutItem(source));
    }
    const isCastingClass =
      (entry.type === 'class' || entry.type === 'subclass') &&
      !!(entry.data as { spellcastingAbility?: string } | undefined)?.spellcastingAbility;
    return isCastingClass && sources.some(isWithoutItem);
  });
  const attunedItems = new Set(
    Object.values(inventory).flatMap((item) =>
      'entry' in item && item.states?.[attunedState] === true && requirementOf(active.find(item.entry)).kind !== 'none'
        ? [item.entry]
        : [],
    ),
  );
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

export function withAttunement(
  inventory: Inventory,
  active: ActiveCharacter,
  entries: readonly ActiveEntry[],
): Inventory {
  const isMet = metKeys(inventory, active, entries);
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
