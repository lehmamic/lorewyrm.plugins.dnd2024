import type { Entry, HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import type { ActiveEntry } from './character';
import { isItem } from './inventory';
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
  for (const { entry, classId } of entries) {
    if (!classTypes.includes(entry.type)) continue;
    const kinds = (entry.data as { spellcastingFocuses?: string[] } | undefined)?.spellcastingFocuses ?? [];
    if (entry.type !== 'class' && kinds.length === 0) continue;
    const owner = entries.find((candidate) => candidate.entry.id === classId)?.entry ?? entry;
    const known = found.get(owner.id) ?? { owner, kinds: new Set([owner.id]) };
    kinds.forEach((kind) => known.kinds.add(kind));
    found.set(owner.id, known);
  }
  return [...found.values()];
}

export function servedFocuses({ entries, inventory, attuned }: FocusSheet): ServedFocus[] {
  const classes = classFocuses(entries);
  const carried = new Set(Object.values(inventory).flatMap((item) => ('entry' in item ? [item.entry] : [])));
  return [...carried].flatMap((id) => {
    const item = entries.find(({ entry }) => entry.id === id)?.entry;
    if (!item || !isItem(item)) return [];
    const needsAttunement = item.data?.attunement === true && item.data.category !== 'staff';
    if (needsAttunement && !attuned.some((entry) => entry.id === id)) return [];
    const serving = classes.filter(({ kinds }) => focusOf(item).some((kind) => kinds.has(kind)));
    return serving.length > 0 ? [{ item, classes: serving.map(({ owner }) => owner) }] : [];
  });
}

export function spellcastingFocusText(sheet: FocusSheet, host: HostApiV1): LocalizedText | undefined {
  const served = servedFocuses(sheet);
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
