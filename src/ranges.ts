import type { Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { maximumAmount } from './action-rules';
import { withinLimit } from './armor-texts';
import type { ActiveEntry } from './character';
import { optionTexts } from './option-texts';
import type { CharacterSheet } from './stats';
import { type ReachSelection, selectsSpell } from './value-rules';

type WeaponData = { properties?: string[]; range?: { normal: number; long: number } };

type SpellData = { range?: string | number; rangeFeet?: number };

type Locale = 'en' | 'de';

type Written = (locale: Locale) => string;

const rangeLimit = 300;
const reachFeet = 5;
const longReachFeet = 10;

const words: Record<
  Locale,
  { named: Record<string, string>; miles: (miles: number) => string; onOwnTurn: (distance: string) => string }
> = {
  en: {
    named: { Self: 'Self', Touch: 'Touch', Special: 'Special' },
    miles: (miles) => `${miles} mi.`,
    onOwnTurn: (distance) => `${distance} on your turn`,
  },
  de: {
    named: { Self: 'Selbst', Touch: 'Berührung', Special: 'Besonders' },
    miles: (miles) => `${miles} ${miles === 1 ? 'Meile' : 'Meilen'}`,
    onOwnTurn: (distance) => `${distance} in deinem Zug`,
  },
};

function inBoth(written: Written): LocalizedText {
  return { en: withinLimit(written('en'), rangeLimit), de: withinLimit(written('de'), rangeLimit) };
}

function reachOf(sheet: CharacterSheet, base: number, covers: (attacks: ReachSelection) => boolean): Written {
  let always = base;
  let onOwnTurn = 0;
  for (const { rule, source } of sheet.valueRules) {
    if (rule.kind !== 'reach' || !covers(rule.attacks)) {
      continue;
    }
    if (rule.during === 'own-turn') {
      onOwnTurn += maximumAmount(rule.feet, source, sheet);
    } else {
      always += maximumAmount(rule.feet, source, sheet);
    }
  }
  return (locale) => {
    const { feet } = optionTexts(locale);
    return onOwnTurn === 0 ? feet(always) : `${feet(always)}, ${words[locale].onOwnTurn(feet(always + onOwnTurn))}`;
  };
}

export function weaponRange(sheet: CharacterSheet, weapon: Entry): LocalizedText | undefined {
  const { properties = [], range } = (weapon.data ?? {}) as WeaponData;
  const covers = (attacks: ReachSelection) =>
    attacks.by === 'weapons' && (attacks.properties?.some((property) => properties.includes(property)) ?? true);
  const base = properties.includes('reach') ? longReachFeet : reachFeet;
  const distances: Written[] = [
    ...(weapon.tags?.includes('ranged') ? [] : [reachOf(sheet, base, covers)]),
    ...(range ? [(locale: Locale) => optionTexts(locale).feet(`${range.normal}/${range.long}`)] : []),
  ];
  return distances.length > 0
    ? inBoth((locale) => distances.map((written) => written(locale)).join(` ${optionTexts(locale).or} `))
    : undefined;
}

export function unarmedRange(sheet: CharacterSheet): LocalizedText {
  return inBoth(reachOf(sheet, reachFeet, (attacks) => attacks.by === 'unarmed'));
}

export function spellRange(sheet: CharacterSheet, spell: ActiveEntry): LocalizedText | undefined {
  const { range: given = '', rangeFeet } = (spell.entry.data ?? {}) as SpellData;
  const range = String(given);
  if (rangeFeet === undefined) {
    return range ? inBoth((locale) => words[locale].named[range] ?? range) : undefined;
  }
  const bonus = sheet.valueRules.reduce((total, { rule, source }) => {
    const applies =
      rule.kind === 'spell-range' &&
      rangeFeet >= (rule.minRangeFeet ?? 0) &&
      selectsSpell(rule.spells, spell, source, sheet.active);
    return applies ? total + maximumAmount(rule.feet, source, sheet) : total;
  }, 0);
  const miles = bonus === 0 ? /^(\d+) miles?$/.exec(range)?.[1] : undefined;
  return inBoth((locale) =>
    miles ? words[locale].miles(Number(miles)) : optionTexts(locale).feet(rangeFeet + bonus),
  );
}
