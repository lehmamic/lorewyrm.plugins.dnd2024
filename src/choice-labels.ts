import type { Choice, LocalizedText } from '@lorewyrm/plugin-api';

const labels: Record<string, LocalizedText> = {
  ability: { en: 'Ability', de: 'Attribut' },
  cantrip: { en: 'Cantrip', de: 'Zaubertrick' },
  cantrips: { en: 'Cantrips', de: 'Zaubertricks' },
  'divine-order': { en: 'Divine Order', de: 'Göttlicher Orden' },
  'draconic-ancestry': { en: 'Draconic Ancestry', de: 'Drakonische Abstammung' },
  'equipment-tool': { en: 'Tool in the package', de: 'Werkzeug im Paket' },
  expertise: { en: 'Expertise', de: 'Expertise' },
  feat: { en: 'Feat', de: 'Talent' },
  'fighting-style': { en: 'Fighting Style', de: 'Kampfstil' },
  'giant-ancestry': { en: 'Giant Ancestry', de: 'Riesische Abstammung' },
  instruments: { en: 'Musical Instruments', de: 'Musikinstrumente' },
  'keen-senses': { en: 'Keen Senses', de: 'Scharfe Sinne' },
  language: { en: 'Language', de: 'Sprache' },
  languages: { en: 'Languages', de: 'Sprachen' },
  legacy: { en: 'Fiendish Legacy', de: 'Unholdes Vermächtnis' },
  'level-1-spell': { en: 'Level 1 Spell', de: 'Zauber des 1. Grades' },
  lineage: { en: 'Lineage', de: 'Abstammung' },
  'magician-cantrip': { en: 'Magician Cantrip', de: 'Zaubertrick des Magiers' },
  'primal-order': { en: 'Primal Order', de: 'Urtümlicher Orden' },
  size: { en: 'Size', de: 'Größe' },
  skill: { en: 'Skill', de: 'Fertigkeit' },
  skillful: { en: 'Skillful', de: 'Geschickt' },
  skills: { en: 'Skills', de: 'Fertigkeiten' },
  'skills-or-tools': { en: 'Skills or Tools', de: 'Fertigkeiten oder Werkzeuge' },
  subclass: { en: 'Subclass', de: 'Unterklasse' },
  'thaumaturge-cantrip': { en: 'Thaumaturge Cantrip', de: 'Zaubertrick des Thaumaturgen' },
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
