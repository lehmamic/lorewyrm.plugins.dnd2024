export const systemId = 'dnd-2024';

export const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export type Ability = (typeof abilityKeys)[number];

export const skills: Record<string, Ability> = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
};

export function skillId(slug: string) {
  return `${systemId}:skill:${slug}`;
}

export function camelCase(slug: string) {
  return slug.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

export const ruleEntryIds = {
  spellcastingFocus: `${systemId}:rule:spellcasting-focus`,
  alert: `${systemId}:feat:alert`,
  twoWeaponFighting: `${systemId}:feat:two-weapon-fighting`,
  unarmedStrike: `${systemId}:rule:unarmed-strike`,
  common: `${systemId}:language:common`,
} as const;

export const experienceByLevel: readonly number[] = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000,
  265000, 305000, 355000,
];

export const multiclassSpellSlots: readonly (readonly number[])[] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

export const xpBudgetByLevel: readonly (readonly [low: number, moderate: number, high: number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

export const xpByChallengeRating: Record<string, number> = {
  none: 0,
  '0-without-xp': 0,
  '0': 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
};

type Language = 'en' | 'de';

type Texts = {
  abilities: Record<Ability, { name: string; abbreviation: string }>;
  difficultyClass: string;
  save: (abbreviation: string) => string;
  saveLabel: (ability: string) => string;
  initiative: string;
  spellAttack: string;
  attacks: (count: number) => string;
  damageTypes: Record<string, string>;
  healing: string;
};

const texts: Record<Language, Texts> = {
  en: {
    abilities: {
      str: { name: 'Strength', abbreviation: 'STR' },
      dex: { name: 'Dexterity', abbreviation: 'DEX' },
      con: { name: 'Constitution', abbreviation: 'CON' },
      int: { name: 'Intelligence', abbreviation: 'INT' },
      wis: { name: 'Wisdom', abbreviation: 'WIS' },
      cha: { name: 'Charisma', abbreviation: 'CHA' },
    },
    difficultyClass: 'DC',
    save: (abbreviation) => `${abbreviation} save`,
    saveLabel: (ability) => `${ability} Save`,
    initiative: 'Initiative',
    spellAttack: 'Spell Attack',
    attacks: (count) => `${count} attacks`,
    damageTypes: {},
    healing: 'healing',
  },
  de: {
    abilities: {
      str: { name: 'Stärke', abbreviation: 'STÄ' },
      dex: { name: 'Geschicklichkeit', abbreviation: 'GES' },
      con: { name: 'Konstitution', abbreviation: 'KON' },
      int: { name: 'Intelligenz', abbreviation: 'INT' },
      wis: { name: 'Weisheit', abbreviation: 'WEI' },
      cha: { name: 'Charisma', abbreviation: 'CHA' },
    },
    difficultyClass: 'SG',
    save: (abbreviation) => `Rettungswurf ${abbreviation}`,
    saveLabel: (ability) => `Rettungswurf ${ability}`,
    initiative: 'Initiative',
    spellAttack: 'Zauberangriff',
    attacks: (count) => `${count} Angriffe`,
    healing: 'Heilung',
    damageTypes: {
      acid: 'Säure',
      bludgeoning: 'Wucht',
      cold: 'Kälte',
      fire: 'Feuer',
      force: 'Energie',
      lightning: 'Blitz',
      necrotic: 'Nekrotisch',
      piercing: 'Stich',
      poison: 'Gift',
      psychic: 'Psychisch',
      radiant: 'Gleißend',
      slashing: 'Hieb',
      thunder: 'Schall',
    },
  },
};

export function textsFor(locale: string): Texts {
  return locale.split('-')[0] === 'de' ? texts.de : texts.en;
}

export function damageTypeText({ damageTypes, healing }: Texts, type: string): string {
  return type === 'healing' ? healing : (damageTypes[type] ?? type);
}

export function isAbility(key: string): key is Ability {
  return (abilityKeys as readonly string[]).includes(key);
}
