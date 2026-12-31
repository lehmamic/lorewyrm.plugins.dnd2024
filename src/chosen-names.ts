import type { Choice, ChoiceOption, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { resistanceOf, resistancesGranted } from './action-damage';
import { type ActionRule, pickedIn } from './action-rules';
import { type ActiveEntry, entriesById } from './character';
import { optionTexts } from './option-texts';
import type { CharacterSheet } from './stats';
import { isAbility, textsFor } from './tables';

type Locale = 'en' | 'de';

type Pick = { name: (locale: Locale) => string; entry?: Entry };

export type Chosen = { text: LocalizedText; entries: readonly Entry[] };

const named = (text: LocalizedText, locale: Locale) => text[locale] ?? text.en!;

const damageName = (type: string, locale: Locale) => {
  const names: Record<string, string> = locale === 'de' ? textsFor(locale).damageTypes : optionTexts(locale).damage;
  return names[type] ?? type;
};

function optionsOf(choice: Choice): readonly ChoiceOption[] {
  if (choice.type === 'table') {
    return choice.rows.map(({ result }) => result);
  }
  return choice.type === 'pick' ? (choice.options ?? []) : [];
}

function optionPick({ id, label, grants = [] }: ChoiceOption): Pick {
  const resistances = resistancesGranted(grants);
  return {
    name: (locale) => {
      const own = label ? named(label, locale) : id;
      const added = resistances.map((type) => damageName(type, locale)).filter((type) => type !== own);
      return added.length > 0 ? `${own} (${added.join(', ')})` : own;
    },
  };
}

function targetPick(target: string): Pick {
  const type = resistanceOf(target);
  return {
    name: (locale) => {
      if (type) {
        return damageName(type, locale);
      }
      return isAbility(target) ? textsFor(locale).abilities[target].name : target;
    },
  };
}

function pickOf(id: string, choices: readonly Choice[], { active }: CharacterSheet): Pick | undefined {
  const option = choices.flatMap(optionsOf).find((found) => found.id === id);
  if (option) {
    return optionPick(option);
  }
  if (!id.includes(':')) {
    return targetPick(id);
  }
  const entry = active.find(id);
  return entry ? { name: (locale) => named(entry.name, locale), entry } : undefined;
}

function picksOf(rule: ActionRule, source: ActiveEntry, sheet: CharacterSheet): Pick[] {
  const picks = new Map<string, Pick>();
  for (const { choice, entry } of rule.chosen ?? []) {
    const holder = entry === undefined ? source : entriesById(sheet.entries).get(entry);
    if (!holder) {
      continue;
    }
    const choices = holder.choices.map((open) => open.choice).filter(({ id }) => id === choice);
    for (const id of pickedIn(choice, holder, sheet.active)) {
      const pick = pickOf(id, choices, sheet);
      if (pick) {
        picks.set(pick.entry ? id : `${holder.entry.id}#${choice}/${id}`, pick);
      }
    }
  }
  return [...picks.values()];
}

export function chosenBy(rule: ActionRule, source: ActiveEntry, sheet: CharacterSheet): Chosen | undefined {
  if (!rule.chosen?.length) {
    return undefined;
  }
  const picks = picksOf(rule, source, sheet);
  const namesIn = (locale: Locale) => picks.map(({ name }) => name(locale)).join(', ');
  return {
    text:
      picks.length > 0
        ? { en: `Chosen: ${namesIn('en')}.`, de: `Gewählt: ${namesIn('de')}.` }
        : { en: 'Nothing chosen yet.', de: 'Noch nichts gewählt.' },
    entries: picks.flatMap(({ entry }) => entry ?? []),
  };
}
