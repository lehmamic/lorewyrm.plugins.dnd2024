import { type Entry, type EntryFilter, type EntryOrigin, type HostApiV1, matchesFilter, type StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { type OfferedChoice, rememberedByFilter } from './choices';
import { isGrant, originOf } from './origins';

type SpellSources = { entry: Entry; sources: EntryOrigin[] };
type KnownSpell = { entry: Entry; source: EntryOrigin };
type OriginText = (source: EntryOrigin) => string;

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];
type OwnedList = NonNullable<ChoiceState['owned']>;

const en = {
  owned: (origin: string) => `You already have this spell: ${origin}.`,
};

const de: typeof en = {
  owned: (origin) => `Du hast diesen Zauber schon: ${origin}.`,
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

function originTexts(active: ActiveCharacter, host: HostApiV1): OriginText {
  const texts = new Map<EntryOrigin, string>();
  return (source) => {
    const text = texts.get(source) ?? originOf(source, active, host);
    texts.set(source, text);
    return text;
  };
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

function ownedList(known: readonly KnownSpell[], originText: OriginText, host: HostApiV1): OwnedList {
  return known.map(({ entry, source }) => ({
    id: informationId(entry.id),
    label: host.localize(entry.name),
    origin: originText(source),
  }));
}

function picksSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.from?.types?.includes('spell');
}

export function teachesSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.grantAs && picksSpells({ choice });
}

function ownedByChoice(
  offers: readonly OfferedChoice[],
  spells: readonly SpellSources[],
  now: readonly KnownSpell[],
  originText: OriginText,
  host: HostApiV1,
): Map<string, OwnedList> {
  const teaching = offers.filter(teachesSpells);
  if (teaching.length === 0) {
    const first = offers.find((offer) => !picksSpells(offer));
    return new Map(first && now.length > 0 ? [[first.key, ownedList(now, originText, host)]] : []);
  }
  const owned = new Map<string, OwnedList>();
  const firstWithFilter = rememberedByFilter<string>();
  const listed = new Set<string>();
  for (const offer of teaching) {
    const { key, choice, wholeFilter, fromRoles = [] } = offer;
    const place = (choice.type === 'pick' && choice.list) || key;
    const own: KnownSpell[] = [];
    if (place === key || firstWithFilter(offer, () => key) === key) {
      for (const spell of fromRoles.length > 0 ? knownSpells(spells, fromRoles) : now) {
        const { id } = spell.entry;
        if (!listed.has(`${place} ${id}`) && matchesFilter(spell.entry, wholeFilter)) {
          listed.add(`${place} ${id}`);
          own.push(spell);
        }
      }
    }
    owned.set(key, ownedList(own, originText, host));
  }
  return owned;
}

function withOptionsOf(from: EntryFilter, locked: readonly string[]): EntryFilter {
  if (from.ids) {
    return { ...from, ids: from.ids.concat(locked) };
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
  const spells = spellsElsewhere(active, new Set(offers.map(({ key }) => key)));
  const now = knownSpells(spells, []);
  if (offers.length === 0) {
    const gains = now.filter(({ source }) => isGrant(source)).map(({ entry }) => entry.id);
    return gains.length > 0 ? { ...options, gains } : options;
  }

  const originText = originTexts(active, host);
  const ownedOf = ownedByChoice(offers, spells, now, originText, host);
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
    const lock = locks.get(entry.id) ?? { options: [entry.id], max: 0, reason: texts.owned(originText(source)) };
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
