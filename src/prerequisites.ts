import {
  type CharacterDraft,
  type Entry,
  type LocalizedText,
  meetsPrerequisite,
  type Prerequisite,
} from '@lorewyrm/plugin-api';

import { isAbility, textsFor } from './tables';

type Names = { find: (id: string) => Entry | undefined; className?: LocalizedText };

const languages = {
  en: {
    level: (level: number, className = '') => `from ${className ? `${className} ` : ''}level ${level}`,
    belowLevel: (level: number, className = '') => `below ${className ? `${className} ` : ''}level ${level}`,
    needs: (what: string) => `needs ${what}`,
    atLeast: (name: string, min: number) => `${name} ${min} or higher`,
    without: (what: string) => `not with ${what}`,
    proficiencyBonus: 'Proficiency Bonus',
    unknown: 'something that is not available',
    note: (what: string) => `Prerequisite: ${what}.`,
    or: ' or ',
    and: ' and ',
  },
  de: {
    level: (level: number, className = '') => `ab Stufe ${level}${className ? ` als ${className}` : ''}`,
    belowLevel: (level: number, className = '') => `unter Stufe ${level}${className ? ` als ${className}` : ''}`,
    needs: (what: string) => `benötigt ${what}`,
    atLeast: (name: string, min: number) => `${name} ${min} oder höher`,
    without: (what: string) => `nicht mit ${what}`,
    proficiencyBonus: 'Übungsbonus',
    unknown: 'etwas, das nicht verfügbar ist',
    note: (what: string) => `Voraussetzung: ${what}.`,
    or: ' oder ',
    and: ' und ',
  },
};

type Language = keyof typeof languages;

type ScoreNames = { names: string[]; min: number };

export function flattened(parts: readonly Prerequisite[]): Prerequisite[] {
  return parts.flatMap((part) => ('all' in part ? flattened(part.all) : [part]));
}

function joinedNames(
  parts: readonly Prerequisite[],
  word: string,
  names: Names,
  language: Language,
): string | undefined {
  const texts = languages[language];
  const found = new Set<string | ScoreNames>();
  const scores = new Map<number, ScoreNames>();
  for (const part of parts) {
    if ('value' in part && isAbility(part.value)) {
      const ofMinimum = scores.get(part.min) ?? { names: [], min: part.min };
      ofMinimum.names.push(textsFor(language).abilities[part.value].name);
      scores.set(part.min, ofMinimum);
      found.add(ofMinimum);
      continue;
    }
    const name = nameOf(part, names, language);
    if (name === undefined) {
      return undefined;
    }
    found.add(name);
  }
  return [...found]
    .map((name) => (typeof name === 'string' ? name : texts.atLeast(name.names.join(word), name.min)))
    .join(word);
}

// Why: a level and a "not" need words of their own in the sentence, so they have no name.
function nameOf(prerequisite: Prerequisite, names: Names, language: Language): string | undefined {
  const texts = languages[language];
  if ('all' in prerequisite) {
    return joinedNames(flattened(prerequisite.all), texts.and, names, language);
  }
  if ('any' in prerequisite) {
    return joinedNames(prerequisite.any, texts.or, names, language);
  }
  if ('not' in prerequisite) {
    return undefined;
  }
  if ('has' in prerequisite) {
    const name = names.find(prerequisite.has)?.name;
    return name?.[language] ?? name?.en ?? texts.unknown;
  }
  const { value, min } = prerequisite;
  if (value === 'level') {
    return undefined;
  }
  if (value === 'proficiencyBonus') {
    return texts.atLeast(texts.proficiencyBonus, min);
  }
  return isAbility(value) ? joinedNames([prerequisite], texts.or, names, language) : texts.unknown;
}

function classNameIn({ className }: Names, language: Language): string | undefined {
  return className?.[language] ?? className?.en;
}

function negated(prerequisite: Prerequisite, names: Names, language: Language): string {
  const texts = languages[language];
  const name = nameOf(prerequisite, names, language);
  if (name !== undefined) {
    return texts.without(name);
  }
  if ('all' in prerequisite) {
    return phraseOf({ any: prerequisite.all.map((not) => ({ not })) }, names, language);
  }
  if ('any' in prerequisite) {
    return phraseOf({ all: prerequisite.any.map((not) => ({ not })) }, names, language);
  }
  if ('not' in prerequisite) {
    return phraseOf(prerequisite.not, names, language);
  }
  return 'value' in prerequisite
    ? texts.belowLevel(prerequisite.min, classNameIn(names, language))
    : texts.without(texts.unknown);
}

function phraseOf(prerequisite: Prerequisite, names: Names, language: Language): string {
  const texts = languages[language];
  if ('not' in prerequisite) {
    return negated(prerequisite.not, names, language);
  }
  if ('value' in prerequisite && prerequisite.value === 'level') {
    return texts.level(prerequisite.min, classNameIn(names, language));
  }
  const isAny = 'any' in prerequisite;
  const parts = isAny ? prerequisite.any : flattened([prerequisite]);
  const namedParts: Prerequisite[] = [];
  const levels: string[] = [];
  const others: string[] = [];
  // Why: a loop without callbacks, because every prerequisite of the candidates of a choice comes here and the engine
  // pays for each.
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!;
    if (nameOf(part, names, language) !== undefined) {
      namedParts.push(part);
    } else {
      ('value' in part ? levels : others).push(phraseOf(part, names, language));
    }
  }
  const named = joinedNames(namedParts, isAny ? texts.or : texts.and, names, language);
  return [...levels, ...(named ? [texts.needs(named)] : []), ...others].join(isAny ? texts.or : ', ');
}

function sentence(prerequisite: Prerequisite, names: Names, language: Language): string {
  const text = phraseOf(prerequisite, names, language);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function prerequisiteNoteOf(entry: Entry | null): LocalizedText | undefined {
  return (entry?.data as { prerequisiteNote?: LocalizedText } | undefined)?.prerequisiteNote;
}

type Requirement = { prerequisites?: Prerequisite; note?: LocalizedText };

export function requirementText({ prerequisites, note }: Requirement, names: Names): LocalizedText {
  const textIn = (language: Language) =>
    [
      ...(prerequisites ? [sentence(prerequisites, names, language)] : []),
      ...(note ? [languages[language].note(note[language] ?? note.en)] : []),
    ].join(' ');
  return { en: textIn('en'), de: textIn('de') };
}

export function canBeMet(prerequisite: Prerequisite, character: CharacterDraft, isScoreMet = true): boolean {
  if ('all' in prerequisite) {
    return prerequisite.all.every((part) => canBeMet(part, character, isScoreMet));
  }
  if ('any' in prerequisite) {
    return prerequisite.any.some((part) => canBeMet(part, character, isScoreMet));
  }
  if ('not' in prerequisite) {
    return !canBeMet(prerequisite.not, character, !isScoreMet);
  }
  return 'value' in prerequisite && isAbility(prerequisite.value)
    ? isScoreMet
    : meetsPrerequisite(prerequisite, character);
}
