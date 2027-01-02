import {
  addedSource,
  type Choice,
  countRange,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  type OpenChoice,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import skillTable from '../srd/entries/skill.json';
import toolTable from '../srd/entries/tool.json';
import { type ActiveCharacter, type ActiveEntry, entriesOfTypes } from './character';
import type { PickChoice } from './choice-steps';
import { isRestrictable } from './choice-rules';
import { listPicks, type OfferedChoice, proficiencyElsewhere } from './choices';
import { fitsFilter } from './entry-filter';
import { optionTexts } from './option-texts';
import { levelOf, namedOrigin, originOf } from './origins';
import { clamp, plainText } from './plain-text';
import { castingAbilityChoice, isGrant, isRepeatable, pickOfChoice, sourcesOfChoice, timesOf } from './repeated-entries';
import { paragraphText } from './species-options';
import { abilityKeys, isAbility, textsFor } from './tables';

type ChoiceState = NonNullable<StepOptions['states']>[string];
type OptionStates = NonNullable<ChoiceState['options']>;
type AssignChoice = Extract<Choice, { type: 'assign' }>;
type FeatChoice = { found: ActiveEntry; open: OpenChoice };

const stateLimit = 2000;
const categoryLine = /^\*[^*\n]+\*$/;
const toolGroupOrder = abilityKeys.length;
const listedIds: Record<string, string[]> = {
  skill: skillTable.map(({ id }) => id),
  tool: toolTable.map(({ id }) => id),
};
// Why: the engine of the server pays for each entry that it reads, and the plugin carries the skills and tools of the SRD.
const listedEntries = new Map<string, Entry>([...skillTable, ...toolTable].map((entry) => [entry.id, entry]));

type Noun = 'skill' | 'tool' | 'cantrip' | 'spell' | 'feat' | 'language' | 'weapon' | 'option';

const en = {
  has: (feat: string) => `You have the feat ${feat}.`,
  hasFrom: (feat: string, origin: string) => `You have the feat ${feat} from ${origin}.`,
  forAll: (times: number) => `You have it ${times} times, and you choose here for all of them.`,
  gameMaster: 'your game master',
  gameMasterOrigin: 'Game master',
  cantrips: 'You learn the cantrips you pick.',
  alwaysPrepared: 'You always have what you pick prepared.',
  spellcasting: 'You cast the spells of this feat with the ability you pick.',
  nouns: {
    skill: ['skill', 'skills'],
    tool: ['tool', 'tools'],
    cantrip: ['cantrip', 'cantrips'],
    spell: ['spell', 'spells'],
    feat: ['feat', 'feats'],
    language: ['language', 'languages'],
    weapon: ['weapon', 'weapons'],
    option: ['option', 'options'],
  } satisfies Record<Noun, [string, string]>,
  or: 'or',
  orPattern: ', or ',
  to: 'to',
  upTo: 'up to',
  choose: (count: string, nouns: string, isMixed: boolean) =>
    `Choose ${count} ${nouns}${isMixed ? ', in any combination' : ''}.`,
  numbers: ['one', 'two', 'three', 'four', 'five', 'six'],
  ability: ['ability', 'abilities'],
  value: ['value', 'values'],
  raise: (amount: number, count: string, noun?: string) => `+${amount} to ${count}${noun ? ` ${noun}` : ''}`,
  setTo: (amount: number, count: string, noun?: string) => `${count}${noun ? ` ${noun}` : ''} to ${amount}`,
  another: 'another',
  and: 'and',
  assign: (patterns: string) => `Assign ${patterns}.`,
  set: (patterns: string) => `Set ${patterns}.`,
  roll: (dice: string) => `Roll ${dice}.`,
  result: 'Choose one result.',
  spend: 'Spend the points.',
  optional: 'You may skip this choice.',
  skills: (ability: string) => `Skills: ${ability}`,
  tools: {
    'artisan-tools': "Tools: Artisan's Tools",
    'other-tools': 'Tools: Other',
    'gaming-set': 'Tools: Gaming Sets',
    'musical-instrument': 'Tools: Musical Instruments',
  },
};

// Why: the groups of entryViews in pack.json, which the engine would pay for as a whole.
export const toolGroups = Object.keys(en.tools) as (keyof typeof en.tools)[];

const de: typeof en = {
  has: (feat) => `Du hast das Talent ${feat}.`,
  hasFrom: (feat, origin) => `Du hast das Talent ${feat}. Herkunft: ${origin}.`,
  forAll: (times) => `Du hast es ${times}-mal und wählst hier für alle.`,
  gameMaster: 'Spielleiter',
  gameMasterOrigin: 'Spielleiter',
  cantrips: 'Du beherrschst die Zaubertricks, die du wählst.',
  alwaysPrepared: 'Was du wählst, hast du stets vorbereitet.',
  spellcasting: 'Die Zauber dieses Talents wirkst du mit dem Attribut, das du wählst.',
  nouns: {
    skill: ['Fertigkeit', 'Fertigkeiten'],
    tool: ['Werkzeug', 'Werkzeuge'],
    cantrip: ['Zaubertrick', 'Zaubertricks'],
    spell: ['Zauber', 'Zauber'],
    feat: ['Talent', 'Talente'],
    language: ['Sprache', 'Sprachen'],
    weapon: ['Waffe', 'Waffen'],
    option: ['Option', 'Optionen'],
  },
  or: 'oder',
  orPattern: ' oder ',
  to: 'bis',
  upTo: 'bis zu',
  choose: (count, nouns, isMixed) => `Wähle ${count} ${nouns}${isMixed ? ' in beliebiger Kombination' : ''}.`,
  numbers: ['ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs'],
  ability: ['Attribut', 'Attribute'],
  value: ['Ziel', 'Ziele'],
  raise: (amount, count, noun) => `+${amount} auf ${count}${noun ? ` ${noun}` : ''}`,
  setTo: (amount, count, noun) => `${count}${noun ? ` ${noun}` : ''} auf ${amount}`,
  another: 'ein weiteres',
  and: 'und',
  assign: (patterns) => `Verteile ${patterns}.`,
  set: (patterns) => `Setze ${patterns}.`,
  roll: (dice) => `Würfle ${dice}.`,
  result: 'Wähle ein Ergebnis.',
  spend: 'Gib die Punkte aus.',
  optional: 'Du kannst diese Wahl auslassen.',
  skills: (ability) => `Fertigkeiten: ${ability}`,
  tools: {
    'artisan-tools': 'Werkzeuge: Handwerkszeug',
    'other-tools': 'Werkzeuge: Andere',
    'gaming-set': 'Werkzeuge: Spiele',
    'musical-instrument': 'Werkzeuge: Musikinstrumente',
  },
};

function textsOf({ locale }: HostApiV1) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function originSentence({ found, open }: FeatChoice, active: ActiveCharacter, host: HostApiV1): string {
  const texts = textsOf(host);
  const isForAll = open.choice.type === 'pick' && isRepeatable(found.entry);
  const ofChoice = sourcesOfChoice(found, open.key);
  const sources = isForAll ? ofChoice : [pickOfChoice(found, open.key, active.repeated)];
  const origins = new Set(
    sources.flatMap(
      (source) => (source.from === addedSource ? texts.gameMaster : namedOrigin(source, active, host)) ?? [],
    ),
  );
  const feat = host.localize(found.entry.name);
  const sentence = origins.size > 0 ? texts.hasFrom(feat, [...origins].join(` ${texts.and} `)) : texts.has(feat);
  const times = isForAll ? timesOf({ sources: ofChoice }) : 1;
  return times > 1 ? `${sentence} ${texts.forAll(times)}` : sentence;
}

function featText({ description }: Entry, host: HostApiV1): string | undefined {
  const [first = '', ...rest] = (description ? host.localize(description) : '').split(/\n{2,}/);
  const paragraphs = categoryLine.test(first.trim()) ? rest : [first, ...rest];
  return plainText(paragraphs.join('\n')) || undefined;
}

function givenSentence(choice: Choice, host: HostApiV1): string | undefined {
  const texts = textsOf(host);
  if (choice.id === castingAbilityChoice) {
    return texts.spellcasting;
  }
  switch (choice.type === 'pick' ? choice.grantAs : undefined) {
    case 'proficiency':
      return optionTexts(host.locale).becomesProficient;
    case 'cantrip':
      return texts.cantrips;
    case 'always-prepared':
      return texts.alwaysPrepared;
    default:
      return undefined;
  }
}

function givenText(feat: Entry, choice: Choice, host: HostApiV1): string | undefined {
  if (choice.description) {
    return plainText(host.localize(choice.description));
  }
  const paragraph = choice.label && paragraphText(feat, choice.label, host);
  return paragraph ?? givenSentence(choice, host) ?? featText(feat, host);
}

function isNoun(type: string): type is Noun {
  return Object.hasOwn(en.nouns, type);
}

function declaredFilter({ open: { choice } }: FeatChoice): EntryFilter | undefined {
  return choice.type === 'pick' ? choice.from : undefined;
}

function offeredTypes(declared: EntryFilter | undefined, active: ActiveCharacter): string[] {
  const { types, ids = [] } = declared ?? {};
  return types ?? [...new Set(ids.flatMap((id) => active.find(id)?.type ?? []))];
}

function pickAmount(choice: PickChoice, offered: string[], host: HostApiV1): string {
  const texts = textsOf(host);
  const { min, max } = countRange(choice.count);
  const types = choice.options ? [] : offered;
  const nouns = (types.length > 0 ? types : ['option']).map((type): Noun => {
    if (type === 'spell' && choice.grantAs === 'cantrip') {
      return 'cantrip';
    }
    return isNoun(type) ? type : 'option';
  });
  const words = [...new Set(nouns)].map((noun) => texts.nouns[noun][max === 1 ? 0 : 1]);
  const range = min === 0 ? `${texts.upTo} ${max}` : `${min} ${texts.to} ${max}`;
  const count = min === max || max === 1 ? `${max}` : range;
  return texts.choose(count, words.join(` ${texts.or} `), words.length > 1 && max > 1);
}

function patternText(
  pattern: readonly number[],
  noun: string[] | undefined,
  mode: AssignChoice['mode'],
  host: HostApiV1,
): string {
  const texts = textsOf(host);
  const phrase = mode === 'set' ? texts.setTo : texts.raise;
  const amounts = [...new Set(pattern)].sort((left, right) => right - left);
  return amounts
    .map((amount, index) => {
      const count = pattern.filter((other) => other === amount).length;
      const word = index > 0 && count === 1 ? texts.another : (texts.numbers[count - 1] ?? `${count}`);
      return phrase(amount, word, index === 0 ? noun?.[count === 1 ? 0 : 1] : undefined);
    })
    .join(` ${texts.and} `);
}

function assignAmount({ patterns, targets, mode }: AssignChoice, host: HostApiV1): string {
  const texts = textsOf(host);
  const noun = targets.every(isAbility) ? texts.ability : texts.value;
  const isSet = mode === 'set';
  const described = patterns.map((pattern, index) =>
    patternText(pattern, isSet || index === 0 ? noun : undefined, mode, host),
  );
  return (isSet ? texts.set : texts.assign)(described.join(texts.orPattern));
}

function amountSentence(choice: Choice, offered: string[], host: HostApiV1): string {
  const texts = textsOf(host);
  switch (choice.type) {
    case 'pick':
      return pickAmount(choice, offered, host);
    case 'assign':
      return assignAmount(choice, host);
    case 'roll':
      return texts.roll(choice.dice);
    case 'table':
      return texts.result;
    case 'budget':
      return texts.spend;
  }
}

function isOptional(choice: Choice): boolean {
  const isMarked = 'optional' in choice && choice.optional === true;
  return isMarked || (choice.type === 'pick' && countRange(choice.count).min === 0);
}

function asSentence(text: string): string {
  return /[.!?:…][)"“”«»]?$/.test(text) ? text : `${text}.`;
}

function explanation(
  feat: FeatChoice,
  choice: Choice,
  offered: string[],
  active: ActiveCharacter,
  host: HostApiV1,
): string {
  const optional = isOptional(choice) ? [textsOf(host).optional] : [];
  const amount = [amountSentence(choice, offered, host), ...optional].join(' ');
  const given = givenText(feat.found.entry, choice, host);
  const before = [originSentence(feat, active, host), ...(given ? [asSentence(given)] : [])].join(' ');
  return `${clamp(before, stateLimit - amount.length - 1)} ${amount}`;
}

function groupOf(entry: Entry, host: HostApiV1): { order: number; label: string } | undefined {
  const texts = textsOf(host);
  if (entry.type === 'skill') {
    const ability = (entry.data as { ability?: string } | undefined)?.ability;
    return ability !== undefined && isAbility(ability)
      ? { order: abilityKeys.indexOf(ability), label: texts.skills(textsFor(host.locale).abilities[ability].name) }
      : undefined;
  }
  if (entry.type !== 'tool') {
    return undefined;
  }
  const kind = toolGroups.find((tag) => entry.tags?.includes(tag)) ?? 'other-tools';
  return { order: toolGroupOrder + toolGroups.indexOf(kind), label: texts.tools[kind] };
}

function groups(key: string, choice: PickChoice, active: ActiveCharacter, host: HostApiV1): OptionStates {
  const picked = active.character.choices[key]?.entries ?? [];
  const listed = choice.from?.ids ?? (choice.from?.types ?? Object.keys(listedIds)).flatMap((type) => listedIds[type] ?? []);
  const ids = [...new Set([...listed, ...picked])];
  return Object.fromEntries(
    ids.flatMap((id) => {
      const entry = listedEntries.get(id) ?? active.find(id);
      const group = entry && fitsFilter(entry, choice.from) ? groupOf(entry, host) : undefined;
      return group ? [[id, { group }] as const] : [];
    }),
  );
}

function knownProficiencies(
  { key, isTaken, until }: OfferedChoice,
  declared: EntryFilter | undefined,
  active: ActiveCharacter,
  host: HostApiV1,
): NonNullable<ChoiceState['owned']> {
  if (!declared) {
    return [];
  }
  return ownedEntries(declared, proficiencyElsewhere(active, key), isTaken, active, host, until);
}

function ownedEntries(
  declared: EntryFilter,
  isElsewhere: (source: EntryOrigin, entry: Entry) => boolean,
  isTaken: OfferedChoice['isTaken'],
  active: ActiveCharacter,
  host: HostApiV1,
  until?: number,
): NonNullable<ChoiceState['owned']> {
  const owned: NonNullable<ChoiceState['owned']> = [];
  // Why: loops without callbacks, because every choice of a step comes here and the engine pays for each call.
  for (const { entry, sources } of declared.types ? entriesOfTypes(active.entries, declared.types) : active.entries) {
    if (!fitsFilter(entry, declared)) {
      continue;
    }
    let source: EntryOrigin | undefined;
    for (let index = 0; index < sources.length; index++) {
      const candidate = sources[index]!;
      if (
        (!source || (!isGrant(source) && isGrant(candidate))) &&
        isElsewhere(candidate, entry) &&
        (until === undefined || levelOf(candidate, active) <= until)
      ) {
        source = candidate;
      }
    }
    if (source) {
      const taken = !!isTaken?.(entry.id);
      const again = !taken && isRestrictable([entry.type]) && isRepeatable(entry);
      owned.push({
        ...(again ? { repeatable: true } : {}),
        id: again || taken ? entry.id : `owned:${entry.id}`,
        label: host.localize(entry.name),
        origin: source.from === addedSource ? textsOf(host).gameMasterOrigin : originOf(source, active, host),
      });
    }
  }
  return owned;
}

function stateOf(
  feat: FeatChoice,
  offer: OfferedChoice,
  before: ChoiceState | undefined,
  active: ActiveCharacter,
  host: HostApiV1,
): ChoiceState {
  const { key, choice } = offer;
  const offered = offeredTypes(declaredFilter(feat), active);
  const hasGroups = offered.includes('skill');
  const grouped = choice.type === 'pick' && hasGroups ? groups(key, choice, active, host) : {};
  const isProficiency = choice.type === 'pick' && choice.grantAs === 'proficiency';
  return {
    ...before,
    description: explanation(feat, choice, offered, active, host),
    ...(Object.keys(grouped).length > 0 ? { options: { ...before?.options, ...grouped } } : {}),
    ...(isProficiency ? { owned: knownProficiencies(offer, declaredFilter(feat), active, host) } : {}),
  };
}

export function withFeatChoices(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const feats = new Map(
    active.entries
      .filter((found) => found.entry.type === 'feat')
      .flatMap((found) => found.choices.map((open) => [open.key, { found, open }] as const)),
  );
  const states = offers.flatMap((offer) => {
    const feat = feats.get(offer.key);
    return feat ? [[offer.key, stateOf(feat, offer, options.states?.[offer.key], active, host)] as const] : [];
  });
  return states.length > 0 ? { ...options, states: { ...options.states, ...Object.fromEntries(states) } } : options;
}

export function withProficiencies(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = offers.flatMap((offer) => {
    const { choice } = offer;
    const role = choice.type === 'pick' ? choice.grantAs : undefined;
    if (offer.pickedIn !== undefined || choice.type !== 'pick' || (role !== 'proficiency' && role !== 'expertise')) {
      return [];
    }
    const { key, wholeFilter, isTaken, until } = offer;
    const isElsewhere =
      role === 'proficiency'
        ? proficiencyElsewhere(active, key)
        : (source: EntryOrigin) => source.role === role && source.from !== key;
    const before = options.states?.[key];
    const hasGroups = offeredTypes(wholeFilter, active).includes('skill');
    const grouped = hasGroups ? groups(key, choice, active, host) : {};
    const owned = wholeFilter ? ownedEntries(wholeFilter, isElsewhere, isTaken, active, host, until) : [];
    const state: ChoiceState = {
      ...before,
      ...(Object.keys(grouped).length > 0 ? { options: { ...before?.options, ...grouped } } : {}),
      ...(owned.length > 0 ? { owned } : {}),
    };
    return Object.keys(state).length > 0 ? [[key, state] as const] : [];
  });
  return states.length > 0 ? { ...options, states: { ...options.states, ...Object.fromEntries(states) } } : options;
}

export function withHeldPicks(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  let isHolding = false;
  // Why: the callbacks of a loop make the engine pay for each offer, also for one that holds nothing.
  const mayHold = offers.filter(
    ({ choice, wholeFilter }) => choice.type === 'pick' && !choice.grantAs && isRestrictable(wholeFilter?.types ?? []),
  );
  for (const { key, choice, wholeFilter, isTaken } of mayHold) {
    if (choice.type !== 'pick' || !wholeFilter) {
      continue;
    }
    const inList = choice.list === undefined ? [] : listPicks(active, choice.list);
    const isElsewhere = ({ from }: EntryOrigin, { id }: Entry) =>
      from !== key && !inList.some((pick) => pick.id === id && pick.key === from);
    const held = ownedEntries(wholeFilter, isElsewhere, isTaken, active, host);
    if (held.length > 0) {
      states[key] = { ...states[key], owned: (states[key]?.owned ?? []).concat(held) };
      isHolding = true;
    }
  }
  return isHolding ? { ...options, states } : options;
}
