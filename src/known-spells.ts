import { type Entry, type EntryFilter, type EntryOrigin, type HostApiV1, type StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, activeCharacter, type ActiveEntry } from './character';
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

function laterSpells(active: ActiveCharacter, now: readonly KnownSpell[], host: HostApiV1): KnownSpell[] {
  const listed = new Set(now.map(({ entry }) => entry.id));
  const later: KnownSpell[] = [];
  for (let level = active.level + 1; level <= highestLevel; level++) {
    const then = activeCharacter({ ...active.character, level }, host, { isTolerant: true });
    for (const { entry, sources } of spellsOf(then)) {
      const grant = sources.find((source) => source.role && isGrant(source));
      if (grant && !listed.has(entry.id)) {
        listed.add(entry.id);
        later.push({ entry, origin: originOf(grant, then, host), isGranted: true, fromLevel: level });
      }
    }
  }
  return later;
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

  const teaching = (options.choices ?? []).filter(teachesSpells);
  if (teaching.length === 0) {
    return options;
  }
  const owned = [...now, ...laterSpells(active, now, host)].map(({ entry, origin, fromLevel }) => ({
    id: `owned:${entry.id}`,
    label: host.localize(entry.name),
    origin: fromLevel === undefined ? origin : texts.fromLevel(origin, fromLevel),
  }));

  const lockedIn = new Map(
    offers.map(({ key, taken = [] }) => [
      key,
      now.filter(({ entry, isGranted }) => isGranted && taken.includes(entry.id)),
    ]),
  );
  const states: Record<string, ChoiceState> = { ...options.states };
  for (const [index, { key }] of teaching.entries()) {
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
