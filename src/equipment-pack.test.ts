import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type ContentPack,
  type Entry,
  type EntryViewFact,
  type FacetDefinition,
  matchesFilter,
  type PluginPack,
  shopOffers,
} from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { offeredChoices } from './choices';
import { diceText } from './item-texts';
import { optionTexts } from './option-texts';
import { textsFor } from './tables';
import { fighter, testHost } from './test/characters';
import { pack, packEntries } from './test/pack';
import { options, validateStep } from './workflow';

const locales = ['en', 'de'] as const;
type Locale = (typeof locales)[number];

const folder = join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-equipment');
const { entries, manifest } = JSON.parse(readFileSync(join(folder, 'pack.json'), 'utf8')) as ContentPack;
const { entryViews, facets = [] } = pack as PluginPack;

const host = testHost({ extra: entries });
const id = (local: string) => `dnd-2024:${local}`;
const entryOf = (local: string) => entries.find((entry) => entry.id === id(local))!;

const valueAt = (entry: Entry, path: string) =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], entry.data);

function facetsOf(type: string): FacetDefinition[] {
  const declared = [...facets, ...(manifest.facets ?? [])].filter((facet) => facet.type === type);
  return [...new Set(declared.map(({ key }) => key))].map((key) => {
    const [first, ...others] = declared.filter((facet) => facet.key === key);
    return { ...first!, values: Object.assign({}, first!.values, ...others.map(({ values }) => values)) };
  });
}

function facetText(facet: FacetDefinition, value: unknown, locale: Locale): string {
  if (facet.entryType) {
    const named = packEntries.find(
      (entry) => entry.type === facet.entryType && (entry.id === value || entry.id.endsWith(`:${value}`)),
    );
    return named!.name[locale]!;
  }
  const labels = facet.values!;
  if (Object.keys(labels).length === 0) {
    return String(value);
  }
  return labels[String(value)]?.[locale] ?? `no label for ${value}`;
}

function factText({ format, flags = [], currencies = [] }: EntryViewFact, value: unknown, locale: Locale): string {
  if (format === 'price') {
    const { amount, currency } = value as { amount: number; currency: string };
    return `${amount} ${currencies.find(({ key }) => key === currency)!.label[locale]}`;
  }
  if (format === 'flags' && typeof value === 'object') {
    return flags
      .filter(({ key }) => (value as Record<string, unknown>)[key])
      .map(({ label }) => label[locale])
      .join(', ');
  }
  return String(value);
}

type Shown = [label: string, text: string];

function viewFacts(entry: Entry, locale: Locale): { line: Shown; listOnly?: boolean }[] {
  return (entryViews![entry.type]?.facts ?? []).flatMap((fact) => {
    const value = valueAt(entry, fact.path);
    const text = value === undefined ? '' : factText(fact, value, locale);
    return text ? [{ line: [fact.label[locale]!, text], listOnly: fact.listOnly }] : [];
  });
}

function page(entry: Entry, locale: Locale): Shown[] {
  const relations = new Set((entryViews![entry.type]?.relations ?? []).map(({ facet }) => facet));
  const facetLines = facetsOf(entry.type).flatMap((facet) => {
    const values = [valueAt(entry, facet.key) ?? []].flat();
    const text = values.map((value) => facetText(facet, value, locale)).join(', ');
    return text ? [{ isRelation: relations.has(facet.key), line: [facet.label[locale]!, text] as Shown }] : [];
  });
  const onTop = facetLines.filter(({ isRelation }) => isRelation).map(({ line }) => line);
  const taken = new Set(onTop.map(([label]) => label));
  const below = [
    ...facetLines.filter(({ isRelation }) => !isRelation).map(({ line }) => line),
    ...viewFacts(entry, locale)
      .filter(({ listOnly }) => !listOnly)
      .map(({ line }) => line),
  ];
  return [...onTop, ...below.filter(([label]) => !taken.has(label))];
}

const pages: Record<string, Record<Locale, Shown[]>> = {
  'weapon:tide-glaive': {
    en: [
      ['Mastery', 'Weapon Mastery: Sap'],
      ['Properties', 'Reach, Tide-Bound'],
      ['Price', '300 GP'],
      ['Weight (lb.)', '7'],
      ['Damage', '3d6 Cold'],
      ['Range (ft.)', '15'],
      ['Long (ft.)', '40'],
      ['Versatile', '2d10'],
    ],
    de: [
      ['Beherrschung', 'Waffenbeherrschung: Auslaugen'],
      ['Eigenschaften', 'Weitreichend, Gezeitengebunden'],
      ['Preis', '300 GM'],
      ['Gewicht (Pfund)', '7'],
      ['Schaden', '3W6 Kälteschaden'],
      ['Reichweite (Fuß)', '15'],
      ['Maximal (Fuß)', '40'],
      ['Vielseitig', '2W10'],
    ],
  },
  'siege-equipment:brine-thrower': {
    en: [
      ['Price', '700 GP'],
      ['AC', '14'],
      ['HP', '60'],
      ['Damage Threshold', '5'],
      ['Range (ft.)', '120'],
      ['Long (ft.)', '480'],
    ],
    de: [
      ['Preis', '700 GM'],
      ['RK', '14'],
      ['TP', '60'],
      ['Schadensschwellenwert', '5'],
      ['Reichweite (Fuß)', '120'],
      ['Maximal (Fuß)', '480'],
    ],
  },
  'bastion-facility:lantern-dock': {
    en: [
      ['Level', '9'],
      ['Orders', 'Chart Tides, Polish Glass'],
      ['Price', '1500 GP'],
      ['Space (squares)', '16'],
      ['Hirelings', '2'],
    ],
    de: [
      ['Stufe', '9'],
      ['Befehle', 'Gezeiten vermessen, Glas polieren'],
      ['Preis', '1500 GM'],
      ['Platz (Quadrate)', '16'],
      ['Mietlinge', '2'],
    ],
  },
};

const unsold = entries.filter(({ data }) => data?.unsoldPrice);

describe.each(locales)('the entries of a content pack in %s', (locale) => {
  it.each(Object.keys(pages))('show all their facts on the page of %s', (local) => {
    expect(page(entryOf(local), locale)).toEqual(pages[local]![locale]);
  });

  it('show a price that is not sold', () => {
    const price = locale === 'en' ? 'Price' : 'Preis';

    expect(unsold.map(({ type }) => type).sort()).toEqual(['armor', 'item', 'tool', 'weapon']);
    for (const entry of unsold) {
      expect(viewFacts(entry, locale).map(({ line: [label] }) => label), entry.id).toContain(price);
    }
  });

  it('show only the labelled properties in a row of the inventory', () => {
    const row = Object.fromEntries(viewFacts(entryOf('weapon:tide-glaive'), locale).map(({ line }) => line));

    expect(row[locale === 'en' ? 'Properties' : 'Eigenschaften']).toBe(locale === 'en' ? 'Reach' : 'Weitreichend');
  });
});

describe('the shop', () => {
  const { shop } = options({ workflow: 'create', step: 'equipment', character: fighter() }, host);

  it('sells no entry that has an unsold price, and one that has a cost', () => {
    expect(unsold.flatMap((entry) => shopOffers(shop!, entry))).toEqual([]);
    expect(shopOffers(shop!, entryOf('item:shell-whistle'))).toHaveLength(1);
  });
});

describe('the Weapon Mastery choice', () => {
  const key = id('class:fighter#weapon-mastery-1');
  const character = (...weapons: string[]) =>
    fighter({ entries: [{ id: id('class:fighter') }], choices: { [key]: { entries: weapons.map(id) } } });
  const problems = (...weapons: string[]) =>
    validateStep({ workflow: 'create', step: 'class', character: character(...weapons) }, host)
      .filter((issue) => issue.code === 'not-allowed')
      .map(({ code }) => code);

  it('offers a weapon of a content pack that the shop does not sell', () => {
    const offered = offeredChoices(activeCharacter(character(), host)).find((found) => found.key === key)!;
    const { choice } = offered;

    expect(choice.type === 'pick' && matchesFilter(entryOf('weapon:tide-glaive'), choice.from!)).toBe(true);
    expect(problems('weapon:tide-glaive', 'weapon:flail', 'weapon:longbow')).toEqual([]);
    expect(problems('item:glass-float', 'weapon:flail', 'weapon:longbow')).not.toEqual([]);
  });
});

describe('the damage of a weapon', () => {
  const types = Object.keys(textsFor('de').damageTypes);
  const dice = ['1d1', ...[1, 2, 3, 4].flatMap((count) => [4, 6, 8, 10, 12].map((sides) => `${count}d${sides}`))];
  const nameOf = (type: string, locale: Locale) => optionTexts(locale).damage[type]!.replace(/en Schaden$/, 'er Schaden');

  it.each(['weapon', 'magic-item'])('has a label for every damage type and die in the view of the type %s', (type) => {
    const labelsOf = (fact: string) =>
      Object.fromEntries(entryViews![type]!.facts!.find((found) => found.id === fact)!.flags!.map((flag) => [flag.key, flag.label]));
    const expected = types.flatMap((damage) =>
      dice.map((die) => [
        `${diceText(die, 'en')}-${damage}`,
        Object.fromEntries(locales.map((locale) => [locale, `${diceText(die, locale)} ${nameOf(damage, locale)}`])),
      ]),
    );

    expect(types).toHaveLength(13);
    expect(labelsOf('damage')).toEqual(Object.fromEntries(expected));
    expect(labelsOf('versatileDice')).toEqual(
      Object.fromEntries(
        dice.slice(1).map((die) => [die, Object.fromEntries(locales.map((locale) => [locale, diceText(die, locale)]))]),
      ),
    );
  });
});
