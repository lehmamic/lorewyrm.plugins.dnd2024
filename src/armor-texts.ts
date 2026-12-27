import type { RollCircumstance } from '@lorewyrm/plugin-api';

import type { WornCondition, WornKind } from './armor-rules';

export type HindranceKind = 'no-training' | 'stealth';

type ArmorTexts = {
  marks: Record<RollCircumstance['tone'], { label: string; short: string }>;
  reasons: Record<HindranceKind, (armor: string) => string>;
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
    reasons: {
      'no-training': (armor) => `No training with ${armor}`,
      stealth: (armor) => `Wearing ${armor}`,
    },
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
    only: (condition) => `only ${condition}`,
    unavailable: 'Not available',
  },
  de: {
    marks: {
      favorable: { label: 'Vorteil', short: 'V' },
      unfavorable: { label: 'Nachteil', short: 'N' },
      impossible: { label: 'Nicht möglich', short: 'X' },
    },
    reasons: {
      'no-training': (armor) => `Keine Vertrautheit mit ${armor}`,
      stealth: (armor) => `${armor} angelegt`,
    },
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
    only: (condition) => `nur ${condition}`,
    unavailable: 'Nicht verfügbar',
  },
};

const reasonLimit = 1000;

export function armorTexts(locale: string): ArmorTexts {
  return locale.split('-')[0] === 'de' ? texts.de : texts.en;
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

export function conditionText({ armor, shield }: WornCondition, locale: string): string {
  const words = armorTexts(locale);
  const phrase = armorPhrase(armor, words);
  if (phrase === words.withoutArmor && shield === false) {
    return words.only(words.withoutArmorAndShield);
  }
  const shieldPhrase = shield === undefined ? undefined : shield ? words.withShield : words.withoutShield;
  return words.only([phrase, shieldPhrase].filter((part) => part !== undefined).join(` ${words.and} `));
}
