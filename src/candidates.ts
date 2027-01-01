import type { Entry, EntryFilter, Prerequisite, Roll } from '@lorewyrm/plugin-api';

import table from './candidates.json';
import { isRepeatable } from './repeated-entries';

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
  isRepeatable?: boolean;
};

type EntryData = {
  castingTime?: string;
  rangeFeet?: number;
  weaponAttack?: boolean;
  cr?: number;
  speed?: { fly?: number };
  prerequisiteNote?: object;
};

// Why: the app offers the ids of a choice, but reading each entry is too expensive for the engine of the server. So the
// plugin carries the facts of the SRD, and only an entry of a content pack is read.
const tableOfType: Record<string, string> = table;
const systemPrefix = 'dnd-2024:';

const factsOfEntries = new WeakMap<Entry, Facts>();

// Why: the checks of every choice ask for the facts of the same entries, and the engine pays for each object.
export function factsOfEntry(entry: Entry): Facts {
  let facts = factsOfEntries.get(entry);
  if (!facts) {
    facts = readEntryFacts(entry);
    factsOfEntries.set(entry, facts);
  }
  return facts;
}

function readEntryFacts(entry: Entry): Facts {
  const { type, tags = [], data, rolls, prerequisites } = entry;
  const found = (data ?? {}) as EntryData;
  if (type === 'spell') {
    const { castingTime, rangeFeet, weaponAttack } = found;
    return { tags, rolls, castingTime, rangeFeet, weaponAttack };
  }
  if (type === 'monster') {
    return { tags, rolls, cr: found.cr, fly: !!found.speed?.fly };
  }
  const hasNote = (type === 'feat' || type === 'feature') && !!found.prerequisiteNote;
  return {
    tags,
    rolls,
    prerequisites,
    ...(hasNote ? { hasNote } : {}),
    ...(isRepeatable(entry) ? { isRepeatable: true } : {}),
  };
}

export function hasCandidates(type: string): boolean {
  return tableOfType[type] !== undefined;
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

/** The level and the tags of an SRD spell, as the plugin carries them. */
export type SrdSpell = { level: number; tags: string[] };

const spellPrefix = `${systemPrefix}spell:`;

// Why: a page of the spell book needs only the level and the tags of its spell, and the engine pays about 30 KB to read
// an entry. Each page looks up its own line, because a row for every spell and a regular expression cost more.
export function srdSpell(id: string): SrdSpell | undefined {
  if (!id.startsWith(spellPrefix)) {
    return undefined;
  }
  const table = tableOfType.spell!;
  const line = `\n${id.slice(spellPrefix.length)}|`;
  const start = table.startsWith(line.slice(1)) ? 0 : table.indexOf(line);
  if (start < 0) {
    return undefined;
  }
  const from = table.indexOf('|', start + 1) + 1;
  const tags = table.slice(from, table.indexOf('|', from)).trim().split(' ');
  for (let index = 0; index < tags.length; index++) {
    const tag = tags[index]!;
    if (tag === 'cantrip') {
      return { level: 0, tags };
    }
    if (tag.length === 7 && tag.startsWith('level-') && tag.charAt(6) >= '0' && tag.charAt(6) <= '9') {
      return { level: Number(tag.charAt(6)), tags };
    }
  }
  return undefined;
}

const matching = new Map<string, readonly string[]>();

// Why: one expression per filter, because the engine of the server pays for every line that is split off the table.
function linesWith(tags: readonly string[], anyTags: readonly string[] | undefined): RegExp {
  const has = (tag: string) => `(?=[^|\\n]* ${tag} )`;
  const any = anyTags ? has(`(?:${anyTags.join('|')})`) : '';
  return new RegExp(`^[^|\\n]*\\|${tags.map(has).join('')}${any}`, 'gm');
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
      // Why: `match` gives only texts, and each match of `matchAll` is an object that the engine pays for.
      for (const slug of (tableOfType[type] ?? '').match(lines) ?? []) {
        matches.push(`${systemPrefix}${type}:${slug.slice(0, -1)}`);
      }
    }
    found = matches;
    matching.set(key, found);
  }
  return found;
}

const noneAdded: readonly string[] = [];
const knownOf = new WeakMap<readonly string[], ReadonlySet<string>>();

export function addedIds(filter: EntryFilter, offered: readonly string[] | undefined): readonly string[] {
  if (!offered || filter.ids) {
    return noneAdded;
  }
  const candidates = candidateIds(filter);
  const known = knownOf.get(candidates) ?? new Set(candidates);
  knownOf.set(candidates, known);
  const added: string[] = [];
  // Why: a loop without a callback, because the engine pays for each call and a list of spells has hundreds of ids.
  for (const id of offered) {
    if (!known.has(id) && tableOfType[id.split(':')[1]!] !== undefined) {
      added.push(id);
    }
  }
  return added.length > 0 ? added : noneAdded;
}
