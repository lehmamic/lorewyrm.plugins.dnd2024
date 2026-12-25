import type { EntryOrigin, HostApiV1 } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';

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

function isKind(type: string): type is keyof typeof en.kinds {
  return Object.hasOwn(en.kinds, type);
}

function ownerOf({ from }: EntryOrigin): string {
  return from.split('#')[0]!;
}

export function isGrant({ from }: EntryOrigin): boolean {
  return !from.includes('#');
}

export function namedOrigin(source: EntryOrigin, { entries }: ActiveCharacter, host: HostApiV1): string | undefined {
  const texts = textsOf(host);
  const seen = new Set<string>();
  let id = ownerOf(source);
  while (!seen.has(id)) {
    seen.add(id);
    const found = entries.find(({ entry }) => entry.id === id);
    if (!found) {
      break;
    }
    const { type, name } = found.entry;
    if (isKind(type)) {
      return `${texts.kinds[type]} ${host.localize(name)}`;
    }
    id = ownerOf(found.sources[0]!);
  }
  return undefined;
}

export function originOf(source: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string {
  return namedOrigin(source, active, host) ?? textsOf(host).sheet;
}
