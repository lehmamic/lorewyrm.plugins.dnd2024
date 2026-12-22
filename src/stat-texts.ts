import type { LocalizedText } from '@lorewyrm/plugin-api';

import { isSize, type Size, statblockTexts } from './statblock-texts';
import type { CharacterSheet } from './stats';
import { textsFor } from './tables';

const hitDieLetters = { en: 'd', de: 'W' };

function inEveryLanguage(text: (locale: string) => string): LocalizedText {
  return { en: text('en'), de: text('de') };
}

function sizeOf({ active, entries }: CharacterSheet): Size | undefined {
  const species = entries.find(({ entry }) => entry.type === 'species')?.entry;
  if (!species) {
    return undefined;
  }
  const sizes = [(species.data as { size?: string | string[] } | undefined)?.size ?? []].flat();
  const chosen = active.character.choices[`${species.id}#size`]?.options?.[0];
  return [chosen, sizes.length === 1 ? sizes[0] : undefined].find((size) => size !== undefined && isSize(size)) as
    Size | undefined;
}

export function derivedTexts(sheet: CharacterSheet): Record<string, LocalizedText> {
  const { level, spellcastingAbility, values } = sheet;
  const size = sizeOf(sheet);
  const speed = values['speed.walk'];
  const sides = values['hitDie.sides'];
  return {
    ...(size ? { size: inEveryLanguage((locale) => statblockTexts(locale).sizes[size]) } : {}),
    ...(speed === undefined ? {} : { speed: { en: `${speed} ft.`, de: `${speed} Fuß` } }),
    ...(sides === undefined
      ? {}
      : { hitDice: { en: `${level}${hitDieLetters.en}${sides}`, de: `${level}${hitDieLetters.de}${sides}` } }),
    ...(spellcastingAbility
      ? { spellcastingAbility: inEveryLanguage((locale) => textsFor(locale).abilities[spellcastingAbility].name) }
      : {}),
  };
}
