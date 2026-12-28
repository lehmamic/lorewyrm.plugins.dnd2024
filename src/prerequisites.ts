import type { Entry, LocalizedText, Prerequisite } from '@lorewyrm/plugin-api';

import { isAbility, textsFor } from './tables';

type Find = (id: string) => Entry | undefined;

const languages = {
  en: {
    level: (level: number) => `from level ${level}`,
    needs: (what: string) => `needs ${what}`,
    atLeast: (name: string, min: number) => `${name} ${min} or higher`,
    without: (what: string) => `not with ${what}`,
    or: ' or ',
    and: ' and ',
  },
  de: {
    level: (level: number) => `ab Stufe ${level}`,
    needs: (what: string) => `benötigt ${what}`,
    atLeast: (name: string, min: number) => `${name} ${min} oder höher`,
    without: (what: string) => `nicht mit ${what}`,
    or: ' oder ',
    and: ' und ',
  },
};

type Language = keyof typeof languages;

function levelsOf(prerequisite: Prerequisite): number[] {
  if ('all' in prerequisite) {
    return prerequisite.all.flatMap(levelsOf);
  }
  return 'value' in prerequisite && prerequisite.value === 'level' ? [prerequisite.min] : [];
}

function needOf(prerequisite: Prerequisite, find: Find, language: Language): string[] {
  const texts = languages[language];
  if ('all' in prerequisite) {
    return prerequisite.all.flatMap((part) => needOf(part, find, language));
  }
  if ('any' in prerequisite) {
    return [prerequisite.any.flatMap((part) => needOf(part, find, language)).join(texts.or)];
  }
  if ('not' in prerequisite) {
    return needOf(prerequisite.not, find, language).map(texts.without);
  }
  if ('has' in prerequisite) {
    const name = find(prerequisite.has)?.name;
    return [name?.[language] ?? name?.en ?? prerequisite.has.split(':').pop()!];
  }
  const { value, min } = prerequisite;
  if (value === 'level') {
    return [];
  }
  return [texts.atLeast(isAbility(value) ? textsFor(language).abilities[value].name : value, min)];
}

function sentence(prerequisite: Prerequisite, find: Find, language: Language): string {
  const texts = languages[language];
  const needs = needOf(prerequisite, find, language);
  const parts = [
    ...levelsOf(prerequisite).map(texts.level),
    ...(needs.length > 0 ? [texts.needs(needs.join(texts.and))] : []),
  ];
  const text = parts.join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function requirementText(prerequisite: Prerequisite, find: Find): LocalizedText {
  return { en: sentence(prerequisite, find, 'en'), de: sentence(prerequisite, find, 'de') };
}
