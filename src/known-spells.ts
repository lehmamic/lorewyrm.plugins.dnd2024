import {
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  matchesFilter,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ClassData, entriesById } from './character';
import { type OfferedChoice, rememberedByFilter } from './choices';
import { isGrant, originOf } from './origins';
import { isAbility, textsFor } from './tables';

type SpellSources = { entry: Entry; sources: EntryOrigin[] };
type KnownSpell = { entry: Entry; source: EntryOrigin };
type PickedSpells = { byFeat: KnownSpell[]; byOthers: KnownSpell[] };

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];
type OwnedList = NonNullable<ChoiceState['owned']>;

const en = {
  owned: (origin: string) => `You already have this spell: ${origin}.`,
  castWith: (ability: string) => `${ability} is your spellcasting ability for these spells.`,
};

const de: typeof en = {
  owned: (origin) => `Du hast diesen Zauber schon: ${origin}.`,
  castWith: (ability) => `${ability} ist dein Attribut zum Wirken dieser Zauber.`,
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function spellsElsewhere({ entries }: ActiveCharacter, shown: ReadonlySet<string>): SpellSources[] {
  return entries
    .filter(({ entry }) => entry.type === 'spell')
    .map(({ entry, sources }) => ({ entry, sources: sources.filter(({ from, role }) => role && !shown.has(from)) }))
    .filter(({ sources }) => sources.length > 0);
}

function isOfFeat(key: string): boolean {
  return key.includes(':feat:');
}

function spellsPickedHere({ entries }: ActiveCharacter, shown: ReadonlySet<string>): PickedSpells {
  const picked: PickedSpells = { byFeat: [], byOthers: [] };
  for (const { entry, sources } of entries) {
    if (entry.type !== 'spell') {
      continue;
    }
    const isHere = ({ from, role }: EntryOrigin) => !!role && shown.has(from);
    const byFeat = sources.find((source) => isHere(source) && isOfFeat(source.from));
    const byOther = sources.find((source) => isHere(source) && !isOfFeat(source.from));
    if (byFeat) {
      picked.byFeat.push({ entry, source: byFeat });
    }
    if (byOther) {
      picked.byOthers.push({ entry, source: byOther });
    }
  }
  return picked;
}

function knownSpells(spells: readonly SpellSources[], exceptRoles: readonly string[]): KnownSpell[] {
  const known = spells.flatMap(({ entry, sources }) => {
    const others = exceptRoles.length > 0 ? sources.filter(({ role }) => !exceptRoles.includes(role!)) : sources;
    const source = others.find(isGrant) ?? others[0];
    return source ? [{ entry, source }] : [];
  });
  return [...known.filter(({ source }) => isGrant(source)), ...known.filter(({ source }) => !isGrant(source))];
}

export function informationId(id: string): string {
  return `owned:${id}`;
}

// Why: the choices of a step list the same spells, and the engine pays for each row and name that is made again.
function ownedRows(active: ActiveCharacter, host: HostApiV1): (known: readonly KnownSpell[]) => OwnedList {
  const rows = new Map<KnownSpell, OwnedList[number]>();
  const rowOf = (spell: KnownSpell) => {
    let row = rows.get(spell);
    if (!row) {
      const { entry, source } = spell;
      row = { id: informationId(entry.id), label: host.localize(entry.name), origin: originOf(source, active, host) };
      rows.set(spell, row);
    }
    return row;
  };
  return (known) => known.map(rowOf);
}

function picksSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.from?.types?.includes('spell');
}

export function teachesSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.grantAs && picksSpells({ choice });
}

function ownedByChoice(
  offers: readonly OfferedChoice[],
  shown: ReadonlySet<string>,
  spells: readonly SpellSources[],
  now: readonly KnownSpell[],
  active: ActiveCharacter,
  host: HostApiV1,
): Map<string, OwnedList> {
  const teaching = offers.filter(teachesSpells);
  const ownedList = ownedRows(active, host);
  if (teaching.length === 0) {
    const first = offers.find((offer) => !picksSpells(offer));
    return new Map(first && now.length > 0 ? [[first.key, ownedList(now)]] : []);
  }
  const owned = new Map<string, OwnedList>();
  const firstWithFilter = rememberedByFilter<string>();
  const listed = new Map<string, Set<string>>();
  const beside = spellsPickedHere(active, shown);
  for (const offer of teaching) {
    const { key, choice, wholeFilter, fromRoles = [] } = offer;
    const place = (choice.type === 'pick' && choice.list) || key;
    const own: KnownSpell[] = [];
    const listedHere = listed.get(place) ?? new Set<string>();
    listed.set(place, listedHere);
    if (place === key || firstWithFilter(offer, () => key) === key) {
      const list = (spell: KnownSpell) => {
        const { id } = spell.entry;
        if (!listedHere.has(id) && matchesFilter(spell.entry, wholeFilter)) {
          listedHere.add(id);
          own.push(spell);
        }
      };
      (fromRoles.length > 0 ? knownSpells(spells, fromRoles) : now).forEach(list);
      for (const picked of isOfFeat(key) ? beside.byOthers : beside.byFeat) {
        if (!fromRoles.includes(picked.source.role!)) {
          list(picked);
        }
      }
    }
    owned.set(key, ownedList(own));
  }
  return owned;
}

export function withOptionsOf(from: EntryFilter, locked: readonly string[]): EntryFilter {
  if (from.ids) {
    const ids = from.ids;
    return { ...from, ids: ids.concat(locked.filter((id) => !ids.includes(id))) };
  }
  const { exceptIds = [], ...rest } = from;
  const left = exceptIds.filter((id) => !locked.includes(id));
  return left.length > 0 ? { ...rest, exceptIds: left } : rest;
}

export function withKnownSpells(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const texts = textsOf(host);
  const shown = new Set(offers.map(({ key }) => key));
  const spells = spellsElsewhere(active, shown);
  const now = knownSpells(spells, []);
  if (offers.length === 0) {
    const gains = now.filter(({ source }) => isGrant(source)).map(({ entry }) => entry.id);
    return gains.length > 0 ? { ...options, gains } : options;
  }

  const ownedOf = ownedByChoice(offers, shown, spells, now, active, host);
  if (ownedOf.size === 0) {
    return options;
  }

  const granted = now.filter(({ source }) => isGrant(source));
  const lockedIn = new Map<string, KnownSpell[]>();
  for (const { key, isTaken } of granted.length > 0 ? offers : []) {
    const locked = isTaken ? granted.filter(({ entry }) => isTaken(entry.id)) : [];
    if (locked.length > 0) {
      lockedIn.set(key, locked);
    }
  }
  const locks = new Map<string, NonNullable<ChoiceState['limits']>[number]>();
  const lockOf = ({ entry, source }: KnownSpell) => {
    const lock = locks.get(entry.id) ?? {
      options: [entry.id],
      max: 0,
      reason: texts.owned(originOf(source, active, host)),
    };
    locks.set(entry.id, lock);
    return lock;
  };
  const states: Record<string, ChoiceState> = { ...options.states };
  for (const [key, owned] of ownedOf) {
    const limits = (lockedIn.get(key) ?? []).map(lockOf);
    states[key] = {
      ...states[key],
      owned,
      ...(limits.length > 0 ? { limits: (states[key]?.limits ?? []).concat(limits) } : {}),
    };
  }
  if (lockedIn.size === 0) {
    return { ...options, states };
  }
  const choices = (options.choices ?? []).map(({ key, choice }) => {
    const locked = (lockedIn.get(key) ?? []).map(({ entry }) => entry.id);
    return locked.length > 0 && choice.type === 'pick' && choice.from
      ? { key, choice: { ...choice, from: withOptionsOf(choice.from, locked) } }
      : { key, choice };
  });
  return { ...options, choices, states };
}

// Why: the spells of a feat and of a species name their ability themselves, those of the class do not.
export function withCastingAbility(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const found = active.entries.find(({ entry }) => entry.type === 'class')?.entry;
  const ability = (found?.data as ClassData | undefined)?.spellcastingAbility;
  if (!found || !ability || !isAbility(ability)) {
    return options;
  }
  const slug = found.id.split(':')[2];
  const isOfClass = (key: string) => {
    const owner = entriesById(active.entries).get(key.split('#')[0]!)?.entry;
    return (
      owner?.type === 'class' ||
      owner?.type === 'subclass' ||
      (owner?.type === 'feature' && (owner.data as { class?: string } | undefined)?.class === slug)
    );
  };
  const states = { ...options.states };
  const described = new Set<string>();
  for (const offer of offers) {
    const { key, choice } = offer;
    if (!teachesSpells(offer) || !isOfClass(key)) {
      continue;
    }
    const field = (choice.type === 'pick' && choice.list) || key;
    if (!described.has(field) && !states[key]?.description) {
      states[key] = { ...states[key], description: textsOf(host).castWith(textsFor(host.locale).abilities[ability].name) };
    }
    described.add(field);
  }
  return described.size > 0 ? { ...options, states } : options;
}
