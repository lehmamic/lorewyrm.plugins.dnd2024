import type { RollCircumstance } from '@lorewyrm/plugin-api';

import type { WeaponCondition, WeaponFilter, WornCondition, WornKind } from './armor-rules';
import { weaponProperties } from './option-texts';

export type HindranceKind = 'no-training' | 'stealth' | 'other-weapon';

type ArmorTexts = {
  marks: Record<RollCircumstance['tone'], { label: string; short: string }>;
  conditionalAdvantage: { label: string; short: string };
  automaticFailure: { label: string; short: string };
  extraDie: string;
  criticalFrom: (range: string) => string;
  minimum: (minimum: number) => string;
  reasons: Record<HindranceKind, (item: string) => string>;
  heavyWeapon: (weapon: string, ability: 'str' | 'dex') => string;
  armorTraining: (armor: string) => string;
  shieldTraining: (shield: string) => string;
  armorStrength: (armor: string, strength: number) => string;
  kinds: Record<Exclude<WornKind, 'none'>, string>;
  and: string;
  or: string;
  shield: string;
  withoutArmor: string;
  withoutArmorAndShield: string;
  withoutKinds: (kinds: string) => string;
  inKinds: (kinds: string) => string;
  withShield: string;
  withoutShield: string;
  withoutWeapon: string;
  withWeapon: string;
  withoutWeaponAndShield: string;
  withoutArmorWeaponAndShield: string;
  otherWeapons: (kinds: string) => string;
  either: (conditions: string) => string;
  weaponKind: (category: string, range: WeaponFilter['range']) => string;
  only: (condition: string) => string;
  unavailable: string;
};

const texts: Record<'en' | 'de', ArmorTexts> = {
  en: {
    marks: {
      favorable: { label: 'Advantage', short: 'A' },
      unfavorable: { label: 'Disadvantage', short: 'D' },
      impossible: { label: 'Not possible', short: 'X' },
    },
    conditionalAdvantage: { label: 'Advantage under a condition', short: 'A?' },
    automaticFailure: { label: 'Automatic failure', short: 'X' },
    extraDie: 'Extra die',
    criticalFrom: (range) => `Critical Hit on ${range}`,
    minimum: (minimum) => `A d20 roll below ${minimum} counts as ${minimum}`,
    reasons: {
      'no-training': (armor) => `No training with ${armor}`,
      stealth: (armor) => `Wearing ${armor}`,
      'other-weapon': (weapon) => `Attack with a weapon other than ${weapon}`,
    },
    heavyWeapon: (weapon, ability) =>
      `${weapon} is Heavy: ${ability === 'str' ? 'Strength' : 'Dexterity'} below 13`,
    armorTraining: (armor) =>
      `No training with ${armor}: Disadvantage on D20 Tests with Strength or Dexterity, and no spells can be cast.`,
    shieldTraining: (shield) => `No training with ${shield}: no Armor Class bonus.`,
    armorStrength: (armor, strength) => `${armor} requires Strength ${strength}: speed reduced by 10 ft.`,
    kinds: { light: 'light', medium: 'medium', heavy: 'heavy' },
    and: 'and',
    or: 'or',
    shield: 'shield',
    withoutArmor: 'without armor',
    withoutArmorAndShield: 'without armor and shield',
    withoutKinds: (kinds) => `without ${kinds} armor`,
    inKinds: (kinds) => `in ${kinds} armor`,
    withShield: 'with a shield',
    withoutShield: 'without a shield',
    withoutWeapon: 'without a weapon',
    withWeapon: 'with a weapon',
    withoutWeaponAndShield: 'without weapon and shield',
    withoutArmorWeaponAndShield: 'without armor, weapon and shield',
    otherWeapons: (kinds) => `without weapons other than ${kinds}`,
    either: (conditions) => `either ${conditions}`,
    weaponKind: (category, range) => {
      const kind = { simple: 'Simple', martial: 'Martial' }[category] ?? category;
      return `${kind} ${range === 'melee' ? 'Melee' : 'Ranged'} weapons`;
    },
    only: (condition) => `only ${condition}`,
    unavailable: 'Not available',
  },
  de: {
    marks: {
      favorable: { label: 'Vorteil', short: 'V' },
      unfavorable: { label: 'Nachteil', short: 'N' },
      impossible: { label: 'Nicht möglich', short: 'X' },
    },
    conditionalAdvantage: { label: 'Vorteil unter einer Bedingung', short: 'V?' },
    automaticFailure: { label: 'Misslingt automatisch', short: 'X' },
    extraDie: 'Zusatzwürfel',
    criticalFrom: (range) => `Kritischer Treffer bei ${range}`,
    minimum: (minimum) => `Ein W20-Wurf unter ${minimum} zählt als ${minimum}`,
    reasons: {
      'no-training': (armor) => `Keine Vertrautheit mit ${armor}`,
      stealth: (armor) => `${armor} angelegt`,
      'other-weapon': (weapon) => `Angriff mit einer anderen Waffe als ${weapon}`,
    },
    heavyWeapon: (weapon, ability) =>
      `${weapon} ist schwer: ${ability === 'str' ? 'Stärke' : 'Geschicklichkeit'} unter 13`,
    armorTraining: (armor) =>
      `Keine Vertrautheit mit ${armor}: Nachteil bei W20-Prüfungen mit Stärke oder Geschicklichkeit, und du kannst keine Zauber wirken.`,
    shieldTraining: (shield) => `Keine Vertrautheit mit ${shield}: kein Bonus auf die Rüstungsklasse.`,
    armorStrength: (armor, strength) => `${armor} erfordert Stärke ${strength}: Bewegungsrate um 10 Fuß verringert.`,
    kinds: { light: 'leichte', medium: 'mittelschwere', heavy: 'schwere' },
    and: 'und',
    or: 'oder',
    shield: 'Schild',
    withoutArmor: 'ohne Rüstung',
    withoutArmorAndShield: 'ohne Rüstung und Schild',
    withoutKinds: (kinds) => `ohne ${kinds} Rüstung`,
    inKinds: (kinds) => `in ${kinds.replace(/e\b/g, 'er')} Rüstung`,
    withShield: 'mit Schild',
    withoutShield: 'ohne Schild',
    withoutWeapon: 'ohne Waffe',
    withWeapon: 'mit Waffe',
    withoutWeaponAndShield: 'ohne Waffe und Schild',
    withoutArmorWeaponAndShield: 'ohne Rüstung, Waffe und Schild',
    otherWeapons: (kinds) => `ohne andere Waffen als ${kinds}`,
    either: (conditions) => `entweder ${conditions}`,
    weaponKind: (category, range) => {
      const weapons = range === 'melee' ? 'Nahkampf' : 'Fernkampf';
      if (category === 'martial') {
        return `${weapons}-Kriegswaffen`;
      }
      return `${category === 'simple' ? 'einfache' : category} ${weapons}waffen`;
    },
    only: (condition) => `nur ${condition}`,
    unavailable: 'Nicht verfügbar',
  },
};

const reasonLimit = 1000;

export function armorTexts(locale: string): ArmorTexts {
  return locale.split('-')[0] === 'de' ? texts.de : texts.en;
}

export function diceText(dice: string, locale: string): string {
  return locale.split('-')[0] === 'de' ? dice.replace('d', 'W') : dice;
}

export function withinLimit(text: string, limit = reasonLimit): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

function listed(words: string[], last: string) {
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}` : words.join('');
}

function armorPhrase(kinds: readonly WornKind[] | undefined, words: ArmorTexts): string | undefined {
  if (!kinds) {
    return undefined;
  }
  const worn = (['light', 'medium', 'heavy'] as const).filter((kind) => kinds.includes(kind));
  if (!kinds.includes('none')) {
    return words.inKinds(
      listed(
        worn.map((kind) => words.kinds[kind]),
        words.or,
      ),
    );
  }
  if (worn.length === 0) {
    return words.withoutArmor;
  }
  const excluded = (['light', 'medium', 'heavy'] as const).filter((kind) => !kinds.includes(kind));
  return excluded.length > 0
    ? words.withoutKinds(
        listed(
          excluded.map((kind) => words.kinds[kind]),
          words.or,
        ),
      )
    : undefined;
}

function weaponPhrase(weapons: WeaponCondition | undefined, locale: string): string | undefined {
  const words = armorTexts(locale);
  if (weapons === undefined) {
    return undefined;
  }
  if (weapons === 'none') {
    return words.withoutWeapon;
  }
  if (weapons === 'any') {
    return words.withWeapon;
  }
  const language = locale.split('-')[0] === 'de' ? 'de' : 'en';
  const kinds = weapons.only.map(({ category, range, property }) => {
    const named = property === undefined ? undefined : (weaponProperties[property]?.[language] ?? property);
    return `${words.weaponKind(category, range)}${named ? ` (${named})` : ''}`;
  });
  return words.otherWeapons(listed(kinds, words.or));
}

function conditionPhrase({ armor, shield, weapons, anyOf }: WornCondition, locale: string): string {
  const words = armorTexts(locale);
  const phrase = armorPhrase(armor, words);
  const isUnarmored = phrase === words.withoutArmor && shield === false;
  const isBare = weapons === 'none' && shield === false;
  const shieldPhrase = shield === undefined ? undefined : shield ? words.withShield : words.withoutShield;
  const worn = isUnarmored
    ? [isBare ? words.withoutArmorWeaponAndShield : words.withoutArmorAndShield]
    : [phrase, isBare ? words.withoutWeaponAndShield : shieldPhrase];
  const held = isBare ? undefined : weaponPhrase(weapons, locale);
  const own = [...worn, held].filter(Boolean);
  const parts = (anyOf ?? []).map((part) => conditionPhrase(part, locale)).filter(Boolean);
  const alternatives = listed(parts, words.or);
  const shown = own.length > 0 && parts.length > 1 ? words.either(alternatives) : alternatives;
  return [...own, shown].filter(Boolean).join(` ${words.and} `);
}

export function conditionText(condition: WornCondition, locale: string): string {
  return armorTexts(locale).only(conditionPhrase(condition, locale));
}
