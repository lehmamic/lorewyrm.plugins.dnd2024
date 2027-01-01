import type { Choice, HostApiV1, LocalizedText, StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesOfTypes } from './character';
import { baseWeaponId } from './item-kinds';
import { weaponMasteries } from './option-texts';
import type { CharacterSheet } from './stats';

export const masteryTexts: Record<string, LocalizedText> = {
  cleave: {
    en: 'On a hit with a melee attack, you can attack a second creature within 5 ft. of the first and within your reach once per turn. A hit does the weapon’s damage without your ability modifier, unless that is negative.',
    de: 'Triffst du im Nahkampf, kannst du einmal pro Zug eine zweite Kreatur im Abstand von bis zu 5 Fuß von der ersten und in deiner Reichweite angreifen. Ein Treffer verursacht den Waffenschaden ohne deinen Attributsmodifikator, sofern dieser nicht negativ ist.',
  },
  graze: {
    en: 'If your attack roll with the weapon misses a creature, you can deal it damage of the weapon’s type equal to the ability modifier of the attack. Only a higher modifier raises this damage.',
    de: 'Verfehlt dein Angriffswurf mit der Waffe eine Kreatur, kannst du ihr Schaden der Waffenart in Höhe des Attributsmodifikators des Angriffs zufügen. Nur ein höherer Modifikator erhöht diesen Schaden.',
  },
  nick: {
    en: 'You can make the extra attack of the Light property as part of the Attack action instead of as a Bonus Action. You can make it only once per turn.',
    de: 'Den zusätzlichen Angriff der Eigenschaft Leicht kannst du als Teil der Angriffsaktion statt als Bonusaktion ausführen. Er ist nur einmal pro Zug möglich.',
  },
  push: {
    en: 'When you hit a creature that is Large or smaller with the weapon, you can push it up to 10 ft. straight away from you.',
    de: 'Triffst du eine höchstens große Kreatur mit der Waffe, kannst du sie bis zu 10 Fuß in gerader Linie von dir wegstoßen.',
  },
  sap: {
    en: 'A creature you hit with the weapon has Disadvantage on its next attack roll before the start of your next turn.',
    de: 'Eine Kreatur, die du mit der Waffe triffst, ist bei ihrem nächsten Angriffswurf vor Beginn deines nächsten Zugs im Nachteil.',
  },
  slow: {
    en: 'When you hit a creature with the weapon and damage it, you can reduce its Speed by 10 ft. until the start of your next turn. Several such hits reduce it by no more than 10 ft.',
    de: 'Triffst du eine Kreatur mit der Waffe und fügst ihr Schaden zu, kannst du ihre Bewegungsrate bis zum Beginn deines nächsten Zugs um 10 Fuß verringern. Mehrere solche Treffer verringern sie um höchstens 10 Fuß.',
  },
  topple: {
    en: 'When you hit a creature with the weapon, you can force a Constitution saving throw (DC 8 plus the ability modifier of the attack and your Proficiency Bonus). On a failed save, it has the Prone condition.',
    de: 'Triffst du eine Kreatur mit der Waffe, kannst du sie zu einem Konstitutionsrettungswurf zwingen (SG 8 plus Attributsmodifikator des Angriffs plus dein Übungsbonus). Misslingt er, hat sie den Zustand Liegend.',
  },
  vex: {
    en: 'When you hit a creature with the weapon and damage it, you have Advantage on your next attack roll against it before the end of your next turn.',
    de: 'Triffst du eine Kreatur mit der Waffe und fügst ihr Schaden zu, bist du beim nächsten Angriffswurf gegen sie vor Ende deines nächsten Zugs im Vorteil.',
  },
};

export function chosenMastery({ entry, sources }: ActiveEntry): string | undefined {
  const isChosen = entry.type === 'weapon' && sources.some(({ role }) => role === 'mastery');
  return isChosen ? (entry.data as { mastery?: string } | undefined)?.mastery : undefined;
}

export function usedMastery(active: ActiveEntry, entries: readonly ActiveEntry[]): string | undefined {
  const base = baseWeaponId(active.entry);
  const chosen = base === undefined ? active : entries.find(({ entry }) => entry.id === base);
  return chosen && chosenMastery(chosen);
}

export function masteryList({ entries }: CharacterSheet, host: HostApiV1): LocalizedText | undefined {
  const chosen = entries.flatMap((active) => {
    const mastery = chosenMastery(active);
    return mastery ? [{ name: active.entry.name, mastery }] : [];
  });
  if (chosen.length === 0) {
    return undefined;
  }
  const inLocale = (locale: string) =>
    chosen
      .map(({ name, mastery }) => {
        const label = weaponMasteries[mastery] ? host.localize(weaponMasteries[mastery], locale) : mastery;
        const text = masteryTexts[mastery];
        const heading = `${host.localize(name, locale)} (${label})`;
        return text ? `${heading}: ${host.localize(text, locale)}` : heading;
      })
      .join('\n');
  return { en: inLocale('en'), de: inLocale('de') };
}

export function withMasteryTexts(
  options: StepOptions,
  { entries }: ActiveCharacter,
  offers: readonly { key: string; choice: Choice }[],
  host: HostApiV1,
): StepOptions {
  const masteryOffers = offers.filter(({ choice }) => choice.type === 'pick' && choice.grantAs === 'mastery');
  if (masteryOffers.length === 0) {
    return options;
  }
  const described = entriesOfTypes(entries, ['weapon']).flatMap((active) => {
    const mastery = chosenMastery(active);
    const text = mastery ? masteryTexts[mastery] : undefined;
    if (!mastery || !text) {
      return [];
    }
    const label = weaponMasteries[mastery] ? host.localize(weaponMasteries[mastery]) : mastery;
    return [[active.entry.id, `${label}: ${host.localize(text)}`] as const];
  });
  if (described.length === 0) {
    return options;
  }
  const states = { ...options.states };
  for (const { key } of masteryOffers) {
    const known = states[key]?.options;
    states[key] = {
      ...states[key],
      options: {
        ...known,
        ...Object.fromEntries(described.map(([id, description]) => [id, { ...known?.[id], description }])),
      },
    };
  }
  return { ...options, states };
}
