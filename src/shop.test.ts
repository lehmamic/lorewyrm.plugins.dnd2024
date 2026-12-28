import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type CharacterEntry,
  type Entry,
  entrySections,
  type Inventory,
  type PluginPack,
  type Shop,
  shopAccount,
  shopErrors,
  shopOffers,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { pack, packEntries } from './test/pack';
import { options } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const host = testHost();
const find = (entry: string) => host.entries.get<Entry>(entry);

function adventurer(
  classOption: 'a' | 'b' | 'c',
  backgroundOption: 'a' | 'b',
  ...owned: CharacterEntry[]
): CharacterDraft {
  return fighter({
    entries: [{ id: id('class:fighter') }, { id: id('background:soldier') }, ...owned],
    choices: {
      [id('class:fighter#equipment')]: { options: [classOption] },
      [id('background:soldier#equipment')]: { options: [backgroundOption] },
    },
  });
}

const bought = (slug: string, quantity?: number, bundle?: number): CharacterEntry => ({
  id: id(slug),
  as: 'purchased',
  ...(quantity === undefined ? {} : { quantity }),
  ...(bundle === undefined ? {} : { bundle }),
});

function shopOf(character: CharacterDraft, workflow = 'create'): Shop {
  const request: StepRequest = { workflow, step: 'equipment', character };
  return options(request, host).shop!;
}

const derived = (character: CharacterDraft) => deriveStats(character, host);

function rowOf(character: CharacterDraft, slug: string) {
  const inventory = derived(character).inventory as Inventory;
  return Object.values(inventory).find((item) => 'entry' in item && item.entry === id(slug));
}

function purseOf(character: CharacterDraft) {
  const { platinum, gold, electrum, silver, copper } = derived(character).values;
  return { platinum, gold, electrum, silver, copper };
}

const offersOf = (slug: string) =>
  shopOffers(shopOf(adventurer('c', 'b')), find(id(slug))!).map(({ bundle, price }) => [bundle, price]);

describe('the shop of the equipment step', () => {
  it.each(['create', 'change-choices'])('is offered in the workflow %s with the money of both packages', (workflow) => {
    expect(shopOf(adventurer('a', 'b'), workflow).budget).toEqual([
      { currency: 'gp', amount: 4 },
      { currency: 'gp', amount: 50 },
    ]);
    expect(shopAccount(shopOf(adventurer('c', 'a'), workflow), adventurer('c', 'a'), find).budget).toBe(16900);
  });

  it('gives change in coins that divide each other, named as the prices are', () => {
    const shop = shopOf(adventurer('c', 'b'));
    const price = (pack as PluginPack).entryViews!.weapon!.facts!.find(({ id: fact }) => fact === 'price')!;

    expect(shopErrors(shop)).toEqual([]);
    expect(shop.currencies.map(({ key, label }) => ({ key, label }))).toEqual(price.currencies);
  });

  it.each(['create', 'change-choices'])('offers no item for free next to it in the workflow %s', (workflow) => {
    const request: StepRequest = { workflow, step: 'equipment', character: adventurer('c', 'b') };

    expect(options(request, host).entries).toEqual([]);
  });

  it('sells ammunition by the bundle, bullets of both kinds', () => {
    expect(offersOf('item:arrow')).toEqual([[20, { amount: 1, currency: 'gp' }]]);
    expect(offersOf('item:bullet')).toEqual([
      [10, { amount: 3, currency: 'gp' }],
      [20, { amount: 4, currency: 'cp' }],
    ]);
  });

  it('sells the equipment of the chapter, and no magic item or anything without a price', () => {
    expect(offersOf('weapon:longsword')).toEqual([[undefined, { amount: 15, currency: 'gp' }]]);
    expect(offersOf('armor:plate')).toEqual([[undefined, { amount: 1500, currency: 'gp' }]]);
    expect(offersOf('tool:lute')).toEqual([[undefined, { amount: 35, currency: 'gp' }]]);
    expect(offersOf('item:rope')).toEqual([[undefined, { amount: 1, currency: 'gp' }]]);
    expect(offersOf('item:holy-symbol-amulet')).toEqual([[undefined, { amount: 5, currency: 'gp' }]]);
    expect(offersOf('item:spell-scroll-level-1')).toEqual([[undefined, { amount: 50, currency: 'gp' }]]);
    expect(offersOf('item:spellbook')).toEqual([]);
    expect(offersOf('item:arcane-focus')).toEqual([]);

    expect(offersOf('item:poison-basic')).toEqual([[undefined, { amount: 100, currency: 'gp' }]]);
    expect(offersOf('item:cart')).toEqual([[undefined, { amount: 15, currency: 'gp' }]]);

    const shop = shopOf(adventurer('c', 'b'));
    const sold = packEntries.filter((entry) => shopOffers(shop, entry).length > 0);

    expect([...new Set(sold.map(({ type }) => type))].sort()).toEqual(['armor', 'item', 'tool', 'weapon']);
  });

  it('sells no poison whose purchase the game master decides on', () => {
    const shop = shopOf(adventurer('c', 'b'));
    const poisons = packEntries.filter(({ data }) => data?.poisonType);

    expect(poisons).toHaveLength(14);
    expect(poisons.filter((entry) => shopOffers(shop, entry).length > 0).map(({ id }) => id)).toEqual([]);
  });
});

describe('the purse after a purchase', () => {
  const shopping = adventurer(
    'c',
    'b',
    bought('weapon:longsword'),
    bought('item:arrow', 40, 20),
    bought('item:bullet', 20, 20),
  );

  it('holds the money of the packages while nothing is bought', () => {
    expect(purseOf(adventurer('c', 'b'))).toEqual({ platinum: 0, gold: 205, electrum: 0, silver: 0, copper: 0 });
  });

  it.each([
    adventurer('a', 'a'),
    adventurer('b', 'b', bought('armor:shield')),
    adventurer('c', 'b', bought('item:explorers-pack')),
  ])('holds what the shop of the step has left without a saved inventory', (character) => {
    const { platinum, gold, electrum, silver, copper } = purseOf(character);
    const held = platinum! * 1000 + gold! * 100 + electrum! * 50 + silver! * 10 + copper!;

    expect(held).toBe(shopAccount(shopOf(character), character, find).left);
  });

  it('counts the coins of an item that only the inventory brings', () => {
    const hoard: Entry = {
      id: 'dnd-2024:magic-item:invented-hoard',
      type: 'magic-item',
      name: { en: 'Invented Hoard' },
      grants: [{ type: 'currency', currency: 'gp', amount: 500 }],
    };
    const character = {
      ...adventurer('c', 'b'),
      play: { inventory: { hoard: { entry: hoard.id, quantity: 1, equipped: true } } },
    };

    expect(deriveStats(character, testHost({ extra: [hoard] })).values.gold).toBe(705);
  });

  it('takes the price and gives the change in smaller coins', () => {
    expect(purseOf(shopping)).toEqual({ platinum: 0, gold: 187, electrum: 1, silver: 4, copper: 6 });
  });
});

describe('the inventory with purchases', () => {
  it('adds them to the items of the packages, each piece once', () => {
    const character = adventurer('a', 'a', bought('weapon:javelin', 2), bought('item:arrow', 40, 20));

    expect(rowOf(character, 'weapon:javelin')).toMatchObject({ quantity: 10, equipped: true });
    expect(rowOf(character, 'item:arrow')).toMatchObject({ quantity: 60 });
  });

  it('adds up the two kinds of bullets', () => {
    const character = adventurer('c', 'b', bought('item:bullet', 10, 10), bought('item:bullet', 40, 20));

    expect(rowOf(character, 'item:bullet')).toMatchObject({ quantity: 50 });
  });

  it('holds what a bought pack contains', () => {
    const character = adventurer('c', 'b', bought('item:explorers-pack'));

    expect(rowOf(character, 'item:explorers-pack')).toBeUndefined();
    expect(rowOf(character, 'item:torch')).toMatchObject({ quantity: 10 });
  });

  it('wears bought armor and a bought shield instead of those of a package', () => {
    const character = adventurer('a', 'b', bought('armor:leather'), bought('armor:shield'));

    expect(rowOf(character, 'armor:leather')).toMatchObject({ equipped: true });
    expect(rowOf(character, 'armor:chain-mail')).toMatchObject({ quantity: 1, equipped: false });
    expect(derived(character).values.armorClass).toBe(11 + 2 + 2);
  });

  it('keeps the armor that a character equipped before over a bought one, and counts both pieces', () => {
    const character = adventurer(
      'a',
      'b',
      { id: id('armor:leather'), as: 'equipped' },
      bought('armor:leather'),
      bought('armor:chain-shirt'),
    );

    expect(rowOf(character, 'armor:leather')).toMatchObject({ quantity: 2, equipped: true });
    expect(rowOf(character, 'armor:chain-shirt')).toMatchObject({ equipped: false });
  });

  it('gives no proficiency and lists no bought item as a feature of the character', () => {
    const character = adventurer('c', 'b', bought('tool:thieves-tools'), bought('weapon:longsword'));
    const listed = derived(character).entries!.map((entry) => entry.id);

    expect(rowOf(character, 'tool:thieves-tools')).toMatchObject({ quantity: 1 });
    expect(rowOf(character, 'weapon:longsword')).toMatchObject({ equipped: true });
    expect(listed).not.toContain(id('tool:thieves-tools'));
    expect(listed).not.toContain(id('weapon:longsword'));
  });

  it('leaves a saved inventory as it is, and still takes the money of a purchase', () => {
    const character = { ...adventurer('c', 'b', bought('weapon:longsword')), play: { inventory: {} } };

    expect(rowOf(character, 'weapon:longsword')).toBeUndefined();
    expect(purseOf(character)).toEqual({ platinum: 0, gold: 190, electrum: 0, silver: 0, copper: 0 });
  });
});

describe('the entries of a content pack', () => {
  const invented: Entry[] = [
    {
      id: 'dnd-2024:armor:invented-bark',
      type: 'armor',
      name: { en: 'Zebra Bark' },
      tags: ['medium'],
      data: { category: 'medium', baseArmorClass: 13, cost: { amount: 20, currency: 'gp' } },
    },
    {
      id: 'dnd-2024:weapon:invented-thorn',
      type: 'weapon',
      name: { en: 'Aaa Thorn' },
      tags: ['martial', 'ranged'],
      data: { cost: { amount: 7, currency: 'sp' } },
    },
  ];

  const listed = (type: string) =>
    entrySections(
      [...packEntries, ...invented].filter((entry) => entry.type === type),
      {
        entryOf: (entry) => entry,
        types: [type],
        views: (pack as PluginPack).entryViews,
        compareNames: (left, right) => left.name.en!.localeCompare(right.name.en!),
      },
    ).map((section) => ({
      group: section.kind === 'group' ? section.group.id : section.kind,
      names: section.items.map((entry) => entry.name.en),
    }));

  it('stand in the group of their tags, armor between the others by its values', () => {
    expect(listed('armor')[1]).toEqual({
      group: 'medium',
      names: ['Hide Armor', 'Zebra Bark', 'Chain Shirt', 'Scale Mail', 'Breastplate', 'Half Plate Armor'],
    });
    expect(listed('weapon')[3]!.group).toBe('martial-ranged');
    expect(listed('weapon')[3]!.names[0]).toBe('Aaa Thorn');
  });

  it('are sold for their price', () => {
    const shop = shopOf(adventurer('c', 'b'));

    expect(invented.map((entry) => shopOffers(shop, entry).map(({ worth }) => worth))).toEqual([[2000], [70]]);
  });
});
