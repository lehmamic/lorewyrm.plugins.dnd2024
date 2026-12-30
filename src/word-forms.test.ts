import { describe, expect, it } from 'vitest';

import { describeOptions } from './describe-options';
import { testHost } from './test/characters';
import { pack, packEntries } from './test/pack';

const locales = ['en', 'de'] as const;
type Locale = (typeof locales)[number];

const rule = (slug: string) => `dnd-2024:rule:${slug}`;

function formsOf(kind: 'wordForms' | 'listForms', locale: Locale): [form: string, id: string][] {
  return packEntries.flatMap((entry) => (entry[kind]?.[locale] ?? []).map((form): [string, string] => [form, entry.id]));
}

function inList(locale: Locale) {
  const forms = new Map(formsOf('listForms', locale));
  return (term: string) => forms.get(term);
}

function inText(locale: Locale) {
  const names = packEntries.map(({ id, name }): [string, string] => [name[locale] ?? '', id]);
  const links = new Map([...formsOf('wordForms', locale), ...names]);
  return (word: string) =>
    links.get(word) ??
    ['s', 'es', 'e', 'en', 'n'].flatMap((ending) =>
      word.endsWith(ending) ? (links.get(word.slice(0, -ending.length)) ?? []) : [],
    )[0];
}

function flagLabels(type: string, factId: string, locale: Locale): string[] {
  const fact = pack.entryViews![type]!.facts!.find(({ id }) => id === factId)!;
  return fact.flags!.map(({ label }) => label[locale]!);
}

function subtitles(type: string, locale: Locale): string[] {
  const ids = packEntries.filter((entry) => entry.type === type).map(({ id }) => id);
  const described = describeOptions({ entries: ids }, testHost({ locale }));
  return ids.map((id) => described[id]!.subtitle!.split(' · ')[0]!);
}

describe.each(locales)('the terms in the lists of the sheet in %s', (locale) => {
  const entryOf = inList(locale);

  it.each([
    ['weapon', 'properties', 'weapon-property-'],
    ['weapon', 'mastery', 'weapon-mastery-'],
    ['magic-item', 'properties', 'weapon-property-'],
    ['magic-item', 'mastery', 'weapon-mastery-'],
    ['spell', 'components', 'spell-component-'],
  ])('lead to the rule of every flag of a %s in %s', (type, factId, prefix) => {
    const { flags } = pack.entryViews![type]!.facts!.find(({ id }) => id === factId)!;

    expect(flags!.map(({ label }) => entryOf(label[locale]!))).toEqual(flags!.map(({ key }) => rule(prefix + key)));
  });

  it('lead to the rule of the rarities', () => {
    const labels = flagLabels('magic-item', 'rarities', locale).filter((label) => !/varies|variiert/.test(label));

    expect(new Set(labels.map(entryOf))).toEqual(new Set([rule('magic-item-rarity')]));
  });

  it('lead to the schools of magic and not to a spell with the name of a school', () => {
    expect(new Set(subtitles('spell', locale).map(entryOf))).toEqual(new Set([rule('schools-of-magic')]));
  });

  it.each([
    ['item', 'poisonType', 'poison-types'],
    ['trap', 'severity', 'trap-severity'],
  ])('lead to the rule of every value of a %s in %s', (type, key, slug) => {
    const facet = pack.facets!.find((candidate) => candidate.type === type && candidate.key === key)!;

    expect(new Set(Object.values(facet.values!).map((label) => entryOf(label[locale]!)))).toEqual(new Set([rule(slug)]));
  });

  it('lead to the categories of the feats', () => {
    const fightingStyle = { en: 'Fighting Style', de: 'Kampfstil' }[locale];
    const categories = subtitles('feat', locale).filter((category) => category !== fightingStyle);

    expect(new Set(categories.map(entryOf))).toEqual(new Set([rule('feat-category')]));
  });
});

describe('the terms in the texts of the sheet', () => {
  it.each([
    ['en', 'Dexterity saving throw', 'rule:saving-throw'],
    ['en', 'saving throws', 'rule:saving-throw'],
    ['en', 'Strength modifier', 'rule:ability-score-and-modifier'],
    ['en', 'Wisdom check', 'rule:ability-check'],
    ['en', 'attack rolls', 'rule:attack-roll'],
    ['en', 'Attack action', 'rule:attack'],
    ['en', 'damage roll', 'rule:damage-roll'],
    ['en', 'Fire damage', 'rule:damage-types'],
    ['en', 'Proficiency Bonus', 'rule:proficiency-bonus'],
    ['en', 'Bardic Inspiration die', 'feature:bard-bardic-inspiration'],
    ['en', 'Sorcery Points', 'feature:sorcerer-font-of-magic'],
    ['en', 'Focus Point', 'feature:monk-monks-focus'],
    ['en', 'spell save DC', 'rule:spell-save-dc'],
    ['en', 'spell slots', 'rule:spell-slot'],
    ['en', 'spell components', 'rule:spell-components'],
    ['en', 'casting time', 'rule:casting-time'],
    ['de', 'Geschicklichkeitsrettungswurf', 'rule:saving-throw'],
    ['de', 'Rettungswürfen', 'rule:saving-throw'],
    ['de', 'Zauberrettungswurf-SG', 'rule:spell-save-dc'],
    ['de', 'Rettungswurf-SG', 'rule:saving-throw'],
    ['de', 'Stärkemodifikators', 'rule:ability-score-and-modifier'],
    ['de', 'Attributswürfe', 'rule:ability-check'],
    ['de', 'Stärkewurf', 'rule:ability-check'],
    ['de', 'Angriffswürfen', 'rule:attack-roll'],
    ['de', 'Nahkampfangriff', 'rule:attack'],
    ['de', 'Schadenswürfe', 'rule:damage-roll'],
    ['de', 'Wuchtschaden', 'rule:damage-types'],
    ['de', 'Übungsbonus', 'rule:proficiency-bonus'],
    ['de', 'Bardische-Inspiration-Würfel', 'feature:bard-bardic-inspiration'],
    ['de', 'Zaubereipunkte', 'feature:sorcerer-font-of-magic'],
    ['de', 'Fokuspunkt', 'feature:monk-monks-focus'],
    ['de', 'Trefferpunktemaximum', 'rule:hit-points'],
    ['de', 'Fernkampfwaffen', 'rule:weapon'],
    ['de', 'Todesrettungswürfe', 'rule:death-saving-throw'],
    ['de', 'Gelegenheitsangriff', 'rule:opportunity-attacks'],
    ['de', 'Zauberplätzen', 'rule:spell-slot'],
  ] as const)('lead in %s from "%s" to %s', (locale, word, id) => {
    expect(inText(locale)(word)).toBe(`dnd-2024:${id}`);
  });

  it.each([
    ['en', ['V', 'S', 'M', 'Light', 'Divine', 'Common']],
    ['de', ['V', 'G', 'M', 'Leicht', 'Selten', 'Feuerschaden', 'Blitzschaden', 'Verbündete']],
  ] as const)('give no word form to a short name or an ordinary word in %s', (locale, words) => {
    expect(words.filter((word) => formsOf('wordForms', locale).some(([form]) => form === word))).toEqual([]);
  });

  it.each(locales)('have no form in %s that belongs to two entries', (locale) => {
    for (const kind of ['wordForms', 'listForms'] as const) {
      const forms = formsOf(kind, locale).map(([form]) => form);

      expect(forms.filter((form, index) => forms.indexOf(form) !== index)).toEqual([]);
    }
  });
});
