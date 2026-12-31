import type {
  Entry,
  HostApiV1,
  LocalizedText,
  StatblockChoice,
  StatblockChoiceOption,
  StatblockReadRequest,
} from '@lorewyrm/plugin-api';

import { isObject, isText, isWhole, readText } from './action-rules';
import { challengeRatingBonus, challengeRatingKey } from './challenge-rating';
import { srdLanguages } from './languages';
import { isSize, lineIds, type Size, statblockTexts } from './statblock-texts';
import { modifier } from './stats';
import { skillId, skills, xpByChallengeRating } from './tables';

const readFields = [
  'size',
  'creatureType',
  'subtypes',
  'alignment',
  'ac',
  'initiative',
  'hp',
  'hpDice',
  'abilities',
  'saves',
  'skills',
  'cr',
  'xp',
  'xpInLair',
  ...lineIds,
] as const;

export type StatblockValues = Partial<Record<(typeof readFields)[number], unknown>>;

type Source = { description: string; data: StatblockValues };

type Replacement = { text: LocalizedText; with: LocalizedText };

type SingleSize = Exclude<Size, 'small-or-medium'>;

type MonsterChoice =
  | { kind: 'size'; id: 'size'; sizes: readonly SingleSize[] }
  | { kind: 'languages'; id: string; count: number }
  | { kind: 'skill'; id: string; label: LocalizedText; advantage: boolean; replaces: readonly Replacement[] }
  | {
      kind: 'text';
      id: string;
      label: LocalizedText;
      options: readonly StatblockChoiceOption[];
      replaces: readonly Replacement[];
    };

const languagePhrases = {
  en: {
    numbers: ['one', 'two', 'three', 'four', 'five'],
    more: (number: string, count: number) => `plus ${number} other ${count === 1 ? 'language' : 'languages'}`,
    separator: ',?\\s+and\\s+|,\\s+',
    list: (names: string[]) =>
      names.length > 2 ? `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}` : names.join(' and '),
    openList: (names: string[], more: string) => `${names.join(', ')}, ${more}`,
    openSentence: (names: string[], more: string) => `${languagePhrases.en.list(names)} ${more}`,
  },
  de: {
    numbers: ['eine', 'zwei', 'drei', 'vier', 'fünf'],
    more: (number: string, count: number) => `und ${number} weitere ${count === 1 ? 'Sprache' : 'Sprachen'}`,
    separator: ',\\s+|\\s+und\\s+',
    list: (names: string[]) =>
      names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names.join(''),
    openList: (names: string[], more: string) => `${names.join(', ')} ${more}`,
    openSentence: (names: string[], more: string) => `${names.join(', ')} ${more}`,
  },
};

const mostLanguages = languagePhrases.en.numbers.length;
const passivePerception = '(Passive\\s+(?:Perception|Wahrnehmung)\\s+)(\\d+)';

const inBoth = (read: (texts: ReturnType<typeof statblockTexts>) => string): LocalizedText => ({
  en: read(statblockTexts('en')),
  de: read(statblockTexts('de')),
});

const space = (en: string, de: string): LocalizedText => ({
  en: `Controls a space of ${en} feet.`,
  de: `Kontrolliert einen Bereich von ${de}.`,
});

const sizeDescriptions: Record<SingleSize, LocalizedText> = {
  tiny: space('2½ by 2½', '0,75 m x 0,75 m'),
  small: space('5 by 5', '1,5 m x 1,5 m'),
  medium: space('5 by 5', '1,5 m x 1,5 m'),
  large: space('10 by 10', '3 m x 3 m'),
  huge: space('15 by 15', '4,5 m x 4,5 m'),
  gargantuan: space('20 by 20', '6 m x 6 m'),
};

const skillDescription: LocalizedText = {
  en: 'The creature gets its bonus with this skill. Perception also raises its Passive Perception.',
  de: 'Die Kreatur erhält ihren Bonus mit dieser Fertigkeit. Wahrnehmung erhöht auch ihre Passive Wahrnehmung.',
};

const advantageDescription: LocalizedText = {
  en: 'The creature gets its bonus with this skill and has Advantage on ability checks with it. Perception also raises its Passive Perception.',
  de: 'Die Kreatur erhält ihren Bonus mit dieser Fertigkeit und ist bei Attributswürfen damit im Vorteil. Wahrnehmung erhöht auch ihre Passive Wahrnehmung.',
};

const isSlug = (value: unknown): value is string =>
  isText(value) && value.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);

function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const ids = items.map(({ id }) => id);
  return items.filter(({ id }, index) => ids.indexOf(id) === index);
}

function readSizes(value: unknown): MonsterChoice[] {
  const ids = Array.isArray(value) ? value.map((size) => (isText(size) ? size.trim().toLowerCase() : '')) : [];
  const sizes = [...new Set(ids.filter(isSize))].filter((id): id is SingleSize => id !== 'small-or-medium');
  return sizes.length > 1 ? [{ kind: 'size', id: 'size', sizes }] : [];
}

function readReplacements(value: unknown): Replacement[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const replaces = value.flatMap((item: unknown) => {
    const phrase = isObject(item) ? readText(item.text) : undefined;
    const result = isObject(item) ? readText(item.with) : undefined;
    return phrase && result && Object.values(phrase).every((words) => words.trim() !== '')
      ? [{ text: phrase, with: result }]
      : [];
  });
  return replaces.length === value.length ? replaces : undefined;
}

function readOptions(value: unknown): StatblockChoiceOption[] {
  const options = Array.isArray(value) ? value : [];
  return uniqueById(
    options.flatMap((option: unknown) => {
      const label = isObject(option) ? readText(option.label) : undefined;
      const description = isObject(option) ? readText(option.description) : undefined;
      return isObject(option) && isSlug(option.id) && label
        ? [{ id: option.id, label, ...(description ? { description } : {}) }]
        : [];
    }),
  );
}

function readChoice(value: unknown): MonsterChoice[] {
  if (!isObject(value) || !isSlug(value.id)) {
    return [];
  }
  const { id, kind, count, advantage } = value;
  if (kind === 'languages') {
    return isWhole(count) && count >= 1 && count <= mostLanguages ? [{ kind, id, count }] : [];
  }
  const label = readText(value.label);
  const replaces = readReplacements(value.replaces);
  if (!label || !replaces) {
    return [];
  }
  switch (kind) {
    case 'skill':
      return advantage === undefined || typeof advantage === 'boolean'
        ? [{ kind, id, label, advantage: advantage === true, replaces }]
        : [];
    case 'text':
      return [{ kind, id, label, options: readOptions(value.options), replaces }];
    default:
      return [];
  }
}

function readChoices({ data = {} }: StatblockReadRequest): MonsterChoice[] {
  const items: unknown[] = Array.isArray(data.choices) ? data.choices : [];
  const choices = uniqueById([...readSizes(data.size), ...items.flatMap(readChoice)]);
  const languages = choices.find(({ kind }) => kind === 'languages');
  return choices.filter((choice) => choice.kind !== 'languages' || choice === languages);
}

function wordsPattern(words: string): string {
  return words
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
}

function longestFirst(names: readonly string[]): string[] {
  return [...names].sort((left, right) => right.length - left.length);
}

function languageEntries(host: HostApiV1): { id: string; entry: Entry }[] {
  return srdLanguages.flatMap((entryId) => {
    const entry = host.entries.get<Entry>(entryId);
    return entry ? [{ id: entryId.split(':').at(-1)!, entry }] : [];
  });
}

function namedLanguages(names: readonly string[], languages: unknown): Set<string> {
  const named = new Set<string>();
  let rest = isText(languages) ? languages : '';
  for (const name of longestFirst(names)) {
    const left = rest.replace(new RegExp(`\\b${wordsPattern(name)}\\b`, 'gi'), ';');
    if (left !== rest) {
      named.add(name);
      rest = left;
    }
  }
  return named;
}

function skillsPickedBefore(id: string, request: StatblockReadRequest): string[] {
  const choices = readChoices(request);
  const index = choices.findIndex((choice) => choice.id === id);
  return choices
    .slice(0, index)
    .flatMap((choice) => (choice.kind === 'skill' ? (request.choices?.[choice.id]?.options ?? []) : []));
}

function entryOption(id: string, { name, summary }: Entry): StatblockChoiceOption {
  return { id, label: name, ...(summary ? { description: summary } : {}) };
}

function optionsOf(
  choice: MonsterChoice,
  request: StatblockReadRequest,
  host: HostApiV1,
): readonly StatblockChoiceOption[] {
  const { data = {} } = request;
  switch (choice.kind) {
    case 'size':
      return choice.sizes.map((id) => ({
        id,
        label: inBoth(({ sizes }) => sizes[id]),
        description: sizeDescriptions[id],
      }));
    case 'languages': {
      const languages = languageEntries(host);
      const known = namedLanguages(
        languages.map(({ entry }) => entry.name.en!),
        data.languages,
      );
      return languages
        .filter(({ entry }) => !known.has(entry.name.en!))
        .map(({ id, entry }) => entryOption(id, entry));
    }
    case 'skill': {
      const bonuses = isObject(data.skills) ? data.skills : {};
      const picked = skillsPickedBefore(choice.id, request);
      return Object.keys(skills).flatMap((id) => {
        const entry = isWhole(bonuses[id]) || picked.includes(id) ? null : host.entries.get<Entry>(skillId(id));
        return entry ? [entryOption(id, entry)] : [];
      });
    }
    case 'text':
      return choice.options;
  }
}

function headOf(choice: MonsterChoice): Pick<StatblockChoice, 'label' | 'description' | 'count'> {
  switch (choice.kind) {
    case 'size':
      return { label: inBoth(({ size }) => size), count: 1 };
    case 'languages':
      return { label: inBoth(({ lines }) => lines.languages), count: choice.count };
    case 'skill':
      return {
        label: choice.label,
        description: choice.advantage ? advantageDescription : skillDescription,
        count: 1,
      };
    case 'text':
      return { label: choice.label, count: 1 };
  }
}

export function statblockChoices(request: StatblockReadRequest, host: HostApiV1): StatblockChoice[] {
  return readChoices(request).flatMap((choice) => {
    const options = [...optionsOf(choice, request, host)];
    const { count, ...head } = headOf(choice);
    return options.length > 0
      ? [{ id: choice.id, type: 'pick' as const, ...head, count: Math.min(count, options.length), options }]
      : [];
  });
}

function withTexts({ description, data }: Source, change: (text: string) => string): Source {
  const lines = lineIds.flatMap((id) => {
    const line = data[id];
    return isText(line) ? [[id, change(line)]] : [];
  });
  return { description: change(description), data: { ...data, ...Object.fromEntries(lines) } };
}

function withReplacements(source: Source, replaces: readonly Replacement[], option: LocalizedText): Source {
  const changes = replaces.flatMap((replacement) =>
    Object.entries(replacement.text).map(([locale, phrase]) => ({
      phrase: new RegExp(wordsPattern(phrase), 'g'),
      result: (replacement.with[locale] ?? replacement.with.en!)
        .split('{option}')
        .join(option[locale] ?? option.en!),
    })),
  );
  return withTexts(source, (text) =>
    changes.reduce((changed, { phrase, result }) => changed.replace(phrase, () => result), text),
  );
}

function withLanguages(
  source: Source,
  count: number,
  picked: readonly StatblockChoiceOption[],
  host: HostApiV1,
): Source {
  const entries = languageEntries(host).map(({ entry }) => entry);
  const changes = (['en', 'de'] as const).map((locale) => {
    const { numbers, more, separator, list, openList, openSentence } = languagePhrases[locale];
    const nameIn = (name: LocalizedText) => name[locale] ?? name.en!;
    const phraseOf = (amount: number) => more(numbers[amount - 1]!, amount);
    const names = longestFirst(entries.map(({ name }) => nameIn(name)))
      .map(wordsPattern)
      .join('|');
    const pattern = `((?:(?:${names})(?:${separator}))*(?:${names}|\\S+?)),?\\s+${wordsPattern(phraseOf(count))}\\b`;
    return (text: string) =>
      text.replace(new RegExp(pattern, 'g'), (match: string, known: string, offset: number) => {
        const languages = [...known.split(new RegExp(separator)), ...picked.map(({ label }) => nameIn(label))];
        const isLineEnd = /^[^\S\n]*(?:$|[\n;]|\*\*)/.test(text.slice(offset + match.length));
        if (picked.length < count) {
          return (isLineEnd ? openList : openSentence)(languages, phraseOf(count - picked.length));
        }
        return isLineEnd ? languages.join(', ') : list(languages);
      });
  });
  return withTexts(source, (text) => changes.reduce((changed, change) => change(changed), text));
}

function withPassivePerception(source: Source, bonus: number): Source {
  const raised = (_: string, label: string, value: string) => `${label}${Number(value) + bonus}`;
  const { senses } = source.data;
  const value = isObject(senses) ? senses.passivePerception : undefined;
  return {
    description: source.description.replace(
      new RegExp(`(\\*\\*(?:Senses|Sinne):?\\*\\*[^\\n]*?${passivePerception})`, 'gi'),
      (line: string) => line.replace(new RegExp(`${passivePerception}$`, 'i'), raised),
    ),
    data: {
      ...source.data,
      ...(isText(senses) ? { senses: senses.replace(new RegExp(passivePerception, 'gi'), raised) } : {}),
      ...(isObject(senses) && isWhole(value) ? { senses: { ...senses, passivePerception: value + bonus } } : {}),
    },
  };
}

function withSkill(source: Source, id: string, hasAdvantage: boolean): Source {
  const { abilities, skills: listed, cr } = source.data;
  const bonuses = isObject(listed) ? listed : {};
  const ability = isObject(abilities) ? abilities[skills[id]!] : undefined;
  const { score, mod } = isObject(ability) ? ability : { score: ability };
  const rating = challengeRatingKey(cr);
  const proficiencyBonus = challengeRatingBonus(
    rating !== undefined && Object.hasOwn(xpByChallengeRating, rating) ? rating : undefined,
  );
  const bonus = (isWhole(mod) ? mod : modifier(isWhole(score) ? score : 10)) + proficiencyBonus;
  const data = {
    ...source.data,
    skills: Object.fromEntries(Object.keys(skills).map((skill) => [skill, skill === id ? bonus : bonuses[skill]])),
  };
  return id === 'perception'
    ? withPassivePerception({ ...source, data }, proficiencyBonus + (hasAdvantage ? 5 : 0))
    : { ...source, data };
}

function withPick(
  source: Source,
  choice: MonsterChoice,
  picked: readonly [StatblockChoiceOption, ...StatblockChoiceOption[]],
  host: HostApiV1,
): Source {
  const [{ id, label }] = picked;
  switch (choice.kind) {
    case 'size':
      return { ...source, data: { ...source.data, size: id } };
    case 'languages':
      return withLanguages(source, choice.count, picked, host);
    case 'skill':
      return withReplacements(withSkill(source, id, choice.advantage), choice.replaces, label);
    case 'text':
      return withReplacements(source, choice.replaces, label);
  }
}

export function withPicks(request: StatblockReadRequest, host: HostApiV1): Source {
  const { description = '', data = {}, choices = {} } = request;
  const source: Source = { description, data: Object.fromEntries(readFields.map((field) => [field, data[field]])) };
  if (Object.keys(choices).length === 0) {
    return source;
  }
  return readChoices(request).reduce((changed, choice) => {
    const ids = choices[choice.id]?.options ?? [];
    const [first, ...others] = optionsOf(choice, request, host)
      .filter(({ id }) => ids.includes(id))
      .slice(0, headOf(choice).count);
    return first ? withPick(changed, choice, [first, ...others], host) : changed;
  }, source);
}
