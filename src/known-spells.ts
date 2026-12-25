import {
  type Choice,
  choiceKey,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type Grant,
  type HostApiV1,
  type StepOptions,
  sum,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, atLevel } from './character';
import type { OfferedChoice } from './choices';

type KnownSpell = { entry: Entry; origin: string; isGranted: boolean; fromLevel?: number };

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];

const highestLevel = 20;

const en = {
  kinds: { species: 'Species', class: 'Class', subclass: 'Subclass', feat: 'Feat', background: 'Background' },
  sheet: 'Character sheet',
  fromLevel: (origin: string, level: number) => `${origin}, from level ${level}`,
  owned: (origin: string) => `You already have this spell: ${origin}.`,
};

const de: typeof en = {
  kinds: { species: 'Spezies', class: 'Klasse', subclass: 'Unterklasse', feat: 'Talent', background: 'Hintergrund' },
  sheet: 'Charakterbogen',
  fromLevel: (origin, level) => `${origin}, ab Stufe ${level}`,
  owned: (origin) => `Du hast diesen Zauber schon: ${origin}.`,
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function isKind(type: string): type is keyof typeof en.kinds {
  return Object.hasOwn(en.kinds, type);
}

function ownerOf({ from }: EntryOrigin): string {
  return from.split('#')[0]!;
}

function isGrant({ from }: EntryOrigin): boolean {
  return !from.includes('#');
}

function originOf(source: EntryOrigin, { entries }: ActiveCharacter, host: HostApiV1): string {
  const texts = textsOf(host);
  const seen = new Set<string>();
  let id = ownerOf(source);
  while (!seen.has(id)) {
    seen.add(id);
    const found = entries.find(({ entry }) => entry.id === id);
    if (!found) {
      break;
    }
    const { type, name } = found.entry;
    if (isKind(type)) {
      return `${texts.kinds[type]} ${host.localize(name)}`;
    }
    id = ownerOf(found.sources[0]!);
  }
  return texts.sheet;
}

function spellsOf({ entries }: ActiveCharacter): ActiveEntry[] {
  return entries.filter(({ entry }) => entry.type === 'spell');
}

function spellsNow(active: ActiveCharacter, shown: ReadonlySet<string>, host: HostApiV1): KnownSpell[] {
  const spells = spellsOf(active).flatMap(({ entry, sources }) => {
    const elsewhere = sources.filter(({ from, role }) => role && !shown.has(from));
    const grant = elsewhere.find(isGrant);
    const source = grant ?? elsewhere[0];
    return source ? [{ entry, origin: originOf(source, active, host), isGranted: grant !== undefined }] : [];
  });
  return [...spells.filter(({ isGranted }) => isGranted), ...spells.filter(({ isGranted }) => !isGranted)];
}

function givesSpell(source: EntryOrigin): boolean {
  return !!source.role && isGrant(source);
}

function everyLevelOf({ choices = [], progression }: Entry): number[] {
  return [...(progression?.steps ?? []).map(({ at }) => at), ...choices.map(({ level = 0 }) => level)];
}

function levelsOfGrant({ entry, grants }: ActiveEntry, given: string): number[] {
  const steps = entry.progression?.steps ?? [];
  const countIn = (found: readonly Grant[] = []) =>
    found.filter((grant) => grant.type === 'entry' && grant.entry === given).length;
  const named = countIn(entry.grants) + sum(steps.map((step) => countIn(step.grants)));
  return countIn(grants) > named
    ? everyLevelOf(entry)
    : steps.filter((step) => countIn(step.grants) > 0).map(({ at }) => at);
}

function levelsOfChoice({ entry, grants }: ActiveEntry, key: string): number[] {
  const isPicked = ({ id }: Choice) => choiceKey(entry.id, id) === key;
  if (grants.some((grant) => grant.type === 'choice' && isPicked(grant.choice))) {
    return everyLevelOf(entry);
  }
  return [
    ...(entry.choices ?? []).filter(isPicked).map(({ level = 0 }) => level),
    ...(entry.progression?.steps ?? []).filter(({ choices }) => choices?.some(isPicked)).map(({ at }) => at),
  ];
}

// Why: a trace per level is what makes a step too expensive for the server. A level too many here only costs
// memory, a level too few hides a spell, so an unclear source counts with every level of its entry.
function levelsGiving(spells: ReadonlySet<string>, active: ActiveCharacter, highest: ActiveCharacter): number[] {
  const byId = new Map(highest.entries.map((found) => [found.entry.id, found]));
  const levels = new Set<number>();
  const pending = new Set(spells);
  for (const id of pending) {
    for (const { from } of byId.get(id)?.sources ?? []) {
      const [ownerId = '', choiceId] = from.split('#');
      const owner = byId.get(ownerId);
      if (owner) {
        const found = choiceId === undefined ? levelsOfGrant(owner, id) : levelsOfChoice(owner, from);
        for (const level of found) {
          levels.add(level);
        }
        pending.add(ownerId);
      }
    }
  }
  return [...levels].filter((level) => level > active.level && level <= highestLevel).sort((a, b) => a - b);
}

function laterSpells(active: ActiveCharacter, now: readonly KnownSpell[], host: HostApiV1): KnownSpell[] {
  const listed = new Set(now.filter(({ isGranted }) => isGranted).map(({ entry }) => entry.id));
  const later: KnownSpell[] = [];
  if (active.level >= highestLevel) {
    return later;
  }
  const highest = atLevel(active, highestLevel);
  const missing = new Set(
    spellsOf(highest)
      .filter(({ entry, sources }) => !listed.has(entry.id) && sources.some(givesSpell))
      .map(({ entry }) => entry.id),
  );
  for (const level of missing.size > 0 ? levelsGiving(missing, active, highest) : []) {
    if (missing.size === 0) {
      break;
    }
    const then = level === highestLevel ? highest : atLevel(active, level);
    for (const { entry, sources } of spellsOf(then)) {
      const grant = sources.find(givesSpell);
      if (grant && missing.delete(entry.id)) {
        later.push({ entry, origin: originOf(grant, then, host), isGranted: true, fromLevel: level });
      }
    }
  }
  return later;
}

function ownedList(known: readonly KnownSpell[], host: HostApiV1): NonNullable<ChoiceState['owned']> {
  const rows = new Map<string, { entry: Entry; origins: string[] }>();
  for (const { entry, origin, fromLevel } of known) {
    const row = rows.get(entry.id) ?? { entry, origins: [] };
    row.origins.push(fromLevel === undefined ? origin : textsOf(host).fromLevel(origin, fromLevel));
    rows.set(entry.id, row);
  }
  return [...rows.values()].map(({ entry, origins }) => ({
    id: `owned:${entry.id}`,
    label: host.localize(entry.name),
    origin: origins.join('; '),
  }));
}

function teachesSpells({ choice }: StepChoice): boolean {
  return choice.type === 'pick' && !!choice.grantAs && !!choice.from?.types?.includes('spell');
}

function withOptionsOf(from: EntryFilter, locked: readonly string[]): EntryFilter {
  if (from.ids) {
    return { ...from, ids: [...from.ids, ...locked] };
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
  const now = spellsNow(active, new Set(offers.map(({ key }) => key)), host);
  if (offers.length === 0) {
    const gains = now.filter(({ isGranted }) => isGranted).map(({ entry }) => entry.id);
    return gains.length > 0 ? { ...options, gains } : options;
  }

  const owned = ownedList([...now, ...laterSpells(active, now, host)], host);
  const teaching = (options.choices ?? []).filter(teachesSpells);
  if (teaching.length === 0 && owned.length === 0) {
    return options;
  }
  const listing = teaching.length > 0 ? teaching : (options.choices ?? []).slice(0, 1);

  const lockedIn = new Map(
    offers.map(({ key, isTaken }) => [key, now.filter(({ entry, isGranted }) => isGranted && isTaken?.(entry.id))]),
  );
  const states: Record<string, ChoiceState> = { ...options.states };
  for (const [index, { key }] of listing.entries()) {
    const limits = (lockedIn.get(key) ?? []).map(({ entry, origin }) => ({
      options: [entry.id],
      max: 0,
      reason: texts.owned(origin),
    }));
    states[key] = {
      ...states[key],
      owned: index === 0 ? owned : [],
      ...(limits.length > 0 ? { limits: [...(states[key]?.limits ?? []), ...limits] } : {}),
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
