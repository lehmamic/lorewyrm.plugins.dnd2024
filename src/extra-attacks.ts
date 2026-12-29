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
  description: LocalizedText;
  modifierSource?: Entry;
};

const names: LocalizedText = { en: 'Extra Attack', de: 'Zusatzangriff' };

const conditions: Record<ExtraAttack['group'], LocalizedText> = {
  action: {
    en: 'Once per turn: after an attack with a different Light weapon',
    de: 'Einmal pro Zug: nach einem Angriff mit einer anderen leichten Waffe',
  },
  'bonus-action': {
    en: 'After an attack with a different Light weapon',
    de: 'Nach einem Angriff mit einer anderen leichten Waffe',
  },
};

const attackTexts: Record<ExtraAttack['group'], LocalizedText> = {
  action: {
    en: 'After you attack with a different Light weapon as part of the Attack action, make one extra attack with this weapon as part of the same action. You can do so only once per turn.',
    de: 'Nachdem du bei der Angriffsaktion mit einer anderen leichten Waffe angegriffen hast, führst du als Teil derselben Aktion einen zusätzlichen Angriff mit dieser Waffe aus. Dies ist nur einmal pro Zug möglich.',
  },
  'bonus-action': {
    en: 'After you attack with a different Light weapon as part of the Attack action, make one extra attack with this weapon later on the same turn.',
    de: 'Nachdem du bei der Angriffsaktion mit einer anderen leichten Waffe angegriffen hast, führst du später im selben Zug einen zusätzlichen Angriff mit dieser Waffe aus.',
  },
};

const withoutModifierText: LocalizedText = {
  en: 'Its damage doesn’t include your ability modifier unless that modifier is negative.',
  de: 'Zum Schaden kommt dein Attributsmodifikator nur hinzu, wenn er negativ ist.',
};

function inBoth(text: (locale: 'en' | 'de') => string): LocalizedText {
  return { en: text('en'), de: text('de') };
}

function nameIn(name: LocalizedText, locale: 'en' | 'de'): string {
  return name[locale] ?? name.en;
}

export function isLight({ data }: Entry): boolean {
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
    return [
      {
        id,
        active,
        rolls: entry.rolls.flatMap((roll) => (roll.type === 'attack' ? [{ id: `${id}-${roll.id}`, roll }] : [])),
        group,
        label: inBoth((locale) => `${nameIn(entry.name, locale)} (${nameIn(names, locale)})`),
        condition: conditions[group],
        description: modifierSource
          ? attackTexts[group]
          : inBoth((locale) => `${nameIn(attackTexts[group], locale)} ${nameIn(withoutModifierText, locale)}`),
        ...(modifierSource ? { modifierSource } : {}),
      },
    ];
  });
}
