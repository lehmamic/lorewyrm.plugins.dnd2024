import { type Entry, type EntryFilter, matchesFilter, type Roll } from '@lorewyrm/plugin-api';

import table from './candidates.json';

export type Facts = {
  tags: readonly string[];
  castingTime?: string;
  rangeFeet?: number;
  rolls?: readonly Roll[];
  cr?: number;
  fly?: boolean;
};

type EntryData = { castingTime?: string; rangeFeet?: number; cr?: number; speed?: { fly?: number } };

type Row = [id: string, tags: string, facts?: { castingTime?: string; cr?: number; fly?: boolean }];

const rowsOfType = table as unknown as Record<string, Row[]>;

export function factsOfEntry({ type, tags = [], data, rolls }: Entry): Facts {
  const found = (data ?? {}) as EntryData;
  if (type === 'spell') {
    return { tags, rolls, castingTime: found.castingTime, rangeFeet: found.rangeFeet };
  }
  return type === 'monster' ? { tags, rolls, cr: found.cr, fly: !!found.speed?.fly } : { tags, rolls };
}

let factsOfRows: Map<string, Facts> | undefined;

export function factsOfCandidate(id: string): Facts | undefined {
  factsOfRows ??= new Map(
    Object.entries(rowsOfType).flatMap(([type, rows]) =>
      rows.map(([row, tags, facts]): [string, Facts] => [
        row,
        { tags: tags.split(' '), ...(type === 'spell' ? { castingTime: 'Action' } : {}), ...facts },
      ]),
    ),
  );
  return factsOfRows.get(id);
}

const matching = new Map<string, readonly string[]>();

export function candidateIds({ exceptIds, ...filter }: EntryFilter): readonly string[] {
  if (filter.ids) {
    return filter.ids;
  }
  const key = JSON.stringify(filter);
  let found = matching.get(key);
  if (!found) {
    found = (filter.types ?? Object.keys(rowsOfType)).flatMap((type) =>
      (rowsOfType[type] ?? [])
        .filter(([id, tags]) => matchesFilter({ id, type, name: { en: id }, tags: tags.split(' ') } as Entry, filter))
        .map(([id]) => id),
    );
    matching.set(key, found);
  }
  return found;
}
