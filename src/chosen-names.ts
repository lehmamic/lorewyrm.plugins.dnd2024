import type { Choice, ChoiceOption, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { resistanceOf, resistancesGranted } from './action-damage';
import { type ChosenReference, pickedIn } from './action-rules';
import { withinLimit } from './armor-texts';
import { type ActiveEntry, entriesById } from './character';
import { optionTexts } from './option-texts';
import type { CharacterSheet } from './stats';
import { isAbility, textsFor } from './tables';

type Locale = 'en' | 'de';

type Pick = { name: (locale: Locale) => string; entry?: Entry };

export type Chosen = { text: LocalizedText; note: LocalizedText; entries: readonly Entry[] };

export type Referring = { source: ActiveEntry; chosen: readonly ChosenReference[] };

const noteLimit = 1000;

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

function picksOf(referring: readonly Referring[], sheet: CharacterSheet): Pick[] {
  const picks = new Map<string, Pick>();
  for (const { source, chosen } of referring) {
    for (const { choice, entry } of chosen) {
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
  }
  return [...picks.values()];
}

const escaped = (name: string) => name.replace(/[[\]\\]/g, '\\$&');

function linked({ name, entry }: Pick, locale: Locale): string {
  const written = escaped(name(locale));
  return entry ? `[${written}](entry:${entry.id})` : written;
}

function sentence(picks: readonly Pick[], written: (pick: Pick, locale: Locale) => string): LocalizedText {
  const namesIn = (locale: Locale) => picks.map((pick) => written(pick, locale)).join(', ');
  return picks.length > 0
    ? { en: `Chosen: ${namesIn('en')}.`, de: `Gewählt: ${namesIn('de')}.` }
    : { en: 'Nothing chosen yet.', de: 'Noch nichts gewählt.' };
}

function noteOf(picks: readonly Pick[]): LocalizedText {
  const note = sentence(picks, linked);
  if ([note.en!, note.de!].every((text) => text.length <= noteLimit)) {
    return note;
  }
  const plain = sentence(picks, ({ name }, locale) => escaped(name(locale)));
  return { en: withinLimit(plain.en!, noteLimit), de: withinLimit(plain.de!, noteLimit) };
}

export function chosenBy(referring: readonly Referring[], sheet: CharacterSheet): Chosen | undefined {
  if (referring.every(({ chosen }) => chosen.length === 0)) {
    return undefined;
  }
  const picks = picksOf(referring, sheet);
  return {
    text: sentence(picks, ({ name }, locale) => name(locale)),
    note: noteOf(picks),
    entries: picks.flatMap(({ entry }) => entry ?? []),
  };
}
