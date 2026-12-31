import { type Entry, type HostApiV1, type LocalizedText, sum } from '@lorewyrm/plugin-api';

import { alignmentText } from './alignments';
import { armorTexts, withinLimit } from './armor-texts';
import { backgroundTexts } from './background-texts';
import { sizeOf } from './carrying-capacity';
import { overridesOf } from './character';
import { classLevel, distinctClasses } from './class-levels';
import { formatModifier } from './expressions';
import { hitDiceKinds } from './hit-points';
import { isItem } from './inventory';
import { itemTexts } from './item-effects';
import { openLanguageCount } from './languages';
import { saveAdvantageText } from './save-advantages';
import { isSpellSlot } from './spell-slots';
import { spellcastingFocusText } from './spellcasting-focus';
import { statblockTexts } from './statblock-texts';
import type { CharacterSheet, ClassCaster } from './stats';
import { type Ability, textsFor } from './tables';
import { type SpellTarget, unhinderedBy } from './value-rules';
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

function hitDice({ active, values }: CharacterSheet, locale: keyof typeof hitDieLetters): string {
  return hitDiceKinds(active)
    .map(({ count, sidesKey }) => `${count}${hitDieLetters[locale]}${values[sidesKey]}`)
    .join(' + ');
}

function classTexts({ active: { classByLevel } }: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const classes = distinctClasses(classByLevel);
  const isLeveled = classes.length > 1;
  const text = inEveryLanguage((locale) =>
    classes
      .map(({ id, name }) => `${host.localize(name, locale)}${isLeveled ? ` ${classLevel(classByLevel, id)}` : ''}`)
      .join(' / '),
  );
  return { classes: text, ...(isLeveled ? { classLevels: text } : {}) };
}

const spellTexts = {
  en: {
    withoutCasterLevels: (names: string) =>
      `No spell slots: the content pack does not say how the levels of ${names} count together with those of another class. Update the content pack.`,
    sharedSlots: 'You can cast the spells of all your classes with your spell slots and your Pact Magic slots.',
    casting: (name: string, difficulty: number, attack: string, ability: string) =>
      `${name}: save DC ${difficulty}, spell attack ${attack} (${ability})`,
  },
  de: {
    withoutCasterLevels: (names: string) =>
      `Keine Zauberplätze: Das Inhaltspaket sagt nicht, wie die Stufen von ${names} mit denen einer anderen Klasse zusammengezählt werden. Aktualisiere das Inhaltspaket.`,
    sharedSlots: 'Du kannst die Zauber aller deiner Klassen mit Zauberplätzen und mit Plätzen der Paktmagie wirken.',
    casting: (name: string, difficulty: number, attack: string, ability: string) =>
      `${name}: Zauberrettungswurf-SG ${difficulty}, Zauberangriff ${attack} (${ability})`,
  },
};

function spellTextsFor(locale: string) {
  return locale === 'de' ? spellTexts.de : spellTexts.en;
}

function spellcastingModifierText(modifier: number, ability: Ability): LocalizedText {
  return inEveryLanguage(
    (locale) => `${formatModifier(modifier) || '+0'} (${textsFor(locale).abilities[ability].abbreviation})`,
  );
}

export function classSpellValue(
  { values, spellcastingAbility, bonusesOfSpells, active }: CharacterSheet,
  { entry, ability }: ClassCaster,
  target: SpellTarget,
): number | undefined {
  const key = ability === spellcastingAbility ? target : `${target}.${ability}`;
  const value = values[key];
  if (value === undefined || overridesOf(active.character)[key] !== undefined) {
    return value;
  }
  const ofClass = bonusesOfSpells.filter(
    ({ target: other, spells }) =>
      other === target && spells.by === 'class' && spells.class === entry.id && spells.tags === undefined,
  );
  return value + sum(ofClass.map(({ amount }) => amount));
}

function castersTexts(sheet: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const { casters, spellcastingAbility, values, withoutCasterLevels } = sheet;
  const namesOf = (entries: readonly Entry[], locale: string) =>
    entries.map(({ name }) => host.localize(name, locale)).join(', ');
  const texts: Record<string, LocalizedText> = {};
  if (withoutCasterLevels.length > 0) {
    texts.withoutCasterLevels = inEveryLanguage((locale) =>
      withinLimit(spellTextsFor(locale).withoutCasterLevels(namesOf(withoutCasterLevels, locale))),
    );
  }
  if ((values.pactSlots ?? 0) > 0 && Object.entries(values).some(([key, max]) => isSpellSlot(key) && max > 0)) {
    texts.sharedSpellSlots = inEveryLanguage((locale) => spellTextsFor(locale).sharedSlots);
  }
  if (casters.length < 2) {
    return texts;
  }
  const suffixOf = (ability: Ability) => (ability === spellcastingAbility ? '' : `.${ability}`);
  for (const ability of new Set(casters.map((caster) => caster.ability))) {
    const suffix = suffixOf(ability);
    const classes = casters.filter((caster) => caster.ability === ability).map(({ entry }) => entry);
    texts[`spellcastingClasses${suffix}`] = inEveryLanguage((locale) => namesOf(classes, locale));
    texts[`spellcastingModifier${suffix}`] = spellcastingModifierText(
      values[`spellcastingModifier${suffix}`]!,
      ability,
    );
  }
  texts.spellcastingByClass = inEveryLanguage((locale) =>
    casters
      .map((caster) =>
        spellTextsFor(locale).casting(
          host.localize(caster.entry.name, locale),
          classSpellValue(sheet, caster, 'spellSaveDc')!,
          formatModifier(classSpellValue(sheet, caster, 'spellAttack')!) || '+0',
          textsFor(locale).abilities[caster.ability].abbreviation,
        ),
      )
      .join('\n'),
  );
  return texts;
}

export function derivedTexts(sheet: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const { spellcastingAbility, values } = sheet;
  const size = sizeOf(sheet);
  const speed = values['speed.walk'];
  const masteries = masteryList(sheet, host);
  const focuses = spellcastingFocusText(sheet.focuses, host);
  const open = openLanguageCount(sheet.active);
  const alignment = alignmentText(sheet.active.character);
  return {
    ...armorHints(sheet, host),
    ...saveAdvantageHint(sheet, host),
    ...itemTexts(sheet, host),
    ...backgroundTexts(sheet, host),
    ...(alignment ? { alignment } : {}),
    ...(masteries ? { weaponMasteries: masteries } : {}),
    ...(focuses ? { spellcastingFocus: focuses } : {}),
    ...(open > 0 ? { openLanguages: { en: openLanguages.en(open), de: openLanguages.de(open) } } : {}),
    ...(size ? { size: inEveryLanguage((locale) => statblockTexts(locale).sizes[size]) } : {}),
    ...(speed === undefined ? {} : { speed: { en: `${speed} ft.`, de: `${speed} Fuß` } }),
    ...classTexts(sheet, host),
    hitDice: { en: hitDice(sheet, 'en'), de: hitDice(sheet, 'de') },
    ...(spellcastingAbility
      ? {
          spellcastingAbility: inEveryLanguage((locale) => textsFor(locale).abilities[spellcastingAbility].name),
          spellcastingModifier: spellcastingModifierText(values.spellcastingModifier!, spellcastingAbility),
        }
      : {}),
    ...castersTexts(sheet, host),
  };
}
