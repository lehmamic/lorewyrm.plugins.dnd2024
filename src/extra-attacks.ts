import { type Entry, type LocalizedText, type Roll, sum } from '@lorewyrm/plugin-api';

import type { ActiveEntry } from './character';
import { slugOf } from './entry-rolls';
import { isWeapon } from './item-kinds';
import type { CharacterSheet } from './stats';
import { ruleEntryIds } from './tables';
import { allowsSecondWeapon } from './value-rules';
import { usedMastery } from './weapon-masteries';

export type ExtraAttack = {
  id: string;
  active: ActiveEntry;
  rolls: { id: string; roll: Roll }[];
  group: 'action' | 'bonus-action';
  label: LocalizedText;
  condition: LocalizedText;
  notes: LocalizedText;
  description: LocalizedText;
  modifierSource?: Entry;
};

type Texts = { condition: LocalizedText; notes: LocalizedText; description: { en: string; de: string } };

const texts: Record<ExtraAttack['group'], Texts> = {
  action: {
    condition: {
      en: 'Once per turn: after an attack with a different Light weapon',
      de: 'Einmal pro Zug: nach einem Angriff mit einer anderen leichten Waffe',
    },
    notes: { en: 'Once per turn', de: 'Einmal pro Zug' },
    description: {
      en: 'After you attack with a different Light weapon as part of the Attack action, make one extra attack with this weapon as part of the same action. You have only one such attack per turn, whichever weapon you use.',
      de: 'Nachdem du bei der Angriffsaktion mit einer anderen leichten Waffe angegriffen hast, führst du als Teil derselben Aktion einen zusätzlichen Angriff mit dieser Waffe aus. Du hast nur einen solchen Angriff pro Zug, egal mit welcher Waffe.',
    },
  },
  'bonus-action': {
    condition: {
      en: 'After an attack with a different Light weapon',
      de: 'Nach einem Angriff mit einer anderen leichten Waffe',
    },
    notes: { en: 'Bonus Action', de: 'Bonusaktion' },
    description: {
      en: 'After you attack with a different Light weapon as part of the Attack action, make one extra attack with this weapon later on the same turn. You have only one such attack per turn, whichever weapon you use.',
      de: 'Nachdem du bei der Angriffsaktion mit einer anderen leichten Waffe angegriffen hast, führst du später im selben Zug einen zusätzlichen Angriff mit dieser Waffe aus. Du hast nur einen solchen Angriff pro Zug, egal mit welcher Waffe.',
    },
  },
};

const withoutModifier = {
  en: 'Its damage doesn’t include your ability modifier unless that modifier is negative.',
  de: 'Zum Schaden kommt dein Attributsmodifikator nur hinzu, wenn er negativ ist.',
};

function isLight({ data }: Entry): boolean {
  return (data as { properties?: string[] } | undefined)?.properties?.includes('light') === true;
}

function heldPieces({ inventory }: CharacterSheet, id: string): number {
  return sum(
    Object.values(inventory).map((item) => ('entry' in item && item.entry === id && item.equipped ? item.quantity : 0)),
  );
}

export function extraAttacks(sheet: CharacterSheet): ExtraAttack[] {
  const held = sheet.entries.filter(({ entry, equipped }) => equipped && isWeapon(entry));
  const lightWeapons = held.filter(({ entry }) => isLight(entry));
  const followsLightWeapon = ({ entry }: ActiveEntry) =>
    lightWeapons.some((first) => first.entry.id !== entry.id || heldPieces(sheet, entry.id) > 1);
  const modifierSource = sheet.entries.find(({ entry }) => entry.id === ruleEntryIds.twoWeaponFighting)?.entry;

  return held.flatMap((active): ExtraAttack[] => {
    const { entry } = active;
    const isSecondWeapon = isLight(entry) || allowsSecondWeapon(sheet.valueRules, entry);
    if (!isSecondWeapon || !followsLightWeapon(active) || !entry.rolls?.some(({ type }) => type === 'attack')) {
      return [];
    }
    const id = `${slugOf(entry.id)}-extra-attack`;
    const group = usedMastery(active, sheet.entries) === 'nick' ? 'action' : 'bonus-action';
    const { condition, notes, description } = texts[group];
    return [
      {
        id,
        active,
        rolls: entry.rolls.flatMap((roll) => (roll.type === 'attack' ? [{ id: `${id}-${roll.id}`, roll }] : [])),
        group,
        label: { en: `${entry.name.en} (Extra Attack)`, de: `${entry.name.de ?? entry.name.en} (Zusatzangriff)` },
        condition,
        notes,
        description: modifierSource
          ? description
          : { en: `${description.en} ${withoutModifier.en}`, de: `${description.de} ${withoutModifier.de}` },
        ...(modifierSource ? { modifierSource } : {}),
      },
    ];
  });
}
