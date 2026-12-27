import type { Entry, EntryFilter, HostApiV1, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { admits, type OfferedChoice } from './choices';
import { isGrant, originOf } from './origins';

type KnownSpell = { entry: Entry; origin: string; isGranted: boolean };

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];

const en = {
  owned: (origin: string) => `You already have this spell: ${origin}.`,
};

const de: typeof en = {
  owned: (origin) => `Du hast diesen Zauber schon: ${origin}.`,
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function knownSpells(
  active: ActiveCharacter,
  shown: ReadonlySet<string>,
  host: HostApiV1,
  exceptRoles: readonly string[] = [],
): KnownSpell[] {
  const spells = active.entries.flatMap(({ entry, sources }) => {
    if (entry.type !== 'spell') {
      return [];
    }
    const elsewhere = sources.filter(({ from, role }) => role && !exceptRoles.includes(role) && !shown.has(from));
    const grant = elsewhere.find(isGrant);
    const source = grant ?? elsewhere[0];
    return source ? [{ entry, origin: originOf(source, active, host), isGranted: grant !== undefined }] : [];
  });
  return [...spells.filter(({ isGranted }) => isGranted), ...spells.filter(({ isGranted }) => !isGranted)];
}

function ownedList(known: readonly KnownSpell[], host: HostApiV1): NonNullable<ChoiceState['owned']> {
  return known.map(({ entry, origin }) => ({ id: `owned:${entry.id}`, label: host.localize(entry.name), origin }));
}

function picksSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.from?.types?.includes('spell');
}

export function teachesSpells({ choice }: Pick<StepChoice, 'choice'>): boolean {
  return choice.type === 'pick' && !!choice.grantAs && picksSpells({ choice });
}

function ownedByChoice(
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  now: readonly KnownSpell[],
  shown: ReadonlySet<string>,
  host: HostApiV1,
): Map<string, NonNullable<ChoiceState['owned']>> {
  const teaching = offers.filter(teachesSpells);
  if (teaching.length === 0) {
    const first = offers.find((offer) => !picksSpells(offer));
    return new Map(first && now.length > 0 ? [[first.key, ownedList(now, host)]] : []);
  }
  const listed = new Map<string, Set<string>>();
  return new Map(
    teaching.map((offer) => {
      const { key, choice, fromRoles = [] } = offer;
      const place = (choice.type === 'pick' && choice.list) || key;
      const before = listed.get(place) ?? new Set<string>();
      listed.set(place, before);
      const known = fromRoles.length > 0 ? knownSpells(active, shown, host, fromRoles) : now;
      const own = known.filter(({ entry }) => !before.has(entry.id) && admits(offer, entry));
      own.forEach(({ entry }) => before.add(entry.id));
      return [key, ownedList(own, host)];
    }),
  );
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
  const shown = new Set(offers.map(({ key }) => key));
  const now = knownSpells(active, shown, host);
  if (offers.length === 0) {
    const gains = now.filter(({ isGranted }) => isGranted).map(({ entry }) => entry.id);
    return gains.length > 0 ? { ...options, gains } : options;
  }

  const ownedOf = ownedByChoice(active, offers, now, shown, host);
  if (ownedOf.size === 0) {
    return options;
  }

  const granted = now.filter(({ isGranted }) => isGranted);
  const lockedIn = new Map(
    offers.map(({ key, isTaken }) => [key, isTaken ? granted.filter(({ entry }) => isTaken(entry.id)) : []]),
  );
  const locks = new Map<string, NonNullable<ChoiceState['limits']>[number]>();
  const lockOf = ({ entry, origin }: KnownSpell) => {
    const lock = locks.get(entry.id) ?? { options: [entry.id], max: 0, reason: texts.owned(origin) };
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
  const choices = (options.choices ?? []).map(({ key, choice }) => {
    const locked = (lockedIn.get(key) ?? []).map(({ entry }) => entry.id);
    return locked.length > 0 && choice.type === 'pick' && choice.from
      ? { key, choice: { ...choice, from: withOptionsOf(choice.from, locked) } }
      : { key, choice };
  });
  return { ...options, choices, states };
}
