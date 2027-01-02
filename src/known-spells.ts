import {
  addedSource,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import {
  type ActiveCharacter,
  copiedSpellIds,
  entriesById,
  entriesOfTypes,
  isCopiedSpell,
  isSpellOfOtherClass,
} from './character';
import { isFromFeat, type OfferedChoice, rememberedByFilter } from './choices';
import { fitsFilter } from './entry-filter';
import { classOf, originOf, ownerOf } from './origins';
import { isGrant } from './repeated-entries';
import { castingAbilityOf, sheetCastingAbility } from './stats';
import { textsFor } from './tables';

type SpellSources = { entry: Entry; sources: EntryOrigin[] };
type KnownSpell = { entry: Entry; source: EntryOrigin };

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];
type OwnedList = NonNullable<ChoiceState['owned']>;
type Lock = NonNullable<ChoiceState['limits']>[number];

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

// Why: loops without a callback here and below, because a wizard can have hundreds of spells in the spell book and the
// engine pays for each call and for each object that is taken apart.
function spellsElsewhere({ entries }: ActiveCharacter, shown: ReadonlySet<string>): SpellSources[] {
  const spells = entriesOfTypes(entries, ['spell']);
  const elsewhere: SpellSources[] = [];
  for (let index = 0; index < spells.length; index++) {
    const { entry, sources } = spells[index]!;
    const kept: EntryOrigin[] = [];
    for (let place = 0; place < sources.length; place++) {
      const source = sources[place]!;
      // Why: without a spell book, an added spell is none that the character has.
      if (source.role && source.from !== addedSource && !shown.has(source.from)) {
        kept.push(source);
      }
    }
    if (kept.length > 0) {
      elsewhere.push({ entry, sources: kept });
    }
  }
  return elsewhere;
}

function spellsPickedHere({ entries }: ActiveCharacter, shown: ReadonlySet<string>): KnownSpell[] {
  const picked: KnownSpell[] = [];
  for (const { entry, sources } of entriesOfTypes(entries, ['spell'])) {
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index]!;
      if (source.role && shown.has(source.from)) {
        picked.push({ entry, source });
      }
    }
  }
  return picked;
}

type SpellsOfClass = (classId: ClassId, exceptRoles?: readonly string[]) => KnownSpell[];

type ClassId = string | undefined;

function remembering<T>(calculate: (classId: ClassId) => T): (classId: ClassId) => T {
  const known = new Map<ClassId, T>();
  return (classId) => {
    const found = known.get(classId) ?? calculate(classId);
    known.set(classId, found);
    return found;
  };
}

function ofOneClass(
  entries: ActiveCharacter['entries'],
  spells: readonly SpellSources[],
  classId: string,
): SpellSources[] {
  const found: SpellSources[] = [];
  for (let index = 0; index < spells.length; index++) {
    const spell = spells[index]!;
    let others = 0;
    while (others < spell.sources.length && !isSpellOfOtherClass(entries, spell.sources[others]!, classId)) {
      others++;
    }
    found.push(
      others === spell.sources.length
        ? spell
        : { entry: spell.entry, sources: spell.sources.filter((source) => !isSpellOfOtherClass(entries, source, classId)) },
    );
  }
  return found;
}

function spellsOfClass({ entries }: ActiveCharacter, spells: readonly SpellSources[]): SpellsOfClass {
  const ofClass = remembering((classId) => (classId === undefined ? spells : ofOneClass(entries, spells, classId)));
  const all = remembering((classId) => knownSpells(ofClass(classId), []));
  const without = new Map<string, KnownSpell[]>();
  return (classId, exceptRoles = []) => {
    if (exceptRoles.length === 0) {
      return all(classId);
    }
    const key = `${classId} ${exceptRoles.join()}`;
    const found = without.get(key) ?? knownSpells(ofClass(classId), exceptRoles);
    without.set(key, found);
    return found;
  };
}

function knownSpells(spells: readonly SpellSources[], exceptRoles: readonly string[]): KnownSpell[] {
  const granted: KnownSpell[] = [];
  const picked: KnownSpell[] = [];
  for (let index = 0; index < spells.length; index++) {
    const spell = spells[index]!;
    let first: EntryOrigin | undefined;
    let grant: EntryOrigin | undefined;
    for (let place = 0; !grant && place < spell.sources.length; place++) {
      const source = spell.sources[place]!;
      if (!exceptRoles.includes(source.role!)) {
        first ??= source;
        grant = isGrant(source) ? source : undefined;
      }
    }
    if (grant) {
      granted.push({ entry: spell.entry, source: grant });
    } else if (first) {
      picked.push({ entry: spell.entry, source: first });
    }
  }
  return granted.concat(picked);
}

function mayRepeatCantrip({ from, role }: EntryOrigin, key: string, active: ActiveCharacter): boolean {
  return role === 'cantrip' && isFromFeat(from, active) !== isFromFeat(key, active);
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

function picksSpells(offer: Pick<StepChoice, 'choice'>): boolean {
  return offer.choice.type === 'pick' && !!offer.choice.from?.types?.includes('spell');
}

export function teachesSpells(offer: Pick<StepChoice, 'choice'>): boolean {
  return offer.choice.type === 'pick' && !!offer.choice.grantAs && picksSpells(offer);
}

type SpellBeside = KnownSpell & { place: string | undefined; isOfFeat: boolean };

function heldBeside(
  { taken = [], locks = [], fromRoles = [] }: OfferedChoice,
  beside: readonly SpellBeside[],
  isOfFeat: boolean,
): KnownSpell[] {
  const left = locks.filter(({ rule }) => rule === 'lacksRole').flatMap(({ ids }) => ids).concat(taken);
  const held: KnownSpell[] = [];
  // Why: a loop without a callback, because this runs for every picked spell at every choice and the engine pays for each.
  for (let index = 0; index < beside.length; index++) {
    const spell = beside[index]!;
    if (
      !fromRoles.includes(spell.source.role!) &&
      (spell.isOfFeat !== isOfFeat || left.includes(spell.entry.id))
    ) {
      held.push(spell);
    }
  }
  return held;
}

function ownedByChoice(
  offers: readonly OfferedChoice[],
  shown: ReadonlySet<string>,
  knownBy: SpellsOfClass,
  active: ActiveCharacter,
  host: HostApiV1,
): Map<string, OwnedList> {
  const teaching = offers.filter(teachesSpells);
  const ownedList = ownedRows(active, host);
  if (teaching.length === 0) {
    const now = knownBy(undefined);
    const first = offers.find((offer) => !picksSpells(offer));
    return new Map(first && now.length > 0 ? [[first.key, ownedList(now)]] : []);
  }
  const owned = new Map<string, OwnedList>();
  const firstWithFilter = rememberedByFilter<string>();
  const listed = new Map<string, Set<string>>();
  const places = new Map(teaching.map(({ key, choice }) => [key, (choice.type === 'pick' && choice.list) || key]));
  const beside: SpellBeside[] = spellsPickedHere(active, shown).map((spell) => ({
    ...spell,
    place: places.get(spell.source.from),
    isOfFeat: isFromFeat(spell.source.from, active),
  }));
  const besideOf = remembering((classId) =>
    classId === undefined ? beside : beside.filter(({ source }) => !isSpellOfOtherClass(active.entries, source, classId)),
  );
  const outsideOf = new Map<string, SpellBeside[]>();
  const besidePlace = (classId: ClassId, place: string) => {
    const known = `${classId} ${place}`;
    const outside = outsideOf.get(known) ?? besideOf(classId).filter((spell) => spell.place !== place);
    outsideOf.set(known, outside);
    return outside;
  };
  for (const offer of teaching) {
    const { key, wholeFilter, fromRoles = [] } = offer;
    const place = places.get(key)!;
    const classId = classOf({ from: key }, active);
    const own: KnownSpell[] = [];
    const listedHere = listed.get(place) ?? new Set<string>();
    listed.set(place, listedHere);
    if (place === key || firstWithFilter(offer, () => key) === key) {
      const besideHere = heldBeside(offer, besidePlace(classId, place), isFromFeat(key, active));
      const spells = knownBy(classId, fromRoles).concat(besideHere);
      for (let index = 0; index < spells.length; index++) {
        const spell = spells[index]!;
        if (!listedHere.has(spell.entry.id) && fitsFilter(spell.entry, wholeFilter)) {
          listedHere.add(spell.entry.id);
          own.push(spell);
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

// Why: one limit for all added spells, which have one reason. A wizard can have hundreds, and each limit costs the
// engine of the server at every choice of the spell book.
function withOnePageLimit(spells: readonly KnownSpell[], lockOf: (spell: KnownSpell) => Lock): Lock[] {
  const limits: Lock[] = [];
  const pages: string[] = [];
  let page: KnownSpell | undefined;
  for (let index = 0; index < spells.length; index++) {
    const spell = spells[index]!;
    if (isCopiedSpell(spell.source)) {
      page = spell;
      pages.push(spell.entry.id);
    } else {
      limits.push(lockOf(spell));
    }
  }
  if (page) {
    limits.push({ ...lockOf(page), options: pages });
  }
  return limits;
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
  const knownBy = spellsOfClass(active, spells);
  const now = knownBy(undefined);
  if (offers.length === 0) {
    const gains = now.filter((spell) => isGrant(spell.source) && !isCopiedSpell(spell.source)).map((spell) => spell.entry.id);
    return gains.length > 0 ? { ...options, gains } : options;
  }

  const ownedOf = ownedByChoice(offers, shown, knownBy, active, host);
  if (ownedOf.size === 0) {
    return options;
  }

  const grantedBy = remembering((classId) => knownBy(classId).filter(({ source }) => isGrant(source)));
  const lockedIn = new Map<string, KnownSpell[]>();
  for (const { key, isTaken, wholeFilter } of offers) {
    if (!isTaken || (wholeFilter?.types && !wholeFilter.types.includes('spell'))) {
      continue;
    }
    const locked: KnownSpell[] = [];
    for (const spell of grantedBy(classOf({ from: key }, active))) {
      if (isTaken(spell.entry.id) && !mayRepeatCantrip(spell.source, key, active)) {
        locked.push(spell);
      }
    }
    if (locked.length > 0) {
      lockedIn.set(key, locked);
    }
  }
  const locks = new Map<KnownSpell, Lock>();
  const lockOf = (spell: KnownSpell) => {
    const { entry, source } = spell;
    const lock = locks.get(spell) ?? {
      options: [entry.id],
      max: 0,
      reason: texts.owned(originOf(source, active, host)),
    };
    locks.set(spell, lock);
    return lock;
  };
  const states: Record<string, ChoiceState> = { ...options.states };
  const hasPages = copiedSpellIds(active.character).size > 0;
  for (const [key, owned] of ownedOf) {
    const locked = lockedIn.get(key) ?? [];
    const limits = hasPages ? withOnePageLimit(locked, lockOf) : locked.map(lockOf);
    states[key] = {
      ...states[key],
      owned,
      ...(limits.length > 0 ? { limits: (states[key]?.limits ?? []).concat(limits) } : {}),
    };
  }
  if (lockedIn.size === 0) {
    return { ...options, states };
  }
  // Why: alike choices of a list have one filter object, and the engine pays for each copy of its ids.
  const widened = new Map<EntryFilter, { ids: string; from: EntryFilter }>();
  const choices = (options.choices ?? []).map((open) => {
    const { key, choice } = open;
    const locked = lockedIn.get(key)?.map((spell) => spell.entry.id);
    if (!locked || choice.type !== 'pick' || !choice.from) {
      return open;
    }
    const ids = locked.join();
    const known = widened.get(choice.from);
    const from = known?.ids === ids ? known.from : withOptionsOf(choice.from, locked);
    widened.set(choice.from, { ids, from });
    return { key, choice: { ...choice, from } };
  });
  return { ...options, choices, states };
}

export function withCastingAbility(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const first = active.classByLevel[0];
  if (!first) {
    return options;
  }
  const isOfClass = (key: string) => {
    const owner = entriesById(active.entries).get(ownerOf({ from: key }));
    const slug = (owner?.classId ?? first.id).split(':')[2];
    return (
      owner?.entry.type === 'class' ||
      owner?.entry.type === 'subclass' ||
      (owner?.entry.type === 'feature' && (owner.entry.data as { class?: string } | undefined)?.class === slug)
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
    const ability =
      described.has(field) || states[key]?.description
        ? undefined
        : (castingAbilityOf({ from: key }, active) ?? sheetCastingAbility(active));
    if (ability) {
      states[key] = { ...states[key], description: textsOf(host).castWith(textsFor(host.locale).abilities[ability].name) };
    }
    described.add(field);
  }
  return described.size > 0 ? { ...options, states } : options;
}
