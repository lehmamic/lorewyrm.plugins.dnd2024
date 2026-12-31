import type { Entry, HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import { type ActiveEntry, entriesById } from './character';
import { isItem } from './inventory';
import { isFocusUnattuned } from './item-kinds';
import type { CharacterSheet } from './stats';

type FocusSheet = Pick<CharacterSheet, 'entries' | 'inventory' | 'attuned'>;

export type ServedFocus = { item: Entry; classes: Entry[] };

const textLimit = 500;
const classTypes = ['class', 'subclass', 'feature'];

function focusOf({ data }: Entry): string[] {
  return (data as { spellcastingFocus?: string[] } | undefined)?.spellcastingFocus ?? [];
}

function classFocuses(entries: readonly ActiveEntry[]): { owner: Entry; kinds: Set<string> }[] {
  const found = new Map<string, { owner: Entry; kinds: Set<string> }>();
  const byId = entriesById(entries);
  const [first, ...others] = entries.filter(({ entry }) => entry.type === 'class');
  const onlyClass = others.length === 0 ? first?.entry : undefined;
  for (const { entry, classId } of entries) {
    if (!classTypes.includes(entry.type)) continue;
    const kinds = (entry.data as { spellcastingFocuses?: string[] } | undefined)?.spellcastingFocuses ?? [];
    if (entry.type !== 'class' && kinds.length === 0) continue;
    const owner = (classId === undefined ? onlyClass : byId.get(classId)?.entry) ?? entry;
    const known = found.get(owner.id) ?? { owner, kinds: new Set([owner.id]) };
    kinds.forEach((kind) => known.kinds.add(kind));
    found.set(owner.id, known);
  }
  return [...found.values()];
}

export function servedFocuses({ entries, inventory, attuned }: FocusSheet): ServedFocus[] {
  const classes = classFocuses(entries);
  const byId = entriesById(entries);
  const carried = new Set(Object.values(inventory).flatMap((item) => ('entry' in item ? [item.entry] : [])));
  return [...carried].flatMap((id) => {
    const item = byId.get(id)?.entry;
    if (!item || !isItem(item)) return [];
    if (!isFocusUnattuned(item) && !attuned.some((entry) => entry.id === id)) return [];
    const serving = classes.filter(({ kinds }) => focusOf(item).some((kind) => kinds.has(kind)));
    return serving.length > 0 ? [{ item, classes: serving.map(({ owner }) => owner) }] : [];
  });
}

export function spellcastingFocusText(served: readonly ServedFocus[], host: HostApiV1): LocalizedText | undefined {
  if (served.length === 0) return undefined;
  const linesIn = (locale: string, label: (names: string) => string) =>
    withinLimit(
      served
        .map(({ item, classes }) => {
          const names = classes.map(({ name }) => host.localize(name, locale)).join(', ');
          return `${host.localize(item.name, locale)}: ${label(names)}`;
        })
        .join('\n'),
      textLimit,
    );
  return {
    en: linesIn('en', (names) => `Spellcasting Focus for ${names}`),
    de: linesIn('de', (names) => `Zauberfokus für ${names}`),
  };
}
