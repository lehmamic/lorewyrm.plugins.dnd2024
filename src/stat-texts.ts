import type { HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import { alignmentText } from './alignments';
import { armorTexts, withinLimit } from './armor-texts';
import { backgroundTexts } from './background-texts';
import { sizeOf } from './carrying-capacity';
import { formatModifier } from './expressions';
import { isItem } from './inventory';
import { itemTexts } from './item-effects';
import { openLanguageCount } from './languages';
import { saveAdvantageText } from './save-advantages';
import { statblockTexts } from './statblock-texts';
import type { CharacterSheet } from './stats';
import { textsFor } from './tables';
import { unhinderedBy } from './value-rules';
import { masteryList } from './weapon-masteries';
import { inactiveFeatures, inactiveText, speedPenalty, untrainedArmor } from './worn-armor';

const hitDieLetters = { en: 'd', de: 'W' };

const openLanguages = {
  en: (count: number) =>
    `${count} language ${count === 1 ? 'choice is' : 'choices are'} open. Use “Change choices” to choose.`,
  de: (count: number) =>
    `${count} Sprachwahl${count === 1 ? ' ist' : 'en sind'} offen. Triff sie unter «Auswahl ändern».`,
};

function inEveryLanguage(text: (locale: string) => string): LocalizedText {
  return { en: text('en'), de: text('de') };
}

function saveAdvantageHint({ valueRules }: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const on = valueRules.flatMap(({ rule }) => (rule.kind === 'save-advantage' ? rule.on : []));
  return on.length > 0
    ? { saveAdvantages: inEveryLanguage((locale) => withinLimit(saveAdvantageText(on, locale, host))) }
    : {};
}

function armorHints(sheet: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const { worn, values, valueRules } = sheet;
  const armor = untrainedArmor(worn);
  const shield = worn.shield && !worn.shield.isTrained ? worn.shield : undefined;
  const isSlowed = speedPenalty(worn, values.str!) > 0 && !unhinderedBy(valueRules);
  const tooHeavy = isSlowed ? worn.armor : undefined;
  const inactive = inactiveFeatures(sheet).filter(({ source }) => !isItem(source.entry));
  const training = (locale: string) =>
    [
      armor && armorTexts(locale).armorTraining(host.localize(armor.entry.name, locale)),
      shield && armorTexts(locale).shieldTraining(host.localize(shield.entry.name, locale)),
    ]
      .filter((sentence) => sentence !== undefined)
      .join('\n');
  return {
    ...(armor || shield ? { armorTraining: inEveryLanguage(training) } : {}),
    ...(tooHeavy
      ? {
          armorStrength: inEveryLanguage((locale) =>
            armorTexts(locale).armorStrength(host.localize(tooHeavy.entry.name, locale), tooHeavy.data.strength!),
          ),
        }
      : {}),
    ...(inactive.length > 0
      ? {
          inactiveFeatures: inEveryLanguage((locale) =>
            inactive.map((found) => inactiveText(found, host, locale)).join('\n'),
          ),
        }
      : {}),
  };
}

export function derivedTexts(sheet: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const { level, spellcastingAbility, values } = sheet;
  const size = sizeOf(sheet);
  const speed = values['speed.walk'];
  const sides = values['hitDie.sides'];
  const masteries = masteryList(sheet, host);
  const open = openLanguageCount(sheet.active);
  const alignment = alignmentText(sheet.active.character);
  return {
    ...armorHints(sheet, host),
    ...saveAdvantageHint(sheet, host),
    ...itemTexts(sheet, host),
    ...backgroundTexts(sheet, host),
    ...(alignment ? { alignment } : {}),
    ...(masteries ? { weaponMasteries: masteries } : {}),
    ...(open > 0 ? { openLanguages: { en: openLanguages.en(open), de: openLanguages.de(open) } } : {}),
    ...(size ? { size: inEveryLanguage((locale) => statblockTexts(locale).sizes[size]) } : {}),
    ...(speed === undefined ? {} : { speed: { en: `${speed} ft.`, de: `${speed} Fuß` } }),
    ...(sides === undefined
      ? {}
      : { hitDice: { en: `${level}${hitDieLetters.en}${sides}`, de: `${level}${hitDieLetters.de}${sides}` } }),
    ...(spellcastingAbility
      ? {
          spellcastingAbility: inEveryLanguage((locale) => textsFor(locale).abilities[spellcastingAbility].name),
          spellcastingModifier: inEveryLanguage((locale) => {
            const bonus = formatModifier(values.spellcastingModifier!) || '+0';
            return `${bonus} (${textsFor(locale).abilities[spellcastingAbility].abbreviation})`;
          }),
        }
      : {}),
  };
}
