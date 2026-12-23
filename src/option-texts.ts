import type { LocalizedText } from '@lorewyrm/plugin-api';

type Named = Record<string, LocalizedText>;

export const schools: Named = {
  abjuration: { en: 'Abjuration', de: 'Bannmagie' },
  conjuration: { en: 'Conjuration', de: 'Beschwörungsmagie' },
  divination: { en: 'Divination', de: 'Erkenntnismagie' },
  enchantment: { en: 'Enchantment', de: 'Verzauberungsmagie' },
  evocation: { en: 'Evocation', de: 'Hervorrufungsmagie' },
  illusion: { en: 'Illusion', de: 'Illusionsmagie' },
  necromancy: { en: 'Necromancy', de: 'Nekromantie' },
  transmutation: { en: 'Transmutation', de: 'Verwandlungsmagie' },
};

export const weaponProperties: Named = {
  ammunition: { en: 'Ammunition', de: 'Geschosse' },
  finesse: { en: 'Finesse', de: 'Finesse' },
  heavy: { en: 'Heavy', de: 'Schwer' },
  light: { en: 'Light', de: 'Leicht' },
  loading: { en: 'Loading', de: 'Laden' },
  reach: { en: 'Reach', de: 'Weitreichend' },
  thrown: { en: 'Thrown', de: 'Wurfwaffe' },
  'two-handed': { en: 'Two-Handed', de: 'Zweihändig' },
  versatile: { en: 'Versatile', de: 'Vielseitig' },
};

export const weaponMasteries: Named = {
  cleave: { en: 'Cleave', de: 'Spalten' },
  graze: { en: 'Graze', de: 'Streifen' },
  nick: { en: 'Nick', de: 'Einkerben' },
  push: { en: 'Push', de: 'Stoßen' },
  sap: { en: 'Sap', de: 'Auslaugen' },
  slow: { en: 'Slow', de: 'Verlangsamen' },
  topple: { en: 'Topple', de: 'Umstoßen' },
  vex: { en: 'Vex', de: 'Plagen' },
};

export const featCategories: Named = {
  origin: { en: 'Origin Feat', de: 'Herkunftstalent' },
  general: { en: 'General Feat', de: 'Allgemeines Talent' },
  'fighting-style': { en: 'Fighting Style', de: 'Kampfstil' },
  'epic-boon': { en: 'Epic Boon', de: 'Epische Gabe' },
};

const en = {
  hitDie: 'Hit Die',
  die: 'D',
  spells: 'Spells',
  or: 'or',
  and: 'and',
  savingThrows: 'Saving Throws',
  skills: 'Skills',
  weapons: 'Weapons',
  armor: 'Armor',
  none: 'None',
  tools: 'Tools',
  spellcasting: 'Spellcasting',
  abilityScores: 'Ability Scores',
  originFeat: 'Origin Feat',
  speed: 'Speed',
  feet: (amount: number | string) => `${amount} ft.`,
  size: 'Size',
  darkvision: 'Darkvision',
  cantrips: 'Cantrips',
  spellLevel: (level: number) => `Level ${level}`,
  concentration: 'Concentration',
  ritual: 'Ritual',
  pick: (count: number, names: string) => `Choose ${count}: ${names}`,
  pickAny: (count: number) => `Choose any ${count}`,
};

const de: typeof en = {
  hitDie: 'Trefferwürfel',
  die: 'W',
  spells: 'Zauber',
  or: 'oder',
  and: 'und',
  savingThrows: 'Rettungswürfe',
  skills: 'Fertigkeiten',
  weapons: 'Waffen',
  armor: 'Rüstung',
  none: 'Keine',
  tools: 'Werkzeuge',
  spellcasting: 'Zauberwirken',
  abilityScores: 'Attributswerte',
  originFeat: 'Herkunftstalent',
  speed: 'Bewegungsrate',
  feet: (amount) => `${amount} Fuß`,
  size: 'Größe',
  darkvision: 'Dunkelsicht',
  cantrips: 'Zaubertricks',
  spellLevel: (level) => `${level}. Grad`,
  concentration: 'Konzentration',
  ritual: 'Ritual',
  pick: (count, names) => `Wähle ${count}: ${names}`,
  pickAny: (count) => `Wähle ${count} beliebige`,
};

export function optionTexts(locale: string): typeof en {
  return locale.split('-')[0] === 'de' ? de : en;
}
