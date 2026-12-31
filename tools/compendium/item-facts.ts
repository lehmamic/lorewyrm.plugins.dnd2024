import type { Entry } from '@lorewyrm/plugin-api';

import { isWeapon } from '../../src/item-kinds.ts';
import { armorClassText, itemTexts } from '../../src/item-texts.ts';
import { textsFor } from '../../src/tables.ts';
import { baseItemsOf, isCollective, weaponTable } from './base-items.ts';
import {
  type Bundle,
  categoryText,
  damageText,
  itemData,
  type ItemData,
  type ItemLocale,
  itemLocales,
  srdGoldValueByRarity,
  masteryText,
  none,
  priceText,
  propertiesText,
  weightText,
} from './item-values.ts';

type Fact = readonly [label: string, value: string];
type ById = ReadonlyMap<string, Entry>;

const labels = {
  en: {
    category: 'Category',
    damage: 'Damage',
    properties: 'Properties',
    mastery: 'Mastery',
    armorClass: 'Armor Class',
    strength: 'Strength',
    stealth: 'Stealth',
    ability: 'Ability',
    weight: 'Weight',
    price: 'Price',
    type: 'Type',
    rarity: 'Rarity',
    attunement: 'Attunement',
    attackRolls: 'Attack Rolls',
    attackAndDamageRolls: 'Attack and Damage Rolls',
    carryingCapacity: 'Carrying Capacity',
  },
  de: {
    category: 'Kategorie',
    damage: 'Schaden',
    properties: 'Eigenschaften',
    mastery: 'Beherrschung',
    armorClass: 'Rüstungsklasse',
    strength: 'Stärke',
    stealth: 'Heimlichkeit',
    ability: 'Attribut',
    weight: 'Gewicht',
    price: 'Preis',
    type: 'Art',
    rarity: 'Seltenheit',
    attunement: 'Einstimmung',
    attackRolls: 'Angriffswürfe',
    attackAndDamageRolls: 'Angriffs- und Schadenswürfe',
    carryingCapacity: 'Traglast',
  },
};

const words = {
  en: {
    disadvantage: 'Disadvantage',
    varies: 'Varies',
    per: 'per',
    yes: 'Yes',
    no: 'No',
  },
  de: {
    disadvantage: 'Nachteil',
    varies: 'Variiert',
    per: 'je',
    yes: 'Ja',
    no: 'Nein',
  },
};

const magicLines = {
  en: /^\*(?<type>.+?), (?:Rarity (?<varies>Varies)|(?<rarity>(?:Common|Uncommon|Rare|Very Rare|Legendary|Artifact)\b.*?))(?<attunement> \(Requires Attunement(?<by> by .+)?\))?\*$/,
  de: /^\*(?<type>.+?), (?:Seltenheit (?<varies>variiert)|(?<rarity>(?:gewöhnlich|ungewöhnlich|selten|sehr selten|legendär|Artefakt)(?!\p{L}).*?))(?<attunement> \(erfordert Einstimmung(?<by> durch .+)?\))?\*$/u,
};

const srdToolLine = /^\*\*(?:Ability|Attribut):\*\*/;
const srdPoisonLine = /^\*(?<type>[^*]+)\*$/;

const capitalized = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const factsParagraph = (facts: readonly Fact[]) => facts.map(([label, value]) => `**${label}:** ${value}`).join('\n');

function described(entry: Entry, texts: (description: string, locale: ItemLocale) => readonly string[]): Entry {
  const description = Object.fromEntries(
    itemLocales.map((locale) => [locale, texts(entry.description![locale]!, locale).join('\n\n')]),
  );
  return { ...entry, description: { ...entry.description, ...description } as Entry['description'] };
}

function weightAndPrice(entry: Entry, locale: ItemLocale): Fact[] {
  const { weight, cost, bundles, varies } = itemData(entry) as ReturnType<typeof itemData> & {
    bundles?: Bundle[];
    varies?: boolean;
  };
  const { per, varies: variesText } = words[locale];
  const { weight: weightLabel, price } = labels[locale];
  const each = (textOf: (bundle: Bundle) => string) =>
    bundles!
      .map((bundle) => `${textOf(bundle)} ${per} ${bundle.count}${bundle.for ? ` (${bundle.for[locale]})` : ''}`)
      .join(', ');
  if (varies) {
    return [
      [weightLabel, variesText],
      [price, variesText],
    ];
  }
  if (bundles) {
    return [
      [weightLabel, each((bundle) => weightText(bundle.weight, locale))],
      [price, each((bundle) => priceText(bundle.cost, locale))],
    ];
  }
  return [
    [weightLabel, weightText(weight, locale)],
    [price, priceText(cost, locale)],
  ];
}

function weaponFacts(entry: Entry, locale: ItemLocale, byId: ById): Fact[] {
  const label = labels[locale];
  return [
    [label.category, categoryText(entry, locale)],
    [label.damage, damageText(entry, locale)],
    [label.properties, propertiesText(entry, locale, byId)],
    [label.mastery, masteryText(entry, locale)],
    ...weightAndPrice(entry, locale),
  ];
}

function armorFacts(entry: Entry, locale: ItemLocale): Fact[] {
  const label = labels[locale];
  const word = words[locale];
  const { strength, stealthDisadvantage } = entry.data as {
    strength?: number;
    stealthDisadvantage?: boolean;
  };
  return [
    [label.category, categoryText(entry, locale)],
    [label.armorClass, armorClassText(entry.data!, locale) ?? none],
    [label.strength, strength === undefined ? none : itemTexts(locale).strength(strength)],
    [label.stealth, stealthDisadvantage ? word.disadvantage : none],
    ...weightAndPrice(entry, locale),
  ];
}

function toolFacts(entry: Entry, locale: ItemLocale): Fact[] {
  const { ability } = entry.data as { ability: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' };
  return [[labels[locale].ability, textsFor(locale).abilities[ability].name], ...weightAndPrice(entry, locale)];
}

function poison(entry: Entry): Entry {
  return described(entry, (description, locale) => {
    const [line, ...rest] = description.split('\n\n');
    const type = srdPoisonLine.exec(line!)?.groups?.type;
    if (!type) throw new Error(`${entry.id}: the first line of the text in "${locale}" does not name a type of poison: ${line}`);
    return [factsParagraph([[labels[locale].type, type], ...weightAndPrice(entry, locale)]), ...rest];
  });
}

function magicFacts(entry: Entry, line: string, locale: ItemLocale): Fact[] {
  const found = magicLines[locale].exec(line.replaceAll('\u00a0', ' '))?.groups;
  const { attunement } = entry.data as { attunement?: boolean };
  if (!found || Boolean(found.attunement) !== Boolean(attunement)) {
    throw new Error(`${entry.id}: the first line of the text in "${locale}" does not fit a magic item: ${line}`);
  }
  const label = labels[locale];
  const { yes, no } = words[locale];
  return [
    [label.type, found.type!],
    [label.rarity, capitalized(found.varies ?? found.rarity!)],
    [label.attunement, attunement ? `${yes}${found.by ? `,${found.by}` : ''}` : no],
  ];
}

type VariantData = ItemData & {
  baseWeapon?: string;
  baseArmor?: string;
  baseAmmunition?: string;
  baseCategory?: string;
  rarity?: string;
};

function itemFactsOf(entry: Entry, locale: ItemLocale, byId: ById): Fact[] {
  const data = entry.data as VariantData;
  const label = labels[locale];
  if (data.baseWeapon) {
    const [, damage, ...others] = weaponFacts(entry, locale, byId);
    return [
      damage!,
      ...(data.bonus === undefined ? [] : [[label.attackRolls, `+${data.bonus}`] as const]),
      [label.category, categoryText(byId.get(data.baseWeapon)!, locale)],
      ...others,
    ];
  }
  if (data.baseArmor) {
    const category = categoryText(byId.get(data.baseArmor)!, locale);
    const [, armorClass, ...others] = armorFacts({ ...entry, data: { ...data, category: data.baseCategory } }, locale);
    return [armorClass!, [label.category, category], ...others];
  }
  if (data.baseAmmunition) {
    const [weight] = weightAndPrice(byId.get(data.baseAmmunition)!, locale);
    if (data.bonus === undefined) return [weight!];
    const ofTen = priceText({ amount: srdGoldValueByRarity[data.rarity!]! / 2, currency: 'gp' }, locale);
    return [
      [label.attackAndDamageRolls, `+${data.bonus}`],
      weight!,
      [label.price, `${ofTen} ${words[locale].per} 10`],
    ];
  }
  return data.weight === undefined ? [] : [[label.weight, weightText(data.weight, locale)]];
}

function withBaseWeight(entry: Entry, bases: readonly Entry[]): Entry {
  const weights = new Set(bases.map((base) => itemData(base).weight));
  const [weight] = weights;
  if (itemData(entry).weight !== undefined || weights.size !== 1 || weight === undefined) return entry;
  return { ...entry, data: { ...entry.data, weight } };
}

function magicItem(entry: Entry, entries: readonly Entry[], byId: ById): Entry {
  const isOnBase = ['base', 'baseWeapon', 'baseArmor'].some((key) => entry.data?.[key] !== undefined);
  const bases = isOnBase ? [] : baseItemsOf(entry, entries);
  const weighed = withBaseWeight(entry, bases);
  const weapons = isCollective(entry) ? [] : bases.filter(({ type }) => type === 'weapon');
  return described(weighed, (description, locale) => {
    const [line, ...rest] = description.split('\n\n');
    return [
      factsParagraph([...magicFacts(weighed, line!, locale), ...itemFactsOf(weighed, locale, byId)]),
      ...rest,
      ...(weapons.length > 1 ? [weaponTable(weapons, locale, byId)] : []),
    ];
  });
}

function mount(entry: Entry): Entry {
  const { cost, carryingCapacity } = entry.data as ItemData & { carryingCapacity?: number };
  if (carryingCapacity === undefined) return entry;
  return described(entry, (description, locale) => [
    description,
    '---',
    factsParagraph([
      [labels[locale].price, priceText(cost, locale)],
      [labels[locale].carryingCapacity, weightText(carryingCapacity, locale)],
    ]),
  ]);
}

export function withItemFacts(entries: readonly Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const headed = (entry: Entry, factsOf: (locale: ItemLocale) => readonly Fact[]) =>
    described(entry, (description, locale) => [
      factsParagraph(factsOf(locale)),
      ...description.split('\n\n').filter((paragraph, index) => index > 0 || !srdToolLine.test(paragraph)),
    ]);
  return entries.map((entry) => {
    switch (entry.type) {
      case 'weapon':
        return headed(entry, (locale) => weaponFacts(entry, locale, byId));
      case 'armor':
        return headed(entry, (locale) => armorFacts(entry, locale));
      case 'tool':
        return headed(entry, (locale) => toolFacts(entry, locale));
      case 'item':
        if (entry.data?.poisonType) return poison(entry);
        return headed(entry, (locale) =>
          isWeapon(entry) ? itemFactsOf(entry, locale, byId) : weightAndPrice(entry, locale),
        );
      case 'magic-item':
        return magicItem(entry, entries, byId);
      case 'monster':
        return mount(entry);
      default:
        return entry;
    }
  });
}
