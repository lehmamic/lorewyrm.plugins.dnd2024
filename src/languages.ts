import {
  addedSource,
  type CharacterDraft,
  choiceKey,
  countRange,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  matchesFilter,
  ownedSource,
  type StepOptions,
  type StepRequest,
  sum,
} from '@lorewyrm/plugin-api';

import table from '../srd/entries/language.json';
import { createWorkflow } from './ability-methods';
import type { ActiveCharacter } from './character';
import { isFreeLanguageChoice, isUnpickableLanguage, type PickChoice, pickableLanguages } from './choice-steps';
import { applicableChoices, type OfferedChoice } from './choices';
import type { ListedEntry } from './stats';
import { ruleEntryIds } from './tables';

type ChoiceState = NonNullable<StepOptions['states']>[string];
type Range = { min: number; max: number };
type FreeSlot = { kind: 'free'; key: string; choiceId: string; origin: Entry; count: Range; from: EntryFilter };
type Slot = { kind: 'standard'; count: number } | { kind: 'exception'; count: 1 } | FreeSlot;
type Kind = { accepts: ReadonlySet<string>; places: number };
type Bound = { options: string[]; max: number };
type Known = { entry: Entry; origin: string };

export type LanguageRules = Pick<StepRequest, 'ruleOptions'>;

// Why: the app shows the choices of one list as one field and reads the state of them together, so the first has it.
export type LanguageOffer = { key: string; choice: PickChoice; state?: ChoiceState };
type Member = { key: string; choiceId: string; count: Range; feature?: string };

const createKey = choiceKey(createWorkflow, 'languages');
const commonId = ruleEntryIds.common;
const rareLanguagesRule = 'rare-languages';
const chosenByEveryone = 2;
const srdLanguages = table.map(({ id }) => id);

function rangeText({ min, max }: Range, word: string): string {
  return min === max ? `${max}` : `${min} ${word} ${max}`;
}

const en = {
  everyone: 'Everyone',
  creation: 'Character creation',
  gameMaster: 'Game master',
  sheet: 'Character sheet',
  choose: (count: Range) => `Choose ${rangeText(count, 'to')} ${count.max === 1 ? 'language' : 'languages'}.`,
  base: 'Every character knows Common and chooses 2 languages.',
  adds: (name: string, count: Range) => `${name} adds ${rangeText(count, 'to')}.`,
  earlier: (count: number) => `You already chose ${count} of them earlier.`,
  common: 'You had picked Common, which you know anyway, so you can choose 1 more.',
  exception: 'One of your languages can also be a rare one if your game master agrees.',
  noRare:
    'You get a rare language only from a feature that gives you a language of your choice, or from your game master.',
  rareReached: (count: number) =>
    `This character can choose at most ${count} rare ${count === 1 ? 'language' : 'languages'} in total.`,
  namedOnly: (names: string) =>
    `The choice from ${names} allows only certain languages, so no other pick is left for this one.`,
  confirmTitle: 'Does this rare language fit your story?',
  confirmText: (name: string) =>
    `${name} is a rare language and none of your features covers this pick. Choose it only if it fits the story of your character and your game master agrees. Every character has this exception once.`,
};

const de: typeof en = {
  everyone: 'Allgemein',
  creation: 'Charaktererstellung',
  gameMaster: 'Spielleiter',
  sheet: 'Charakterbogen',
  choose: (count) => `Wähle ${rangeText(count, 'bis')} ${count.max === 1 ? 'Sprache' : 'Sprachen'}.`,
  base: 'Jeder Charakter kennt die Gemeinsprache und wählt 2 Sprachen.',
  adds: (name, count) => `${name} gibt ${rangeText(count, 'bis')} dazu.`,
  earlier: (count) => `${count} davon hast du schon früher gewählt.`,
  common: 'Du hattest die Gemeinsprache gewählt, die du ohnehin kennst. Darum kannst du 1 Sprache mehr wählen.',
  exception: 'Eine deiner Sprachen darf auch selten sein, wenn dein Spielleiter zustimmt.',
  noRare:
    'Eine seltene Sprache bekommst du nur durch ein Merkmal, das dir eine Sprache nach Wahl gibt, oder von deinem Spielleiter.',
  rareReached: (count) =>
    `Dieser Charakter kann insgesamt höchstens ${count} seltene ${count === 1 ? 'Sprache' : 'Sprachen'} wählen.`,
  namedOnly: (names) =>
    `Die Wahl durch ${names} gilt nur für bestimmte Sprachen, darum bleibt für diese keine andere Wahl übrig.`,
  confirmTitle: 'Passt diese seltene Sprache zu deiner Geschichte?',
  confirmText: (name) =>
    `${name} ist eine seltene Sprache, und keines deiner Merkmale deckt diese Wahl. Wähle sie nur, wenn sie zur Geschichte deines Charakters passt und dein Spielleiter zustimmt. Diese Ausnahme hat jeder Charakter einmal.`,
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function freeSlots(active: ActiveCharacter): FreeSlot[] {
  const free = applicableChoices(active).flatMap(({ found, key, choice }) =>
    isFreeLanguageChoice(choice) ? [{ found, key, choice }] : [],
  );
  const languageKeys = new Set([createKey, ...free.map(({ key }) => key)]);
  return free.map(({ found, key, choice }) => {
    const from = choice.from ?? {};
    const { min, max } = countRange(choice.count);
    const most = Math.min(max, from.ids ? usableCount(active, key, from, languageKeys) : max);
    return {
      kind: 'free',
      key,
      choiceId: choice.id,
      origin: found.entry,
      count: { min: choice.optional ? 0 : Math.min(min, most), max: most },
      from,
    };
  });
}

function usableCount(
  active: ActiveCharacter,
  key: string,
  from: EntryFilter,
  languageKeys: ReadonlySet<string>,
): number {
  const own = picksUnder(active, key);
  const picked = [...languageKeys].flatMap((languageKey) => picksUnder(active, languageKey));
  const given = active.entries
    .filter(({ sources }) => sources.some((source) => !languageKeys.has(source.from)))
    .map(({ entry }) => entry.id);
  return [...new Set(from.ids)].filter((id) => {
    const entry = active.find(id);
    if (id === commonId) {
      return false;
    }
    if (!entry || isUnpickableLanguage(entry)) {
      return own.includes(id);
    }
    return matchesFilter(entry, from) && (picked.includes(id) || !given.includes(id));
  }).length;
}

function hasPlaces({ count }: FreeSlot): boolean {
  return count.max > 0;
}

function picksUnder({ character }: ActiveCharacter, key: string): string[] {
  return character.choices[key]?.entries ?? [];
}

// Why: an earlier pick of Common stands for a language only where the choice asks for one.
function picksOfSlots(active: ActiveCharacter, slots: readonly FreeSlot[]): string[] {
  return slots.flatMap(({ key, count }) => picksUnder(active, key).filter((id) => id !== commonId || count.min > 0));
}

function countOf(slots: readonly FreeSlot[]): Range {
  return { min: sum(slots.map(({ count }) => count.min)), max: sum(slots.map(({ count }) => count.max)) };
}

function totalCount(slots: readonly FreeSlot[]): Range {
  const free = countOf(slots);
  return { min: chosenByEveryone + free.min, max: chosenByEveryone + free.max };
}

function accepts(slot: Slot, entry: Entry): boolean {
  switch (slot.kind) {
    case 'standard':
      return entry.tags?.includes('standard') === true;
    case 'exception':
      return true;
    case 'free':
      return matchesFilter(entry, slot.from);
  }
}

function placesOf(slot: Slot): number {
  return slot.kind === 'free' ? slot.count.max : slot.count;
}

function kindsOf(candidates: readonly Entry[], slots: readonly Slot[]): Kind[] {
  const kinds = new Map<string, Kind>();
  for (const slot of slots) {
    const accepted = candidates.filter((entry) => accepts(slot, entry)).map(({ id }) => id);
    const same = accepted.join();
    kinds.set(same, { accepts: new Set(accepted), places: placesOf(slot) + (kinds.get(same)?.places ?? 0) });
  }
  return [...kinds.values()];
}

// Why: every pick needs a place of its own. By Hall's theorem that holds when, for every set of kinds, the
// languages that only these kinds accept are picked at most as often as these kinds have places.
function boundsOf(ids: readonly string[], kinds: readonly Kind[]): Bound[] {
  const sets = kinds.reduce<Kind[][]>((found, kind) => [...found, ...found.map((set) => [...set, kind])], [[]]);
  const bounds = new Map<string, Bound>();
  for (const set of sets) {
    const options = ids.filter((id) => {
      const accepting = kinds.filter((kind) => kind.accepts.has(id));
      return set.length === 0
        ? accepting.length === 0
        : accepting.length > 0 && accepting.every((kind) => set.includes(kind));
    });
    const max = sum(set.map(({ places }) => places));
    const same = options.join();
    if (options.length > 0 && max < (bounds.get(same)?.max ?? Number.POSITIVE_INFINITY)) {
      bounds.set(same, { options, max });
    }
  }
  return [...bounds.values()];
}

function fits(picks: readonly string[], kinds: readonly Kind[]): boolean {
  return boundsOf([...new Set(picks)], kinds).every(({ options, max }) => options.length <= max);
}

function candidatesOf(active: ActiveCharacter, slots: readonly FreeSlot[], picks: readonly string[]): Entry[] {
  const named = slots.flatMap(({ from }) => from.ids ?? []);
  return [...new Set([...srdLanguages, ...named, ...picks])].flatMap((id) => {
    const entry = id === commonId ? null : active.find(id);
    return entry && matchesFilter(entry, pickableLanguages) ? [entry] : [];
  });
}

function originOf({ from, root }: EntryOrigin, active: ActiveCharacter, host: HostApiV1): string {
  const texts = textsOf(host);
  if (from === addedSource) {
    return texts.gameMaster;
  }
  if (from === ownedSource) {
    return texts.sheet;
  }
  if (root === createKey) {
    return texts.creation;
  }
  const entry = active.find(root);
  return entry ? host.localize(entry.name) : texts.sheet;
}

function knownLanguages(active: ActiveCharacter, keys: ReadonlySet<string>, host: HostApiV1): Map<string, Known> {
  const picked = [...keys].flatMap((key) => picksUnder(active, key));
  const common = active.find(commonId);
  const known = new Map<string, Known>(
    common ? [[commonId, { entry: common, origin: textsOf(host).everyone }]] : [],
  );
  for (const { entry, sources } of active.entries) {
    if (entry.type !== 'language' || known.has(entry.id)) {
      continue;
    }
    const elsewhere = sources.filter(
      ({ from }) => !keys.has(from) && !(from === addedSource && picked.includes(entry.id)),
    );
    const source = elsewhere.find(({ from }) => from !== addedSource) ?? elsewhere[0];
    if (source) {
      known.set(entry.id, { entry, origin: originOf(source, active, host) });
    }
  }
  return known;
}

type OfferRequest = {
  active: ActiveCharacter;
  members: Member[];
  slots: FreeSlot[];
  others: string[];
  sentences: string[];
  isCreation?: boolean;
};

function sumOf(ranges: readonly Range[]): Range {
  return { min: sum(ranges.map(({ min }) => min)), max: sum(ranges.map(({ max }) => max)) };
}

function offerOf(
  { active, members: all, slots: allSlots, others, sentences, isCreation }: OfferRequest,
  { ruleOptions }: LanguageRules,
  host: HostApiV1,
): LanguageOffer[] {
  const members = all.filter(({ count }) => count.max > 0);
  if (members.length === 0) {
    return [];
  }
  const count = sumOf(members.map((member) => member.count));
  const texts = textsOf(host);
  const slots = allSlots.filter(hasPlaces);
  const keys = new Set(members.map(({ key }) => key));
  const own = [...keys].flatMap((key) => picksUnder(active, key));
  const picks = [...own, ...others];
  const known = knownLanguages(active, keys, host);
  const candidates = candidatesOf(active, slots, picks);
  const ids = candidates.map(({ id }) => id);
  const rare = candidates.filter(({ tags }) => !tags?.includes('standard')).map(({ id }) => id);
  const isRare = (id: string) => rare.includes(id);
  const isAllowed = ruleOptions?.[rareLanguagesRule] === true;
  const covering = kindsOf(candidates, [{ kind: 'standard', count: chosenByEveryone }, ...slots]);
  const kinds = isAllowed
    ? kindsOf(candidates, [
        { kind: 'standard', count: chosenByEveryone - 1 },
        { kind: 'exception', count: 1 },
        ...slots,
      ])
    : covering;
  const rarePlaces = sum(kinds.filter((kind) => rare.some((id) => kind.accepts.has(id))).map(({ places }) => places));
  const restricting = slots.filter((slot) => candidates.some((entry) => !accepts(slot, entry)));
  const names = [...new Set(restricting.map(({ origin }) => host.localize(origin.name)))].join(', ');

  const limits = boundsOf(ids, kinds).flatMap(({ options, max }) => {
    const left = Math.max(0, max - others.filter((id) => options.includes(id)).length);
    if (left >= count.max) {
      return [];
    }
    const isRareOnly = options.every(isRare);
    const reason =
      isRareOnly && max === 0 && restricting.length === 0
        ? texts.noRare
        : isRareOnly && max > 0 && options.length === rare.length
          ? texts.rareReached(rarePlaces)
          : texts.namedOnly(names);
    return [{ options, max: left, reason, ...(options.some(isRare) ? { sparesKept: true } : {}) }];
  });
  const staying = count.max === 1 ? others : picks;
  const confirmed = isAllowed
    ? rare.filter((id) => !known.has(id) && !fits([...staying.filter(isRare), id], covering))
    : [];
  const offersException = isAllowed && isCreation && fits(others.filter(isRare), covering);
  const state: ChoiceState = {
    description: [texts.choose(count), ...sentences, ...(offersException ? [texts.exception] : [])].join(' '),
    owned: [...known].map(([id, { entry, origin }]) => ({ id, label: host.localize(entry.name), origin })),
    ...(limits.length > 0 ? { limits } : {}),
    ...(confirmed.length > 0
      ? {
          options: Object.fromEntries(
            confirmed.map((id) => [
              id,
              {
                confirm: {
                  title: texts.confirmTitle,
                  description: texts.confirmText(host.localize(active.find(id)!.name)),
                },
              },
            ]),
          ),
        }
      : {}),
  };
  const from = { ...pickableLanguages, exceptIds: [...new Set([commonId, ...known.keys()])] };

  return members.map(({ key, choiceId, count: { min, max }, feature }, index) => ({
    key,
    choice: {
      id: choiceId,
      type: 'pick',
      label: { en: 'Languages', de: 'Sprachen' },
      count: min === max ? max : { min, max },
      ...(min === 0 ? { optional: true } : {}),
      list: createKey,
      ...(feature ? { feature } : {}),
      from,
    },
    ...(index === 0 ? { state } : {}),
  }));
}

function addedSentences(slots: readonly FreeSlot[], host: HostApiV1): string[] {
  const texts = textsOf(host);
  return slots.filter(hasPlaces).map(({ origin, count }) => texts.adds(host.localize(origin.name), count));
}

function memberOf({ key, choiceId, origin, count }: FreeSlot): Member {
  return { key, choiceId, feature: origin.id, count };
}

function isPickable(active: ActiveCharacter, id: string): boolean {
  const entry = id === commonId ? null : active.find(id);
  return !!entry && matchesFilter(entry, pickableLanguages);
}

// Why: a pick that cannot be offered, such as Common from an earlier version, stays where it is.
function isOfferedSlot(active: ActiveCharacter, { key, count }: FreeSlot): boolean {
  return count.max > 0 && picksUnder(active, key).every((id) => isPickable(active, id));
}

export function creationLanguages(active: ActiveCharacter, rules: LanguageRules, host: HostApiV1): LanguageOffer[] {
  const texts = textsOf(host);
  const slots = freeSlots(active);
  const offered = slots.filter((slot) => isOfferedSlot(active, slot));
  const rest = slots.filter((slot) => !offered.includes(slot));
  const elsewhere = picksOfSlots(active, rest);
  const others = elsewhere.filter((id) => id !== commonId);
  const max = Math.max(0, chosenByEveryone + countOf(rest).max - others.length);
  const base = {
    key: createKey,
    choiceId: 'languages',
    count: { min: Math.min(max, chosenByEveryone + Math.max(0, countOf(rest).min - elsewhere.length)), max },
  };
  return offerOf(
    {
      active,
      members: [base, ...offered.map(memberOf)],
      slots,
      others,
      sentences: [
        texts.base,
        ...addedSentences(slots, host),
        ...(others.length > 0 ? [texts.earlier(others.length)] : []),
        ...(elsewhere.includes(commonId) ? [texts.common] : []),
      ],
      isCreation: true,
    },
    rules,
    host,
  );
}

export function levelUpLanguages(
  active: ActiveCharacter,
  before: () => ActiveCharacter,
  rules: LanguageRules,
  host: HostApiV1,
): LanguageOffer[] {
  const slots = freeSlots(active);
  // Why: the engine pays for the level before, so it is only calculated when there is a language to compare.
  if (slots.length === 0) {
    return [];
  }
  const earlier = new Set(freeSlots(before()).map(({ key }) => key));
  const added = slots.filter(({ key }) => !earlier.has(key));
  if (added.length === 0) {
    return [];
  }
  const elsewhere = [
    ...picksUnder(active, createKey),
    ...picksOfSlots(
      active,
      slots.filter((slot) => !added.includes(slot)),
    ),
  ];
  const others = elsewhere.filter((id) => id !== commonId);
  const total = totalCount(slots);
  let surplus = Math.max(0, elsewhere.length - (total.max - countOf(added).max));
  let places = Math.max(0, total.max - others.length);
  const members = added.map((slot) => {
    const max = Math.min(slot.count.max, places);
    const min = Math.min(max, Math.max(0, slot.count.min - surplus));
    surplus = Math.max(0, surplus - slot.count.min);
    places -= max;
    return { ...memberOf(slot), count: { min, max } };
  });
  return offerOf({ active, members, slots, others, sentences: addedSentences(added, host) }, rules, host);
}

export function offeredLanguages(offers: readonly LanguageOffer[]): OfferedChoice[] {
  return offers.map(({ key, choice }) => ({ key, choice, step: 'species', isBlocked: false }));
}

export function withLanguages(options: StepOptions, offers: readonly LanguageOffer[]): StepOptions {
  if (offers.length === 0) {
    return options;
  }
  const states = offers.flatMap(({ key, state }) => (state ? [[key, state] as const] : []));
  return {
    ...options,
    choices: [...(options.choices ?? []), ...offers.map(({ key, choice }) => ({ key, choice }))],
    states: { ...options.states, ...Object.fromEntries(states) },
  };
}

// Why: the app spreads the picks of one field over its choices as it likes, so only all of them together can be checked.
export function joinedLanguages(
  offers: readonly LanguageOffer[],
  choices: CharacterDraft['choices'],
): CharacterDraft['choices'] {
  const [first, ...others] = offers;
  const joined = { ...choices };
  if (!first || !offers.some(({ key }) => choices[key])) {
    return joined;
  }
  joined[first.key] = { entries: offers.flatMap(({ key }) => choices[key]?.entries ?? []) };
  for (const { key } of others) {
    delete joined[key];
  }
  return joined;
}

export function joinedOffer(offers: readonly LanguageOffer[]): OfferedChoice {
  const { key, choice } = offers[0]!;
  const count = sumOf(offers.map((offer) => countRange(offer.choice.count)));
  return { key, choice: { ...choice, count, optional: count.min === 0 }, step: 'species', isBlocked: false };
}

export function openLanguageCount(active: ActiveCharacter): number {
  const slots = freeSlots(active);
  const elsewhere = picksOfSlots(active, slots);
  if (!elsewhere.includes(commonId)) {
    return 0;
  }
  const picked = [...picksUnder(active, createKey), ...elsewhere].filter((id) => id !== commonId);
  return Math.max(0, totalCount(slots).min - picked.length);
}

// Why: all picks of earlier versions are under the choice of everyone, so those above 2 go to the choices that take them.
export function splitLanguagePicks(character: CharacterDraft, active: ActiveCharacter): CharacterDraft {
  const picks = character.choices[createKey]?.entries ?? [];
  let surplus = picks.length - chosenByEveryone;
  if (surplus <= 0) {
    return character;
  }
  const isStandard = (id: string) => active.find(id)?.tags?.includes('standard') === true;
  let movable = [...picks.filter((id) => !isStandard(id)), ...picks.filter(isStandard).reverse()];
  const acceptedBy = (slot: FreeSlot) =>
    movable.filter((id) => isPickable(active, id) && accepts(slot, active.find(id)!));
  const slots = freeSlots(active)
    .filter((slot) => isOfferedSlot(active, slot))
    .sort((a, b) => acceptedBy(a).length - acceptedBy(b).length);
  const choices = { ...character.choices };
  for (const slot of slots) {
    const held = picksUnder(active, slot.key);
    const moving = acceptedBy(slot)
      .filter((id) => !held.includes(id))
      .slice(0, Math.min(surplus, Math.max(0, slot.count.max - held.length)));
    if (moving.length > 0) {
      choices[slot.key] = { ...choices[slot.key], entries: [...held, ...moving] };
      movable = movable.filter((id) => !moving.includes(id));
      surplus -= moving.length;
    }
  }
  const staying = picks.filter((id) => movable.includes(id));
  if (staying.length === picks.length) {
    return character;
  }
  choices[createKey] = { ...choices[createKey], entries: staying };
  return { ...character, choices };
}

export function withCommon(listed: readonly ListedEntry[], active: ActiveCharacter): ListedEntry[] {
  if (!active.find(commonId)) {
    return [...listed];
  }
  const common = listed.find(({ id }) => id === commonId) ?? { id: commonId };
  return [common, ...listed.filter(({ id }) => id !== commonId)];
}
