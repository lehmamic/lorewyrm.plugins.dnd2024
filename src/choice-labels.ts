import type { Choice, LocalizedText } from '@lorewyrm/plugin-api';

const labels: Record<string, LocalizedText> = {
  ability: { en: 'Ability', de: 'Attribut' },
  arcanum: { en: 'Mystic Arcanum', de: 'Mystisches Arkanum' },
  'blessed-strikes': { en: 'Blessed Strikes', de: 'Gesegnete Schläge' },
  'blessed-warrior-cantrips': { en: 'Cantrips', de: 'Zaubertricks' },
  cantrip: { en: 'Cantrip', de: 'Zaubertrick' },
  cantrips: { en: 'Cantrips', de: 'Zaubertricks' },
  'defensive-tactics': { en: 'Defensive Tactics', de: 'Defensive Taktiken' },
  'divine-order': { en: 'Divine Order', de: 'Göttliche Ordnung' },
  'draconic-ancestry': { en: 'Draconic Ancestry', de: 'Drakonische Abstammung' },
  'druidic-warrior-cantrips': { en: 'Cantrips', de: 'Zaubertricks' },
  'elemental-affinity': { en: 'Elemental Affinity', de: 'Elementare Affinität' },
  'elemental-fury': { en: 'Elemental Fury', de: 'Elementare Wut' },
  'equipment-tool': { en: 'Tool in the package', de: 'Werkzeug im Paket' },
  expertise: { en: 'Expertise', de: 'Expertise' },
  feat: { en: 'Feat', de: 'Talent' },
  'fiendish-resilience': { en: 'Fiendish Resilience', de: 'Widerstandskraft des Unholds' },
  'fighting-style': { en: 'Fighting Style', de: 'Kampfstil' },
  'fighting-style-feat': { en: 'Fighting Style Feat', de: 'Kampfstil-Talent' },
  'giant-ancestry': { en: 'Giant Ancestry', de: 'Riesische Abstammung' },
  'hunters-prey': { en: 'Hunter’s Prey', de: 'Beute des Jägers' },
  instruments: { en: 'Musical Instruments', de: 'Musikinstrumente' },
  'keen-senses': { en: 'Keen Senses', de: 'Scharfe Sinne' },
  'known-forms': { en: 'Known Forms', de: 'Bekannte Gestalten' },
  land: { en: 'Land', de: 'Land' },
  language: { en: 'Language', de: 'Sprache' },
  languages: { en: 'Languages', de: 'Sprachen' },
  legacy: { en: 'Fiendish Legacy', de: 'Unholdisches Erbe' },
  'level-1-spell': { en: 'Level 1 Spell', de: 'Zauber des 1. Grades' },
  'level-2-spell': { en: 'Level 2 Spell', de: 'Zauber des 2. Grades' },
  lineage: { en: 'Lineage', de: 'Abstammung' },
  'magician-cantrip': { en: 'Magician Cantrip', de: 'Zaubertrick des Magiers' },
  metamagic: { en: 'Metamagic', de: 'Metamagie' },
  'primal-order': { en: 'Primal Order', de: 'Urtümliche Ordnung' },
  'savant-spells': { en: 'Savant Spells', de: 'Zauber des Gelehrten' },
  scholar: { en: 'Scholar', de: 'Gelehrter' },
  'signature-spells': { en: 'Signature Spells', de: 'Lieblingszauber' },
  size: { en: 'Size', de: 'Größe' },
  skill: { en: 'Skill', de: 'Fertigkeit' },
  skillful: { en: 'Skillful', de: 'Geschickt' },
  skills: { en: 'Skills', de: 'Fertigkeiten' },
  'skills-or-tools': { en: 'Skills or Tools', de: 'Fertigkeiten oder Werkzeuge' },
  spells: { en: 'Spells', de: 'Zauber' },
  subclass: { en: 'Subclass', de: 'Unterklasse' },
  'thaumaturge-cantrip': { en: 'Thaumaturge Cantrip', de: 'Zaubertrick des Thaumaturgen' },
  'tome-cantrips': { en: 'Cantrips', de: 'Zaubertricks' },
  'tome-rituals': { en: 'Rituals', de: 'Rituale' },
  tool: { en: 'Tool', de: 'Werkzeug' },
  tools: { en: 'Tools', de: 'Werkzeuge' },
  versatile: { en: 'Versatile', de: 'Vielseitig' },
  'weapon-mastery': { en: 'Weapon Mastery', de: 'Waffenbeherrschung' },
};

function titleOf(id: string): string {
  return id
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function choiceLabel(choice: Choice): LocalizedText {
  const base = choice.id.replace(/-\d+$/, '');
  return choice.label ?? labels[base] ?? { en: titleOf(base) };
}
