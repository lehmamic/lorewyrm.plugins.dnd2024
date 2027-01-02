import {
  addedSource,
  type CharacterDraft,
  type CharacterEntry,
  type Choice,
  choiceKey,
  type ChoiceSelection,
  type Entry,
  type EntryOrigin,
  type FindEntry,
  type Grant,
  type HostApiV1,
  type OpenChoice,
  ownedSource,
  type Prerequisite,
  type StepRequest,
  type ValueGrant,
} from '@lorewyrm/plugin-api';

import { hasActionRules } from './action-rules';
import type { Attunement } from './attunement';
import { srdSpell } from './candidates';
import { rulesOf } from './choice-rules';
import { closedChoiceKeys } from './choices';
import {
  characterLevelAt,
  type ClassTimeline,
  type Leveled,
  withoutLaterClasses,
  withClassPicks,
  withoutRunningClass,
} from './class-levels';
import { type RepeatedPicks, splitPickKey, traceCharacter } from './repeated-entries';

export type ActiveEntry = Leveled & {
  entry: Entry;
  sources: EntryOrigin[];
  grants: Grant[];
  choices: OpenChoice[];
  equipped: boolean;
  dormant?: Exclude<Attunement, 'works'>;
  copies?: ReadonlyMap<string, readonly number[]>;
  /** A page of the spell book with an SRD spell. Its entry is read only when something needs more than id, type, and tags. */
  page?: { id: string; level: number };
};

export type ClassData = {
  hitDie: number;
  savingThrows: string[];
  spellcastingAbility?: string;
  weaponProficiencies?: string[];
  primaryAbilities?: string[];
  multiclass?: { prerequisites?: Prerequisite; grants?: Grant[]; choices?: Choice[] };
  standardArray?: Partial<Record<string, number>>;
};

type LinkedChoice = { choice: string; sameAs: string };

const noLinks: LinkedChoice[] = [];

export type ActiveCharacter = {
  character: CharacterDraft;
  level: number;
  classByLevel: ClassTimeline;
  entries: ActiveEntry[];
  linkedKeys: Set<string>;
  repeated: RepeatedPicks;
  unknownIds: string[];
  find: CachedFind;
  offered?: StepRequest['offered'];
};

export function characterLevel(character: CharacterDraft): number {
  return character.level ?? 1;
}

export function proficiencyBonus(level: number): number {
  return 2 + Math.floor((Math.max(1, level) - 1) / 4);
}

export function overridesOf(character: CharacterDraft): Record<string, number> {
  return character.play?.overrides ?? {};
}

type CachedFind = FindEntry & {
  /** The entry of an SRD spell, as it is known or as a page of the spell book with the tags that the plugin carries. */
  page: (id: string, tags: string[]) => Entry | null;
};

type UnreadKey = Exclude<keyof Entry, 'id' | 'type' | 'tags'>;

const unreadKeys: Record<UnreadKey, true> = {
  replaces: true,
  unlisted: true,
  name: true,
  description: true,
  summary: true,
  wordForms: true,
  listForms: true,
  params: true,
  capacity: true,
  contents: true,
  rollTable: true,
  choices: true,
  grants: true,
  progression: true,
  rolls: true,
  data: true,
  prerequisites: true,
  sources: true,
  variants: true,
  image: true,
  untranslated: true,
  omits: true,
  schemaVersion: true,
};

// Why: one prototype for the pages of a call, because the engine pays for each property that is defined on an object. The
// first field that a page reads makes the entry its prototype, so that a further one costs no call.
function unreadPage(host: HostApiV1): object {
  return Object.defineProperties(
    {},
    Object.fromEntries(
      Object.keys(unreadKeys).map((key) => [
        key,
        {
          get(this: Entry) {
            const entry = host.entries.get<Entry>(this.id);
            Object.setPrototypeOf(this, entry ?? Object.prototype);
            return entry?.[key as UnreadKey];
          },
        },
      ]),
    ),
  );
}

function cachedFind(host: HostApiV1): CachedFind {
  const known = new Map<string, Entry | null>();
  const find = (id: string) => {
    const cached = known.get(id);
    if (cached !== undefined) {
      return cached;
    }
    const entry = host.entries.get<Entry>(id);
    known.set(id, entry);
    return entry;
  };
  let unread: object | undefined;
  // Why: a page needs only what the plugin carries of an SRD spell, and the engine pays about 30 KB to read an entry.
  const page = (id: string, tags: string[]) => {
    const cached = known.get(id);
    if (cached !== undefined) {
      return cached;
    }
    const entry: Entry = Object.create((unread ??= unreadPage(host)));
    entry.id = id;
    entry.type = 'spell';
    entry.tags = tags;
    known.set(id, entry);
    return entry;
  };
  return Object.assign(find, { page });
}

export function ownedEntries(entries: readonly CharacterEntry[]): CharacterEntry[] {
  return entries.flatMap((entry) => (entry.children ? [entry, ...ownedEntries(entry.children)] : entry));
}

export function isCopiedSpell({ root, role }: Pick<EntryOrigin, 'root' | 'role'>): boolean {
  return root === addedSource && role === 'spellbook';
}

const copiedOf = new WeakMap<readonly CharacterEntry[], ReadonlySet<string>>();
const noCopied: ReadonlySet<string> = new Set();

export function copiedSpellIds({ additions }: CharacterDraft): ReadonlySet<string> {
  if (!additions?.length) {
    return noCopied;
  }
  let copied = copiedOf.get(additions);
  if (!copied) {
    const found = new Set<string>();
    const all = ownedEntries(additions);
    // Why: a loop without a callback, because the engine pays for each call and for each object that is taken apart.
    for (let index = 0; index < all.length; index++) {
      if (all[index]!.as === 'spellbook') {
        found.add(all[index]!.id);
      }
    }
    copied = found;
    copiedOf.set(additions, copied);
  }
  return copied;
}

function hasSpellbook({ choices }: ActiveEntry): boolean {
  return choices.some(({ choice }) => choice.type === 'pick' && choice.grantAs === 'spellbook');
}

// Why: the trace lists additions before the picks, which moves a spell in the actions, and a page in a book gives nothing
// else. So the pages come in afterwards: they belong to the entry that has the book, as its class and ability do. A spell
// that is in the book anyway counts once, so the pick of it stays valid. Without a book, a page changes no held spell.
function addCopiedSpells(
  active: ActiveEntry[],
  ids: ReadonlySet<string>,
  level: number,
  find: CachedFind,
) {
  const book = active.find(hasSpellbook);
  const source: EntryOrigin = { from: book?.entry.id ?? addedSource, root: addedSource, role: 'spellbook' };
  const held = new Map(active.map((found) => [found.entry.id, found]));
  for (const id of ids) {
    const found = held.get(id);
    if (found) {
      if (book && !found.sources.some(({ role }) => role === 'spellbook')) {
        found.sources = found.sources.concat(source);
      }
      continue;
    }
    const srd = hasActionRules(id) ? undefined : srdSpell(id);
    const entry = srd ? find.page(id, srd.tags) : find(id);
    if (!entry) {
      continue;
    }
    const added: ActiveEntry = {
      entry,
      sources: [source],
      grants: [],
      choices: [],
      equipped: false,
      level: book?.level ?? level,
      classId: book?.classId,
    };
    if (srd) {
      added.page = { id, level: srd.level };
    }
    active.push(added);
    held.set(id, added);
  }
}

export function linkedChoices(entry: Entry): LinkedChoice[] {
  return (entry.data as { linkedChoices?: LinkedChoice[] } | undefined)?.linkedChoices ?? noLinks;
}

function calculate(draft: CharacterDraft, find: CachedFind): ActiveCharacter {
  let choices = draft.choices;
  const withoutPick = (key: string) => traced({ ...draft, choices: without(choices, [key]) }, find);
  let active = traced(draft, find);
  let closed = closedChoiceKeys(active, withoutPick);
  if (closed.length === 0) {
    return active;
  }
  for (let rounds = Object.keys(choices).length; closed.length > 0 && rounds > 0; rounds--) {
    choices = without(choices, closed);
    active = traced({ ...draft, choices }, find);
    closed = closedChoiceKeys(active, withoutPick);
  }
  return active;
}

function without(choices: CharacterDraft['choices'], keys: readonly string[]): CharacterDraft['choices'] {
  const rest = { ...choices };
  for (const key of keys) {
    delete rest[key];
  }
  return rest;
}

function traced(draft: CharacterDraft, find: CachedFind): ActiveCharacter {
  const linkedKeys = new Set<string>();
  const level = characterLevel(draft);
  const kept = withoutLaterClasses(draft, level);
  const choices = { ...kept.choices };
  const character = { ...kept, choices };

  // Why: a trace is what costs the engine of the server most. It looks an entry up before it reads the choices of it,
  // so the links of an entry are set at this moment and one trace is enough.
  const lookedUp = new Map<string, Entry | null>();
  const numbers = new Set([1]);
  for (const key in choices) {
    if (key.includes('@')) {
      numbers.add(splitPickKey(key).pick);
    }
  }
  const findLinked = (id: string): Entry | null => {
    const known = lookedUp.get(id);
    if (known !== undefined) {
      return known;
    }
    const entry = find(id);
    lookedUp.set(id, entry);
    const links = entry ? linkedChoices(entry) : noLinks;
    for (let index = 0; index < links.length; index++) {
      const { choice, sameAs } = links[index]!;
      for (const number of numbers) {
        const key = choiceKey(entry!.id, choice, number);
        if (!linkedKeys.has(key)) {
          linkedKeys.add(key);
          const selection = choices[choiceKey(entry!.id, sameAs, number)];
          if (selection !== choices[key]) {
            delete choices[key];
            if (selection) {
              choices[key] = selection;
            }
          }
        }
      }
    }
    return entry;
  };
  const copied = copiedSpellIds(character);
  const { traced, repeated, classByLevel, unknownClasses, leveledOf } = traceCharacter(
    copied.size > 0 ? { ...character, additions: character.additions!.filter(({ as }) => as !== 'spellbook') } : character,
    findLinked,
  );

  if (numbers.size > 1) {
    for (const { choices: open } of traced) {
      for (const { key } of open) {
        if (linkedKeys.has(splitPickKey(key).base)) {
          linkedKeys.add(key);
        }
      }
    }
  }

  const equipped = new Set(ownedEntries(draft.entries).flatMap(({ id, as }) => (as === 'equipped' ? id : [])));
  // Why: every entry passes here, and the engine pays for each callback and for each object that is taken apart.
  const active: ActiveEntry[] = [];
  for (const found of traced) {
    const { entry } = found;
    if (entry) {
      const leveled = leveledOf(found.id);
      active.push({
        entry,
        sources: found.sources,
        grants: found.grants,
        choices: found.choices,
        equipped: equipped.has(entry.id),
        level: leveled.level,
        classId: leveled.classId,
      });
    }
  }
  withExpertiseIfAlready(active);
  if (copied.size > 0) {
    addCopiedSpells(active, copied, level, find);
  }
  const unknownIds = traced
    .filter((found) => !found.entry && found.sources.some((source) => source.from === ownedSource))
    .map(({ id }) => id)
    .concat(unknownClasses);
  return {
    character,
    level,
    classByLevel,
    entries: active,
    linkedKeys,
    repeated,
    unknownIds,
    find,
  };
}

function withExpertiseIfAlready(active: ActiveEntry[]) {
  const keys = new Set<string>();
  for (const found of active) {
    for (let index = 0; index < found.choices.length; index++) {
      const open = found.choices[index]!;
      const rules = rulesOf(found.entry, open.choice.id);
      for (let place = 0; place < rules.length; place++) {
        if (rules[place]!.ifAlready === 'expertise') {
          keys.add(open.key);
        }
      }
    }
  }
  if (keys.size === 0) {
    return;
  }
  for (const found of active) {
    const isRaised = (source: EntryOrigin) => source.role === 'proficiency' && keys.has(source.from);
    const { sources } = found;
    if (
      sources.some(isRaised) &&
      sources.some((source) => !isRaised(source) && (source.role === 'proficiency' || source.role === 'expertise'))
    ) {
      found.sources = sources.map((source) => (isRaised(source) ? { ...source, role: 'expertise' } : source));
    }
  }
}

export function activeCharacter(
  draft: CharacterDraft,
  host: HostApiV1,
  { isTolerant = false }: { isTolerant?: boolean } = {},
): ActiveCharacter {
  const active = calculate(draft, cachedFind(host));
  if (active.unknownIds.length > 0 && !isTolerant) {
    throw new Error(`Unknown entry ${active.unknownIds[0]}`);
  }
  return active;
}

/** The character with the choices that it had before the open workflow. */
export function withChoices({ character, find }: ActiveCharacter, choices: CharacterDraft['choices']): ActiveCharacter {
  return calculate({ ...character, choices: withClassPicks(choices, character) }, find);
}

export function atLevel({ character, find }: ActiveCharacter, level: number): ActiveCharacter {
  return calculate({ ...withoutRunningClass(character), level }, find);
}

export function firstClassData({ classByLevel }: ActiveCharacter): ClassData {
  const [first] = classByLevel;
  if (!first) {
    throw new Error('The character has no class.');
  }
  return first.data as ClassData;
}

// Why: for an entry picked in a workflow, the API gives the key of the choice as the root, not the id of an entry.
export function rootEntry(active: ActiveCharacter, root: string): Entry | null {
  const id = root.includes(':') ? root : active.character.choices[root]?.entries?.[0];
  return id === undefined ? null : active.find(id);
}

export function levelReached({ classByLevel }: ActiveCharacter, { classId }: Leveled, level: number): number {
  return characterLevelAt(classByLevel, classId, level);
}

export function progressionValue(entry: Entry, level: number, key: string): number | undefined {
  const steps = entry.progression?.steps ?? [];
  return steps.findLast((step) => step.at <= level && step.values?.[key] !== undefined)?.values?.[key];
}

export function progressionValues(entry: Entry, level: number): Record<string, number> {
  return Object.assign(
    {},
    ...(entry.progression?.steps ?? []).filter((step) => step.at <= level).map((step) => step.values ?? {}),
  ) as Record<string, number>;
}

const typed = new WeakMap<readonly ActiveEntry[], Map<string, readonly ActiveEntry[]>>();

export function entriesOfTypes(entries: readonly ActiveEntry[], types: readonly string[]): readonly ActiveEntry[] {
  const known = typed.get(entries) ?? new Map<string, readonly ActiveEntry[]>();
  typed.set(entries, known);
  const key = types.join();
  const found = known.get(key) ?? entries.filter((found) => types.includes(found.entry.type));
  known.set(key, found);
  return found;
}

type RoleHolder = { entry: Entry; froms: string[] };

export function idOf(found: ActiveEntry): string {
  return found.page?.id ?? found.entry.id;
}

const holders = new WeakMap<readonly ActiveEntry[], Map<string, RoleHolder[]>>();
const withRoles = new WeakMap<readonly ActiveEntry[], readonly ActiveEntry[]>();

function isWithRole(source: EntryOrigin): boolean {
  return source.role !== undefined;
}

function entriesWithRoles(entries: readonly ActiveEntry[]): readonly ActiveEntry[] {
  const found = withRoles.get(entries) ?? entries.filter((one) => one.sources.some(isWithRole));
  withRoles.set(entries, found);
  return found;
}

const spellRoles: readonly string[] = ['cantrip', 'prepared', 'always-prepared', 'spellbook', 'arcanum', 'at-will'];

export function isSpellOfOtherClass(
  entries: readonly ActiveEntry[],
  origin: Pick<EntryOrigin, 'from' | 'role'>,
  classId: string | undefined,
): boolean {
  if (classId === undefined || origin.role === undefined || !spellRoles.includes(origin.role)) {
    return false;
  }
  const { from } = origin;
  const end = from.indexOf('#');
  const owner = entriesById(entries).get(end < 0 ? from : from.slice(0, end));
  return owner?.classId !== undefined && owner.classId !== classId;
}

export function holdersOf(entries: readonly ActiveEntry[], roles: readonly string[], classId?: string): RoleHolder[] {
  const known = holders.get(entries) ?? new Map<string, RoleHolder[]>();
  holders.set(entries, known);
  const key = classId === undefined ? roles.join() : `${roles.join()} ${classId}`;
  let found = known.get(key);
  if (!found) {
    found = [];
    // Why: every entry passes here for each role, and the engine pays for each callback and each object taken apart.
    for (const holder of entriesWithRoles(entries)) {
      let froms: string[] | undefined;
      for (let index = 0; index < holder.sources.length; index++) {
        const source = holder.sources[index]!;
        if (
          source.role !== undefined &&
          roles.includes(source.role) &&
          !isSpellOfOtherClass(entries, source, classId)
        ) {
          (froms ??= []).push(source.from);
        }
      }
      if (froms) {
        found.push({ entry: holder.entry, froms });
      }
    }
    known.set(key, found);
  }
  return found;
}

const activeById = new WeakMap<readonly ActiveEntry[], ReadonlyMap<string, ActiveEntry>>();

export function entriesById(entries: readonly ActiveEntry[]): ReadonlyMap<string, ActiveEntry> {
  const known = activeById.get(entries);
  if (known) {
    return known;
  }
  const byId = new Map<string, ActiveEntry>();
  for (const found of entries) {
    byId.set(idOf(found), found);
  }
  activeById.set(entries, byId);
  return byId;
}

const fromsOfHolders = new WeakMap<readonly RoleHolder[], Map<string, string[]>>();

export function fromsById(
  entries: readonly ActiveEntry[],
  roles: readonly string[],
  classId?: string,
): ReadonlyMap<string, string[]> {
  const found = holdersOf(entries, roles, classId);
  const froms = fromsOfHolders.get(found) ?? new Map(found.map(({ entry, froms }) => [entry.id, froms]));
  fromsOfHolders.set(found, froms);
  return froms;
}

export function idsWithRole(entries: readonly ActiveEntry[], roles: readonly string[], classId?: string): string[] {
  return holdersOf(entries, roles, classId).map((holder) => holder.entry.id);
}

export function hasRole(entries: readonly ActiveEntry[], id: string, role: string): boolean {
  return !!entriesById(entries)
    .get(id)
    ?.sources.some((source) => source.role === role);
}

export function valueGrants(entries: readonly ActiveEntry[]): ValueGrant[] {
  return entries.flatMap(({ grants }) => grants.filter((grant) => grant.type === 'value'));
}

export function maxScoreOf(entry: Entry): number | undefined {
  return (entry.data as { maxScore?: number } | undefined)?.maxScore;
}

type ScoreAssignment = {
  found: ActiveEntry;
  key: string;
  values: Record<string, number>;
  mode: 'add' | 'set';
  maxScore: number | undefined;
};

export function scoreAssignments({ character, entries }: ActiveCharacter): ScoreAssignment[] {
  const assignments: ScoreAssignment[] = [];
  for (const found of entries) {
    for (let index = 0; index < found.choices.length; index++) {
      const open = found.choices[index]!;
      const values = open.choice.type === 'assign' ? character.choices[open.key]?.assign : undefined;
      if (open.choice.type === 'assign' && values) {
        assignments.push({
          found,
          key: open.key,
          values,
          mode: open.choice.mode ?? 'add',
          maxScore: maxScoreOf(found.entry),
        });
      }
    }
  }
  return assignments;
}

export function proficiencyFactor(entries: readonly ActiveEntry[], id: string): number {
  return hasRole(entries, id, 'expertise') ? 2 : hasRole(entries, id, 'proficiency') ? 1 : 0;
}

export function applyValue(values: Record<string, number>, grant: ValueGrant, fallback = 0) {
  const current = values[grant.target] ?? fallback;
  switch (grant.mode ?? 'add') {
    case 'set':
      values[grant.target] = grant.amount;
      break;
    case 'min':
      values[grant.target] = Math.max(current, grant.amount);
      break;
    case 'max':
      values[grant.target] = Math.min(current, grant.amount);
      break;
    default:
      values[grant.target] = current + grant.amount;
  }
}
