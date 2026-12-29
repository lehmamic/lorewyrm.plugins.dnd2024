import type { Entry, EntryFilter, Prerequisite, Roll } from '@lorewyrm/plugin-api';

import table from './candidates.json';

export type Facts = {
  tags: readonly string[];
  castingTime?: string;
  rangeFeet?: number;
  rolls?: readonly Roll[];
  weaponAttack?: boolean;
  cr?: number;
  fly?: boolean;
  prerequisites?: Prerequisite;
  hasNote?: boolean;
};

type EntryData = {
  castingTime?: string;
  rangeFeet?: number;
  weaponAttack?: boolean;
  cr?: number;
  speed?: { fly?: number };
  prerequisiteNote?: object;
};

// Why: the host finds an entry only by its id, so the plugin carries the ids that a lock can name.
const tableOfType: Record<string, string> = table;
const systemPrefix = 'dnd-2024:';

export function factsOfEntry({ type, tags = [], data, rolls, prerequisites }: Entry): Facts {
  const found = (data ?? {}) as EntryData;
  if (type === 'spell') {
    const { castingTime, rangeFeet, weaponAttack } = found;
    return { tags, rolls, castingTime, rangeFeet, weaponAttack };
  }
  if (type === 'monster') {
    return { tags, rolls, cr: found.cr, fly: !!found.speed?.fly };
  }
  const hasNote = (type === 'feat' || type === 'feature') && !!found.prerequisiteNote;
  return { tags, rolls, prerequisites, ...(hasNote ? { hasNote } : {}) };
}

// Why: no regular expression and no copied object, because the engine of the server pays for both for every candidate.
export function factsOfCandidate(id: string): Facts | undefined {
  const mark = id.indexOf(':', systemPrefix.length);
  const type = id.slice(systemPrefix.length, mark);
  const table = tableOfType[type] ?? '';
  const slug = `${id.slice(mark + 1)}|`;
  const start = table.startsWith(slug) ? 0 : table.indexOf(`\n${slug}`) + 1 || -1;
  if (start < 0) {
    return undefined;
  }
  const end = table.indexOf('\n', start);
  const tagsEnd = table.indexOf('|', start + slug.length);
  const stored = table.slice(tagsEnd + 1, end < 0 ? undefined : end);
  const facts = (stored ? JSON.parse(stored) : {}) as Facts;
  facts.tags = table
    .slice(start + slug.length, tagsEnd)
    .trim()
    .split(' ');
  if (type === 'spell') {
    facts.castingTime ??= 'Action';
  }
  return facts;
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
