export const sizes = ['tiny', 'small', 'small-or-medium', 'medium', 'large', 'huge', 'gargantuan'] as const;

export type Size = (typeof sizes)[number];

export function isSize(value: string): value is Size {
  return (sizes as readonly string[]).includes(value);
}

export const sectionIds = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'] as const;

export type SectionId = (typeof sectionIds)[number];

export const lineIds = [
  'speed',
  'vulnerabilities',
  'resistances',
  'immunities',
  'gear',
  'senses',
  'languages',
] as const;

export type LineId = (typeof lineIds)[number];

type StatblockTexts = {
  size: string;
  sizes: Record<Size, string>;
  lines: Record<LineId, string>;
  sections: Record<SectionId, string>;
  armorClass: string;
  initiative: string;
  hitPoints: string;
  skills: string;
  challengeRating: string;
  noChallengeRating: string;
  experience: string;
  inLair: (experience: string, more: string) => string;
  proficiencyBonus: string;
  thousands: string;
  dice: string;
  subtitle: (size: string, type: string, alignment: string) => string;
};

const joined = (parts: string[], separator: string) => parts.filter(Boolean).join(separator);

const en: StatblockTexts = {
  size: 'Size',
  sizes: {
    tiny: 'Tiny',
    small: 'Small',
    'small-or-medium': 'Small or Medium',
    medium: 'Medium',
    large: 'Large',
    huge: 'Huge',
    gargantuan: 'Gargantuan',
  },
  lines: {
    speed: 'Speed',
    vulnerabilities: 'Vulnerabilities',
    resistances: 'Resistances',
    immunities: 'Immunities',
    gear: 'Gear',
    senses: 'Senses',
    languages: 'Languages',
  },
  sections: {
    traits: 'Traits',
    actions: 'Actions',
    bonusActions: 'Bonus Actions',
    reactions: 'Reactions',
    legendaryActions: 'Legendary Actions',
  },
  armorClass: 'AC',
  initiative: 'Initiative',
  hitPoints: 'HP',
  skills: 'Skills',
  challengeRating: 'CR',
  noChallengeRating: 'None',
  experience: 'XP',
  inLair: (experience, more) => `${experience}, or ${more} in lair`,
  proficiencyBonus: 'PB',
  thousands: ',',
  dice: 'd',
  subtitle: (size, type, alignment) => joined([joined([size, type], ' '), alignment], ', '),
};

const de: StatblockTexts = {
  size: 'Größe',
  sizes: {
    tiny: 'Winzig',
    small: 'Klein',
    'small-or-medium': 'Klein oder mittelgroß',
    medium: 'Mittelgroß',
    large: 'Groß',
    huge: 'Riesig',
    gargantuan: 'Gigantisch',
  },
  lines: {
    speed: 'Bewegungsrate',
    vulnerabilities: 'Anfälligkeiten',
    resistances: 'Resistenzen',
    immunities: 'Immunitäten',
    gear: 'Ausrüstung',
    senses: 'Sinne',
    languages: 'Sprachen',
  },
  sections: {
    traits: 'Merkmale',
    actions: 'Aktionen',
    bonusActions: 'Bonusaktionen',
    reactions: 'Reaktionen',
    legendaryActions: 'Legendäre Aktionen',
  },
  armorClass: 'RK',
  initiative: 'Initiative',
  hitPoints: 'TP',
  skills: 'Fertigkeiten',
  challengeRating: 'HG',
  noChallengeRating: '−',
  experience: 'EP',
  inLair: (experience, more) => `${experience} oder ${more} im Hort`,
  proficiencyBonus: 'ÜB',
  thousands: '.',
  dice: 'W',
  subtitle: (size, type, alignment) => joined([size, type, alignment], ', '),
};

export function statblockTexts(locale: string): StatblockTexts {
  return locale.split('-')[0] === 'de' ? de : en;
}

function aliases<T extends string>(ids: readonly T[], read: (texts: StatblockTexts) => Record<T, string>) {
  return new Map(ids.flatMap((id) => [en, de].map((texts) => [read(texts)[id].toLowerCase(), id] as const)));
}

export const lineByLabel = new Map<string, LineId>([
  ...aliases(lineIds, (texts) => texts.lines),
  ['verwundbarkeiten', 'vulnerabilities'],
  ['schadensanfälligkeiten', 'vulnerabilities'],
]);

export const sectionByHeading = aliases(sectionIds, (texts) => texts.sections);

export const fieldByLabel = new Map([
  ['ac', 'ac'],
  ['rk', 'ac'],
  ['initiative', 'initiative'],
  ['hp', 'hp'],
  ['tp', 'hp'],
  ['skills', 'skills'],
  ['fertigkeiten', 'skills'],
  ['cr', 'cr'],
  ['hg', 'cr'],
]);

export const withoutSizeLimit = (type: string) =>
  type.replace(/^\w+ or smaller\s+|\s+von höchstens \S+ größe$/i, '');

// Why: in a function, because the engine pays for the expression in every call, also where no statblock is read.
export const withoutLeadingSize = (type: string) =>
  type.replace(
    /^(?:(?:tiny|small|medium|large|huge|gargantuan|winzig|klein|mittelgroß|groß|riesig|gigantisch)(?:e[rsnm]?)?(?:,\s*|\s+(?:or|oder)\s+|\s+))+/i,
    '',
  );
