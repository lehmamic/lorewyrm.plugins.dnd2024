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

const factsById = new Map<string, Facts>();
const readTypes = new Set<string>();

// Why: the engine of the server pays much more for a call of JSON.parse than for what it reads, so the facts of a type
// are parsed at once.
function readFacts(type: string) {
  const lines = tableOfType[type]!.split('\n').map((line) => line.split('|'));
  const parsed = JSON.parse(`[${lines.map((line) => line[2] || '{}').join()}]`) as Facts[];
  lines.forEach((line, index) => {
    const facts = parsed[index]!;
    facts.tags = line[1]!.trim().split(' ');
    if (type === 'spell') {
      facts.castingTime ??= 'Action';
    }
    factsById.set(`${systemPrefix}${type}:${line[0]}`, facts);
  });
}

export function factsOfCandidate(id: string): Facts | undefined {
  const found = factsById.get(id);
  const type = found ? '' : id.slice(systemPrefix.length, id.indexOf(':', systemPrefix.length));
  if (found || readTypes.has(type) || tableOfType[type] === undefined) {
    return found;
  }
  readTypes.add(type);
  readFacts(type);
  return factsById.get(id);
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
