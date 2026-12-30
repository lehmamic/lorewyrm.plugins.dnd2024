import type { LocalizedText } from '@lorewyrm/plugin-api';

import { joinedTexts } from './rule-texts';

export type SwapScope = 'own' | 'list' | 'spells' | 'entry';

const scopes = {
  own: { en: '', de: '' },
  list: { en: ', counted across all choices of this list', de: ', über alle Wahlen dieser Liste gezählt' },
  spells: {
    en: ', counted across all choices of this class or subclass for the same kind of spell',
    de: ', über alle Wahlen dieser Klasse oder Unterklasse für dieselbe Art von Zaubern gezählt',
  },
  entry: {
    en: ', counted across all choices of this feature or feat',
    de: ', über alle Wahlen dieses Merkmals oder Talents gezählt',
  },
} satisfies Record<SwapScope, LocalizedText>;

export function swapDescription(count: number, scope: SwapScope): LocalizedText {
  const { en, de } = scopes[scope];
  return {
    en: `At this level, you can replace ${count === 1 ? 'one pick' : `up to ${count} picks`} with a new one${en}.`,
    de: `Auf dieser Stufe kannst du ${count === 1 ? 'eine Auswahl' : `bis zu ${count} Auswahlen`} durch eine neue ersetzen${de}.`,
  };
}

export function swapLimitReason(count: number): LocalizedText {
  return {
    en: `At this level, you can replace only ${count === 1 ? 'one of these picks' : `${count} of these picks`}.`,
    de: `Auf dieser Stufe kannst du nur ${count === 1 ? 'eine dieser Auswahlen' : `${count} dieser Auswahlen`} ersetzen.`,
  };
}

export function againDescription(count: number, drops: number): LocalizedText {
  const less = {
    en: `You no longer have this as often as before, so take ${drops === 1 ? 'one pick' : `${drops} picks`} away.`,
    de: `Du hast das nicht mehr so oft wie zuvor. Nimm deshalb ${drops === 1 ? 'eine Auswahl' : `${drops} Auswahlen`} weg.`,
  };
  const more = {
    en: `You take this once more, so add ${count === 1 ? 'one pick' : `${count} picks`}.`,
    de: `Du nimmst das ein weiteres Mal. Füge deshalb ${count === 1 ? 'eine Auswahl' : `${count} Auswahlen`} hinzu.`,
  };
  if (count === 0 && drops === 0) {
    return {
      en: 'You no longer have this as often as before. Keep an earlier pick here.',
      de: 'Du hast das nicht mehr so oft wie zuvor. Behalte hier eine frühere Auswahl.',
    };
  }
  if (drops === 0) {
    return more;
  }
  return count === 0 ? less : joinedTexts(less, more);
}

export function againLimitReason(count: number): LocalizedText {
  return count === 0
    ? { en: 'At this level, you can only keep earlier picks here.', de: 'Auf dieser Stufe kannst du hier nur frühere Auswahlen behalten.' }
    : {
        en: `At this level, you can add only ${count === 1 ? 'one pick' : `${count} picks`}, the earlier ones stay.`,
        de: `Auf dieser Stufe kannst du nur ${count === 1 ? 'eine Auswahl' : `${count} Auswahlen`} hinzufügen, die früheren bleiben.`,
      };
}

export const chooseAgain: LocalizedText = {
  en: 'You replaced a pick that this choice needs, so choose again.',
  de: 'Du hast eine Auswahl ersetzt, die diese Wahl braucht. Wähle neu.',
};

export function earlierLabel(label: LocalizedText, level?: number, isSpellLevel = false): LocalizedText {
  const where = (en: string, de: string) => ({
    en: `${label.en} (${en})`,
    ...(label.de ? { de: `${label.de} (${de})` } : {}),
  });
  if (level === undefined) {
    return where('earlier pick', 'frühere Wahl');
  }
  return isSpellLevel
    ? where(`earlier pick, spell level ${level}`, `frühere Wahl, ${level}. Zaubergrad`)
    : where(`earlier pick, level ${level}`, `frühere Wahl, Stufe ${level}`);
}
