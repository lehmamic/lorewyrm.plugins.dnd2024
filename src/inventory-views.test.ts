import { describe, expect, it } from 'vitest';

import { type Entry, type EntryView, type EntryViewFact, groupOf, type PluginPack } from '@lorewyrm/plugin-api';

import { weaponMasteries, weaponProperties } from './option-texts';
import { pack, packEntries } from './test/pack';

const types = ['armor', 'weapon', 'item', 'tool', 'magic-item'] as const;
const knownFormats = [undefined, 'signed', 'flags', 'price'];

const { entryViews, rarity } = pack as PluginPack;
const viewOf = (type: string): EntryView => entryViews![type]!;
const entriesOf = (type: string) => packEntries.filter((entry) => entry.type === type);
const items = types.flatMap(entriesOf);

const valueAt = (entry: Entry, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], entry.data);

const factsOf = (type: string, id: string): EntryViewFact | undefined =>
  viewOf(type).facts?.find((fact) => fact.id === id);

const keysAt = (type: string, path: string) => [
  ...new Set(entriesOf(type).flatMap((entry) => Object.keys((valueAt(entry, path) as object | undefined) ?? {}))),
];

const labelsOf = (flags: EntryViewFact['flags']) => Object.fromEntries((flags ?? []).map((f) => [f.key, f.label]));

describe('the views of the inventory', () => {
  it.each(types)('give every %s of the SRD a kind, which the app shows only with data', (type) => {
    const without = entriesOf(type).filter((entry) => !entry.data || !groupOf(viewOf(type), entry));

    expect(entriesOf(type).length).toBeGreaterThan(0);
    expect(without.map((entry) => entry.id)).toEqual([]);
  });

  it('show a price exactly for the entries with a cost', () => {
    for (const entry of items) {
      const fact = factsOf(entry.type, 'price')!;
      const cost = valueAt(entry, fact.path) as { amount: number; currency: string } | undefined;

      expect(fact.format).toBe('price');
      expect(cost, entry.id).toEqual(entry.data?.cost);
      if (cost) expect(fact.currencies!.map((currency) => currency.key), entry.id).toContain(cost.currency);
    }
  });

  it('have a price for the variants of the focuses, the holy symbol, and the book', () => {
    const variants = entriesOf('item').filter((entry) => entry.data?.base);

    expect(variants).toHaveLength(14);
    expect(variants.filter((entry) => !entry.data?.cost)).toEqual([]);
  });

  it.each([
    ['weapon', 'display.damage'],
    ['weapon', 'display.properties'],
    ['weapon', 'display.mastery'],
    ['magic-item', 'display.rarities'],
    ['magic-item', 'attunementBy'],
  ])('have a label for every key of %s at %s', (type, path) => {
    const fact = viewOf(type).facts!.find((candidate) => candidate.path === path)!;
    const used = keysAt(type, path);

    expect(used.length).toBeGreaterThan(0);
    expect(Object.keys(labelsOf(fact.flags))).toEqual(expect.arrayContaining(used));
  });

  it('name the weight alike with its unit, so that the app can add it up and convert it', () => {
    const weights = types.map((type) => factsOf(type, 'weight'));
    const [first] = weights;

    expect(first).toEqual({ id: 'weight', label: { en: 'Weight (lb.)', de: 'Gewicht (Pfund)' }, path: 'weight' });
    expect(weights).toEqual(types.map(() => first));
  });

  it('compare the carried weight with the carrying capacity', () => {
    const fields = (pack as PluginPack).sheet!.sections.flatMap((section) => section.fields ?? []);

    expect(fields.find(({ widget }) => widget === 'inventory')).toMatchObject({ max: 'values.carryingCapacity' });
  });

  it('name every class and spellcasters as prerequisites of attunement', () => {
    const keys = Object.keys(labelsOf(factsOf('magic-item', 'attunementBy')!.flags));

    expect(keys).toEqual(expect.arrayContaining([...entriesOf('class').map(({ id }) => id), 'spellcaster']));
  });

  it('name the properties and masteries as the rest of the plugin does', () => {
    expect(labelsOf(factsOf('weapon', 'properties')!.flags)).toEqual(weaponProperties);
    expect(labelsOf(factsOf('weapon', 'mastery')!.flags)).toEqual(weaponMasteries);
  });

  it('write the damage as the texts of the weapons do', () => {
    const labels = labelsOf(factsOf('weapon', 'damage')!.flags);

    for (const weapon of entriesOf('weapon')) {
      const [key] = Object.keys(valueAt(weapon, 'display.damage') as object);
      const written = { en: /\*\*Damage:\*\* (.+)/, de: /\*\*Schaden:\*\* (.+)/ };

      expect(labels[key!], weapon.id).toEqual({
        en: written.en.exec(weapon.description!.en)![1],
        de: written.de.exec(weapon.description!.de!)![1],
      });
    }
  });

  it('name the rarities as the badge of the app does', () => {
    const names = Object.fromEntries(Object.entries(rarity!.values).map(([key, value]) => [key, value.name]));

    expect(labelsOf(factsOf('magic-item', 'rarities')!.flags)).toMatchObject(names);
  });

  it('write the die of the two-handed damage as each language does', () => {
    const versatile = entriesOf('weapon').filter((entry) => entry.data?.versatileDice);
    const fact = factsOf('weapon', 'versatileDice')!;
    const labels = labelsOf(fact.flags);
    const shown = (entry: Entry) => Object.keys((valueAt(entry, fact.path) ?? {}) as object).map((key) => labels[key]);

    expect(versatile.length).toBeGreaterThan(0);
    for (const entry of versatile) {
      const dice = entry.data!.versatileDice as string;

      expect(shown(entry), entry.id).toEqual([{ en: dice, de: dice.replace('d', 'W') }]);
    }
  });

  it('show the values of an armor and of a weapon only where the entry has them', () => {
    const shown = (id: string) => {
      const entry = packEntries.find((candidate) => candidate.id === id)!;
      const { facts = [], badges = [] } = viewOf(entry.type);
      return [...facts, ...badges].filter((part) => valueAt(entry, part.path) !== undefined).map((part) => part.id);
    };

    expect(shown('dnd-2024:armor:shield')).toEqual(['price', 'weight', 'armorClassBonus']);
    expect(shown('dnd-2024:armor:leather')).toEqual(['price', 'weight', 'baseArmorClass']);
    expect(shown('dnd-2024:armor:plate')).toEqual([
      'price',
      'weight',
      'baseArmorClass',
      'strength',
      'stealthDisadvantage',
    ]);
    expect(shown('dnd-2024:weapon:longsword')).toEqual([
      'price',
      'weight',
      'damage',
      'properties',
      'versatileDice',
      'mastery',
    ]);
    expect(shown('dnd-2024:weapon:longbow')).toEqual([
      'price',
      'weight',
      'damage',
      'properties',
      'normalRange',
      'longRange',
      'mastery',
    ]);
    expect(shown('dnd-2024:magic-item:longsword-1')).toEqual([
      'price',
      'weight',
      'bonus',
      'damage',
      'properties',
      'versatileDice',
      'mastery',
      'attunement',
    ]);
    expect(shown('dnd-2024:magic-item:plate-1')).toEqual([
      'price',
      'weight',
      'baseArmorClass',
      'strength',
      'attunement',
      'stealthDisadvantage',
    ]);
    expect(shown('dnd-2024:magic-item:shield-1')).toEqual(['price', 'weight', 'armorClassBonus', 'attunement']);
    expect(shown('dnd-2024:magic-item:arrow-1')).toEqual(['weight', 'bonus', 'attunement']);
  });

  it('use only paths and formats that the app can show', () => {
    for (const type of types) {
      for (const fact of viewOf(type).facts ?? []) {
        expect(knownFormats, `${type} ${fact.id}`).toContain(fact.format);
        for (const entry of entriesOf(type)) {
          const value = valueAt(entry, fact.path);
          if (value === undefined) continue;
          const kind = fact.format === 'flags' || fact.format === 'price' ? 'object' : ['number', 'string'];
          expect([kind].flat(), `${entry.id} ${fact.path}`).toContain(Array.isArray(value) ? 'list' : typeof value);
        }
      }
    }
  });
});
