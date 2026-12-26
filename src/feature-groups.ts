import type { DerivedStats, HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import type { ActiveEntry } from './character';
import { slugOf } from './entry-rolls';
import { levelOf, ownerWhere } from './origins';
import type { CharacterSheet } from './stats';

type StatsGroup = NonNullable<DerivedStats['groups']>[number];

export type GroupedFeature = { group?: string; level: number };

const feats = 'feats';
const featsLabel = { en: 'Feats', de: 'Talente' };
const headings = { class: { en: 'Class', de: 'Klasse' }, species: { en: 'Species', de: 'Spezies' } };

type Kind = keyof typeof headings;

const kinds: readonly Kind[] = ['class', 'species'];

function isKind(type: string): type is Kind {
  return (kinds as readonly string[]).includes(type);
}

function labelOf(kind: Kind, name: LocalizedText, host: HostApiV1): LocalizedText {
  return {
    en: `${headings[kind].en}: ${host.localize(name, 'en')}`,
    de: `${headings[kind].de}: ${host.localize(name, 'de')}`,
  };
}

export function groupsOf(
  { active, entries }: CharacterSheet,
  host: HostApiV1,
): { groups: StatsGroup[]; placeOf: (found: ActiveEntry) => GroupedFeature | undefined } {
  const owners: { kind: Kind; id: string; label: LocalizedText }[] = entries.flatMap(({ entry }) =>
    isKind(entry.type)
      ? [{ kind: entry.type, id: `${entry.type}-${slugOf(entry.id)}`, label: labelOf(entry.type, entry.name, host) }]
      : [],
  );

  function placeOf({ entry, sources }: ActiveEntry): GroupedFeature {
    for (const source of sources) {
      const owner = ownerWhere(source, active, ({ entry: { type } }) => type === 'feat' || isKind(type))?.entry;
      if (entry.type === 'feat' || owner?.type === 'feat') {
        return { group: feats, level: levelOf(source, active) };
      }
      if (owner && isKind(owner.type)) {
        return { group: `${owner.type}-${slugOf(owner.id)}`, level: levelOf(source, active) };
      }
    }
    return { level: levelOf(sources[0]!, active) };
  }

  const places = new Map(
    entries
      .filter(({ entry }) => entry.type === 'feature' || entry.type === 'feat')
      .map((found) => [found, placeOf(found)]),
  );
  const used = new Set([...places.values()].map(({ group }) => group));
  const groups = [
    ...kinds.flatMap((kind) => owners.filter((owner) => owner.kind === kind)),
    { id: feats, label: featsLabel },
  ].flatMap(({ id, label }) => (used.has(id) ? [{ id, label }] : []));
  return { groups, placeOf: (found) => places.get(found) };
}
