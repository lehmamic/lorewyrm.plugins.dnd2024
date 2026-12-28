type ArmorValues = {
  category?: string;
  baseArmorClass?: number;
  armorClassBonus?: number;
};

const en = {
  die: 'd',
  dexterity: { light: ' + Dex modifier', medium: ' + Dex modifier (max 2)' } as Record<string, string>,
  armorClass: 'AC',
  strength: (score: number) => `Str ${score}`,
  stealthDisadvantage: 'Disadvantage on Stealth',
};

const de: typeof en = {
  die: 'W',
  dexterity: { light: ' + GES-Modifikator', medium: ' + GES-Modifikator (max. 2)' },
  armorClass: 'RK',
  strength: (score) => `Stä. ${score}`,
  stealthDisadvantage: 'Nachteil bei Heimlichkeit',
};

export function itemTexts(locale: string): typeof en {
  return locale.split('-')[0] === 'de' ? de : en;
}

export function diceText(dice: string, locale: string): string {
  return dice === '1d1' ? '1' : dice.replace('d', itemTexts(locale).die);
}

export function armorClassText(
  { category = '', baseArmorClass, armorClassBonus }: ArmorValues,
  locale: string,
): string | undefined {
  if (armorClassBonus !== undefined) {
    return `+${armorClassBonus}`;
  }
  return baseArmorClass === undefined
    ? undefined
    : `${baseArmorClass}${itemTexts(locale).dexterity[category] ?? ''}`;
}
