import type { LocalizedText } from '@lorewyrm/plugin-api';

const castingTimes: Record<string, string> = { Action: 'Aktion', 'Bonus Action': 'Bonusaktion', Reaction: 'Reaktion' };

export const lockReasons = {
  notProficient: { en: 'You are not proficient in this skill.', de: 'Du bist in dieser Fertigkeit nicht geübt.' },
  weaponNotProficient: { en: 'You are not proficient with this weapon.', de: 'Du bist im Umgang mit dieser Waffe nicht geübt.' },
  cantripUnknown: { en: 'You don’t know this cantrip.', de: 'Du beherrschst diesen Zaubertrick nicht.' },
  missing: { en: 'You don’t have this.', de: 'Das hast du nicht.' },
  prepared: { en: 'You already have this spell prepared.', de: 'Du hast diesen Zauber schon vorbereitet.' },
  cantripKnown: { en: 'You already know this cantrip.', de: 'Du beherrschst diesen Zaubertrick schon.' },
  expertise: { en: 'You already have Expertise in this skill.', de: 'Du hast in dieser Fertigkeit schon Expertise.' },
  taken: { en: 'You already have this.', de: 'Das hast du schon.' },
  allUsed: { en: 'You already have this for every option that fits.', de: 'Das hast du schon für jede Option, die passt.' },
  spellFirst: {
    en: 'Choose it in the step “Spells” first, then come back to this choice.',
    de: 'Wähle zuerst im Schritt „Zauber“ und komm dann zu dieser Wahl zurück.',
  },
  noDamage: { en: 'This cantrip deals no damage.', de: 'Dieser Zaubertrick bewirkt keinen Schaden.' },
  noAttack: { en: 'This cantrip needs no attack roll.', de: 'Dieser Zaubertrick braucht keinen Angriffswurf.' },
  noRoll: { en: 'This cantrip has no such roll.', de: 'Dieser Zaubertrick hat keinen solchen Wurf.' },
  rangeTooShort: { en: 'The range of this spell is too short.', de: 'Die Reichweite dieses Zaubers ist zu kurz.' },
  spellLevel: {
    en: 'You have no spell slots for a spell of this level.',
    de: 'Für einen Zauber dieses Grades hast du keine Zauberplätze.',
  },
  noFlySpeed: {
    en: 'At your level, you can’t pick a creature with a Fly Speed.',
    de: 'Auf deiner Stufe kannst du keine Kreatur mit einer Flugbewegungsrate wählen.',
  },
} satisfies Record<string, LocalizedText>;

export function joinedTexts(first: LocalizedText, second: LocalizedText): LocalizedText {
  return { en: `${first.en} ${second.en}`, de: `${first.de} ${second.de}` };
}

export function castingTimeReason(castingTime: string): LocalizedText {
  return {
    en: `Only spells with the casting time ${castingTime} can be picked.`,
    de: `Nur Zauber mit dem Zeitaufwand ${castingTimes[castingTime] ?? castingTime} sind wählbar.`,
  };
}

export function challengeRatingReason(rating: string): LocalizedText {
  return {
    en: `At your level, the Challenge Rating can be at most ${rating}.`,
    de: `Auf deiner Stufe darf der Herausforderungsgrad höchstens ${rating} sein.`,
  };
}
