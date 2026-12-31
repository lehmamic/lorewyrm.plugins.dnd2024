import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type Entry, entrySections, type EntryViewFact, type PluginPack } from '@lorewyrm/plugin-api';

import { type Row, tablesOf } from './test/book-tables';
import { pack, packEntries } from './test/pack';

const locales = ['en', 'de'] as const;
type Locale = (typeof locales)[number];
type Listed = [label: string, names: string[]];

const { entryViews } = pack as PluginPack;
const root = join(import.meta.dirname, '..');

const chapter = (locale: Locale, name: string) => readFileSync(join(root, 'srd/book', locale, `${name}.md`), 'utf8');
const plain = (text: string) => text.replaceAll('’', "'").replace(/^\*+|\*+$/g, '');
const nameOf = (entry: Entry, locale: Locale) => plain(entry.name[locale]!);
const entriesOf = (type: string) => packEntries.filter((entry) => entry.type === type);

const alphabetical = (names: readonly string[], locale: Locale) =>
  names.map(plain).sort((left, right) => left.localeCompare(right, locale));

const spellsNamedOtherwiseInTheTables: Record<string, string> = {
  Fliegen: 'fly',
  Springen: 'jump',
  Verwünschen: 'hex',
};

function entryNamed(type: string, locale: Locale, name: string): Entry {
  const other = type === 'spell' ? spellsNamedOtherwiseInTheTables[plain(name)] : undefined;
  const found = entriesOf(type).find((entry) =>
    other ? entry.id === `dnd-2024:spell:${other}` : nameOf(entry, locale) === plain(name),
  );
  if (!found) {
    throw new Error(`no ${type} is called ${name}`);
  }
  return found;
}

function sectionsOf(type: string, entries: readonly Entry[], locale: Locale) {
  return entrySections(entries, {
    entryOf: (entry) => entry,
    types: [type],
    views: entryViews,
    compareNames: (left, right) => nameOf(left, locale).localeCompare(nameOf(right, locale), locale),
  }).map((section) => ({
    label: section.kind === 'group' ? plain(section.group.label[locale]!) : section.kind,
    items: section.items,
  }));
}

const listed = (type: string, entries: readonly Entry[], locale: Locale): Listed[] =>
  sectionsOf(type, entries, locale).map(({ label, items }) => [label, items.map((entry) => nameOf(entry, locale))]);

const unique = (names: readonly string[]) => [...new Set(names)];

function between(markdown: string, from: string, level: number): string {
  const start = markdown.indexOf(from);
  if (start < 0) {
    throw new Error(`the book has no ${from}`);
  }
  const rest = markdown.slice(start + from.length);
  const end = rest.search(new RegExp(`^#{1,${level}} `, 'm'));
  return end < 0 ? rest : rest.slice(0, end);
}

function tableAfter(markdown: string, caption: string) {
  const start = markdown.indexOf(`**${caption}**\n`);
  const [table] = start < 0 ? [] : tablesOf(caption, markdown.slice(start));
  if (!table) {
    throw new Error(`the book has no table ${caption}`);
  }
  return table;
}

function groupedRows(body: readonly Row[]): [label: string, rows: Row[]][] {
  const groups: [string, Row[]][] = [];
  for (const row of body) {
    if (row.slice(1).every((cell) => cell === '')) {
      groups.push([plain(row[0]!).replace(/ \(.*\)$/, ''), []]);
    } else {
      groups.at(-1)![1].push(row);
    }
  }
  return groups;
}

const flagsAt = (entry: Entry, path: string) =>
  Object.keys(
    path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], entry.data) ?? {},
  );

function flagLabels(entry: Entry, fact: string, locale: Locale): string[] {
  const { path, flags } = entryViews!.weapon!.facts!.find(({ id }) => id === fact) as EntryViewFact;
  return flagsAt(entry, path).map((key) => flags!.find((flag) => flag.key === key)!.label[locale]!);
}

function priceText(cost: unknown, locale: Locale): string {
  const { amount, currency } = cost as { amount: number; currency: string };
  const price = entryViews!.armor!.facts!.find(({ id }) => id === 'price')!;
  const coin = price.currencies!.find(({ key }) => key === currency)!;
  return `${amount.toLocaleString(locale)} ${coin.label[locale]}`;
}

const captions = {
  en: {
    weapons: 'Weapons',
    armor: 'Armor',
    gear: 'Adventuring Gear',
    ammunition: 'Ammunition',
    tack: 'Tack, Harness, and Drawn Vehicles',
    poison: 'Poison',
    stabling: 'Stabling per day',
    disadvantage: 'Disadvantage',
    varies: 'Varies',
    artisan: "### Artisan’s Tools\n",
    other: '### Other Tools\n',
    gamingSet: '#### Gaming Set ',
    instrument: '#### Musical Instrument ',
    variants: '**Variants:** ',
    standard: 'Standard Languages',
    rare: 'Rare Languages',
    categories: '**Magic Item Categories**',
    feats: ['Origin Feats', 'General Feats', 'Fighting Style Feats', 'Epic Boon Feats'],
    cantrips: /^\*\*Cantrips \(Level 0 .*\)\*\*$/gm,
    spells: /^\*\*Level (\d) .* Spells\*\*$/gm,
  },
  de: {
    weapons: 'Waffen',
    armor: 'Rüstung',
    gear: 'Abenteurerausrüstung',
    ammunition: 'Geschosse',
    tack: 'Sattel und Zaumzeug, Geschirr und Fuhrwerke',
    poison: 'Gift',
    stabling: 'Stallmiete (pro Tag)',
    disadvantage: 'Nachteil',
    varies: 'Variiert',
    artisan: '### Handwerkszeug\n',
    other: '### Anderes Werkzeug\n',
    gamingSet: '#### Spielset ',
    instrument: '#### Musikinstrument ',
    variants: '**Varianten:** ',
    standard: 'Standardsprachen',
    rare: 'Seltene Sprachen',
    categories: '**',
    feats: ['Herkunftstalente', 'Allgemeine Talente', 'Kampfstil-Talente', 'Epische-Gabe-Talente'],
    cantrips: /^\*\*Zaubertricks \(.*\)\*\*$/gm,
    spells: /^\*\*[^*\n]*zauber des (\d)\. Grades\*\*$/gm,
  },
};

const ammunitionRows: Record<Locale, Record<string, string>> = {
  en: {
    Arrows: 'arrow',
    Bolts: 'bolt',
    'Bullets, Firearm': 'bullet',
    'Bullets, Sling': 'bullet',
    Needles: 'needle',
  },
  de: {
    Bolzen: 'bolt',
    'Munition (Feuerwaffe)': 'bullet',
    'Munition (Schleuder)': 'bullet',
    'Pfeile (Blasrohr)': 'needle',
    Pfeile: 'arrow',
  },
};

describe('what the shop shows', () => {
  it('leaves without a price only the collective items, whose forms have one, and the Spellbook', () => {
    const unpriced = ['weapon', 'armor', 'tool', 'item']
      .flatMap(entriesOf)
      .filter(({ data }) => !data?.cost && !data?.bundles)
      .map(({ id }) => id);

    expect(unpriced.sort()).toEqual(
      ['arcane-focus', 'druidic-focus', 'holy-symbol', 'spellbook'].map((slug) => `dnd-2024:item:${slug}`),
    );
  });

  it.each([
    ['weapon', ['price', 'unsoldPrice', 'damage', 'versatileDice', 'properties', 'mastery', 'normalRange', 'longRange', 'weight']],
    ['armor', ['price', 'unsoldPrice', 'baseArmorClass', 'armorClassBonus', 'strength', 'weight']],
    ['tool', ['spellcastingFocus', 'price', 'unsoldPrice', 'weight']],
    ['item', ['spellcastingFocus', 'price', 'unsoldPrice', 'weight', 'damage', 'properties', 'versatileDice', 'mastery']],
  ])('has every column of the view of the type %s', (type, facts) => {
    expect(entryViews![type]!.facts!.map(({ id }) => id).sort()).toEqual([...facts].sort());
  });

  it('marks armor that hinders Stealth', () => {
    expect(entryViews!.armor!.badges!.map(({ id }) => id)).toEqual(['stealthDisadvantage']);
  });
});

describe.each(locales)('the order of the SRD in %s', (locale) => {
  const words = captions[locale];
  const equipment = chapter(locale, '07-equipment');

  it('lists the weapons as the table does, with its damage, properties, mastery, and price', () => {
    const groups = groupedRows(tableAfter(equipment, words.weapons).body);
    const rows = groups.flatMap(([, found]) => found);

    expect(listed('weapon', entriesOf('weapon'), locale)).toEqual(
      groups.map(([label, found]) => [label, alphabetical(found.map(([name]) => name!), locale)]),
    );
    expect(rows).toHaveLength(entriesOf('weapon').length);
    for (const [name, damage, properties, mastery, , cost] of rows) {
      const weapon = entryNamed('weapon', locale, name!);
      const [dealt] = flagLabels(weapon, 'damage', locale);
      const named = properties === '—' || properties === '−' ? [] : properties!.replace(/ \([^)]*\)/g, '').split(', ');

      expect(dealt!.startsWith(damage!), `${name}: ${dealt} is not ${damage}`).toBe(true);
      expect(flagLabels(weapon, 'properties', locale).sort(), name).toEqual(named.sort());
      expect(flagLabels(weapon, 'mastery', locale), name).toEqual([mastery]);
      expect(priceText(weapon.data!.cost, locale), name).toBe(cost);
    }
  });

  it('lists the armor as the table does, with its armor class, Strength, Stealth, and price', () => {
    const groups = groupedRows(tableAfter(equipment, words.armor).body);
    const rows = groups.flatMap(([, found]) => found);

    expect(listed('armor', entriesOf('armor'), locale)).toEqual(
      groups.map(([label, found]) => [label, found.map(([name]) => plain(name!))]),
    );
    expect(rows).toHaveLength(entriesOf('armor').length);
    for (const [name, armorClass, strength, stealth, , cost] of rows) {
      const armor = entryNamed('armor', locale, name!);
      const data = armor.data as Record<string, number | boolean | undefined>;

      expect(armorClass!.split(' ')[0], name).toBe(
        data.armorClassBonus === undefined ? `${data.baseArmorClass}` : `+${data.armorClassBonus}`,
      );
      expect(strength!.match(/\d+/)?.[0], name).toBe(data.strength?.toString());
      expect(stealth === words.disadvantage, name).toBe(data.stealthDisadvantage === true);
      expect(priceText(data.cost, locale), name).toBe(cost);
    }
  });

  it('has an entry for every row of the table of adventuring gear, in its order and with its price', () => {
    const rowsWithoutEntry = [words.ammunition];
    const entriesWithoutRow = ['dnd-2024:item:spellbook'];
    const rows = tableAfter(equipment, words.gear)
      .body.map(([name, , cost]) => ({ name: name!.replaceAll('*', ''), cost }))
      .filter(({ name }) => !rowsWithoutEntry.includes(name));
    const [gear] = sectionsOf('item', entriesOf('item'), locale);
    const inTable = gear!.items.filter(({ id, data }) => !data?.base && !entriesWithoutRow.includes(id));

    expect(inTable.map((entry) => nameOf(entry, locale))).toEqual(alphabetical(rows.map(({ name }) => name), locale));
    for (const { name, cost } of rows) {
      const { data } = entryNamed('item', locale, name);
      expect(data?.cost ? priceText(data.cost, locale) : words.varies, name).toBe(cost);
    }
  });

  it('has a variant for every form in the table of a collective item, with its price', () => {
    const items = entriesOf('item');
    const collective = items.filter(({ data }) => data?.varies);
    const formOf = (entry: Entry) => /\(([^)]+)\)/.exec(nameOf(entry, locale))![1]!.toLowerCase();

    expect(collective.map(({ id }) => id)).toEqual(
      ['arcane-focus', 'druidic-focus', 'holy-symbol'].map((slug) => `dnd-2024:item:${slug}`),
    );
    for (const item of collective) {
      const variants = items.filter(({ data }) => data?.base === item.id);
      const [table] = tablesOf(item.id, item.description![locale]!);

      expect(variants, item.id).toHaveLength(table!.body.length);
      for (const [form, , cost] of table!.body) {
        const sold = variants.filter((variant) => form!.toLowerCase().includes(formOf(variant)));
        expect(sold.map(({ data }) => priceText(data!.cost, locale)), form).toEqual([cost]);
      }
    }
  });

  it('prices the variants of an item with a price as the item itself', () => {
    const items = entriesOf('item');
    const variants = items.flatMap((variant) => {
      const base = items.find(({ id }) => id === variant.data?.base);
      return base?.data?.cost ? [{ variant, base }] : [];
    });

    expect(variants.length).toBeGreaterThan(0);
    for (const { variant, base } of variants) {
      expect(variant.data!.cost, variant.id).toEqual(base.data!.cost);
    }
  });

  it('lists the ammunition after the gear, as its table does, with every bundle', () => {
    const [, ammunition] = sectionsOf('item', entriesOf('item'), locale);
    const rows = tableAfter(equipment, words.ammunition).body;
    const idOf = (row: Row) => `dnd-2024:item:${ammunitionRows[locale][row[0]!]}`;

    expect(ammunition!.label).toBe(words.ammunition);
    expect(ammunition!.items.map(({ id }) => id).sort()).toEqual(unique(rows.map(idOf)).sort());
    expect(ammunition!.items.map((entry) => nameOf(entry, locale))).toEqual(
      alphabetical(ammunition!.items.map((entry) => nameOf(entry, locale)), locale),
    );
    for (const row of rows) {
      const [name, count, , , cost] = row;
      const entry = packEntries.find(({ id }) => id === idOf(row))!;
      const bundles = entry.data!.bundles as { count: number; cost: unknown }[];

      expect(
        bundles.map((bundle) => `${bundle.count} ${priceText(bundle.cost, locale)}`),
        name,
      ).toContain(`${count} ${cost}`);
    }
  });

  it('lists the tack and the drawn vehicles of their table after it, and then the poisons', () => {
    const [, , tack, poisons, ...others] = sectionsOf('item', entriesOf('item'), locale);
    const rows = tableAfter(equipment, words.tack).body.filter(([name]) => name !== words.stabling && !name!.startsWith('*'));
    const prices = tack!.items.map(({ data }) => priceText(data!.cost, locale));

    expect(others).toEqual([]);
    expect(tack!.label).toBe(words.tack);
    expect(prices.sort()).toEqual(rows.map((row) => row[2]!).sort());
    expect(poisons!.label).toBe(words.poison);
    expect(poisons!.items.every(({ data }) => data!.poisonType)).toBe(true);
  });

  it('lists the tools under the headings of the chapter and the variants of their sets', () => {
    const headings = (text: string) => [...text.matchAll(/^#### (.+) \([^()]*\)$/gm)].map((found) => plain(found[1]!));
    const variants = (heading: string) =>
      between(equipment, heading, 4)
        .split(words.variants)[1]!
        .split('\n')[0]!
        .split(/\),\s/)
        .map((part) => part.split(/\s\(/)[0]!);
    const lowercase = (names: readonly string[]) => names.map((name) => name.toLowerCase());
    const [artisan, other, gaming, instruments] = listed('tool', entriesOf('tool'), locale);
    const sets = [words.gamingSet, words.instrument].map((heading) => heading.slice(5).trim());

    expect(artisan![1]).toEqual(alphabetical(headings(between(equipment, words.artisan, 3)), locale));
    expect(other![1]).toEqual(
      alphabetical(headings(between(equipment, words.other, 3)), locale).filter((name) => !sets.includes(name)),
    );
    expect(lowercase(gaming![1])).toEqual(lowercase(alphabetical(variants(words.gamingSet), locale)));
    expect(lowercase(instruments![1])).toEqual(lowercase(alphabetical(variants(words.instrument), locale)));
    expect([artisan, other, gaming, instruments].map((section) => section![0])).toEqual([
      plain(words.artisan.slice(4).trim()),
      plain(words.other.slice(4).trim()),
      ...sets,
    ]);
    expect(listed('tool', entriesOf('tool'), locale)).toHaveLength(4);
  });

  it('prices the tools as their headings and the variants of the sets do', () => {
    const headings = [words.artisan, words.other].flatMap((section) => [
      ...between(equipment, section, 3).matchAll(/^#### (.+) \(([^()]*)\)$/gm),
    ]);
    const priced = headings.filter(([, , price]) => /^\d/.test(price!)).map(([, name, price]) => [name!, price!]);
    const variants = [words.gamingSet, words.instrument].flatMap((heading) =>
      [...between(equipment, heading, 4).split(words.variants)[1]!.split('\n')[0]!.matchAll(/([^,()]+)\s\((\d+\s\p{Lu}+)/gu)]
        .map(([, name, price]) => [name!.trim(), price!]),
    );
    const tools = entriesOf('tool');

    expect(priced.length + variants.length).toBe(tools.length);
    for (const [name, price] of [...priced, ...variants]) {
      const tool = tools.find((entry) => nameOf(entry, locale).toLowerCase() === plain(name!).toLowerCase());

      expect(tool?.data?.cost && priceText(tool.data.cost, locale), name).toBe(price!.replace(/\s/g, ' '));
    }
  });

  it('lists the languages as the two tables do, with Common first', () => {
    const creation = chapter(locale, '03-character-creation');
    const standard = tableAfter(creation, words.standard).body.map(([, name]) => name!);
    const rows = tableAfter(creation, words.rare).body;
    const rare = [0, 1].flatMap((column) => rows.map((row) => row[column]!.replace(/\*$/, '')).filter(Boolean));
    const [first, ...others] = standard;

    expect(listed('language', entriesOf('language'), locale)).toEqual([
      [words.standard, [plain(first!), ...alphabetical(others, locale)]],
      [words.rare, alphabetical(rare, locale)],
    ]);
  });

  it('lists the feats under the headings of their categories', () => {
    const feats = chapter(locale, '06-feats');
    const found = listed('feat', entriesOf('feat'), locale);
    const chapterNames = words.feats.map((heading) => {
      const part = between(feats, `### ${heading}\n`, 3);
      const named = [...part.matchAll(/^#### (.+)$|\{\{entry ([^}]+)\}\}/gm)];
      return unique(
        named.map(([, name, id]) => plain(name ?? packEntries.find((entry) => entry.id === id)!.name[locale]!)),
      );
    });

    expect(found.map(([label]) => label)).toEqual(words.feats);
    expect(found.map(([, names]) => unique(names.map((name) => name.replace(/ \(.*\)$/, ''))))).toEqual(
      chapterNames.map((names) => alphabetical(names, locale)),
    );
  });

  it('lists the spells of every class list by level and then by name, as its tables do', () => {
    const classes = chapter(locale, '04-classes');
    const lists = [...classes.matchAll(words.cantrips), ...classes.matchAll(words.spells)].map((found) => ({
      level: Number(found[1] ?? 0),
      names: tablesOf(found[0], classes.slice(found.index))[0]!.body.map(([name]) => plain(name!)),
    }));
    const labels = entryViews!.spell!.groups!.map(({ label }) => label[locale]!);

    expect(lists.length).toBeGreaterThan(40);
    for (const { level, names } of lists) {
      const spells = names.map((name) => entryNamed('spell', locale, name));

      expect(listed('spell', spells, locale), names.join()).toEqual([
        [labels[level], alphabetical(spells.map((spell) => nameOf(spell, locale)), locale)],
      ]);
      expect(spells.map((spell) => (spell.data as { level: number }).level)).toEqual(spells.map(() => level));
    }
    expect(listed('spell', entriesOf('spell'), locale).map(([label]) => label)).toEqual(labels);
  });

  it('groups the magic items by the categories of the table', () => {
    const rule = packEntries.find(({ id }) => id === 'dnd-2024:rule:magic-item-category')!;
    const [table] = tablesOf('categories', rule.description![locale]!);
    const categories = table!.body.map(([category]) => category!);
    const labels = listed('magic-item', entriesOf('magic-item'), locale).map(([label]) => label);
    const stem = (word: string) => word.normalize('NFD').replace(/\u0308/g, '').toLowerCase().slice(0, 3);
    const matching = labels.map((label) => categories.findIndex((category) => stem(category) === stem(label)));

    expect(labels).toHaveLength(categories.length);
    expect([...matching].sort((left, right) => left - right)).toEqual(categories.map((_, index) => index));
    if (locale === 'en') {
      expect(matching).toEqual(categories.map((_, index) => index));
    }
  });
});
