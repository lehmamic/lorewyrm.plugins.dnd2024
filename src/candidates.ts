import type { Entry, EntryFilter, Roll } from '@lorewyrm/plugin-api';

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

const tableOfType: Record<string, string> = table;
const systemPrefix = 'dnd-2024:';

export function factsOfEntry({ type, tags = [], data, rolls }: Entry): Facts {
  const found = (data ?? {}) as EntryData;
  if (type === 'spell') {
    return { tags, rolls, castingTime: found.castingTime, rangeFeet: found.rangeFeet };
  }
  return type === 'monster' ? { tags, rolls, cr: found.cr, fly: !!found.speed?.fly } : { tags, rolls };
}

export function factsOfCandidate(id: string): Facts | undefined {
  const [, type = '', slug] = id.split(':');
  const found = new RegExp(`^${slug}\\|([^|]*)\\|(.*)$`, 'm').exec(tableOfType[type] ?? '');
  if (!found) {
    return undefined;
  }
  const [, tags = '', facts] = found;
  return {
    tags: tags.trim().split(' '),
    ...(type === 'spell' ? { castingTime: 'Action' } : {}),
    ...(facts ? (JSON.parse(facts) as Partial<Facts>) : {}),
  };
}

const matching = new Map<string, readonly string[]>();

// Why: one expression per filter, because the engine of the server pays for every line that is split off the table.
function linesWith(tags: readonly string[], anyTags: readonly string[] | undefined): RegExp {
  const has = (tag: string) => `(?=[^|\\n]* ${tag} )`;
  const any = anyTags ? has(`(?:${anyTags.join('|')})`) : '';
  return new RegExp(`^([^|\\n]*)\\|${tags.map(has).join('')}${any}`, 'gm');
}

export function candidateIds({ types, tags = [], anyTags, ids }: EntryFilter): readonly string[] {
  if (ids) {
    return ids;
  }
  const key = `${types?.join()} ${tags.join()} ${anyTags?.join()}`;
  let found = matching.get(key);
  if (!found) {
    const matches: string[] = [];
    const lines = linesWith(tags, anyTags);
    for (const type of types ?? Object.keys(tableOfType)) {
      for (const [, slug] of (tableOfType[type] ?? '').matchAll(lines)) {
        matches.push(`${systemPrefix}${type}:${slug}`);
      }
    }
    found = matches;
    matching.set(key, found);
  }
  return found;
}
