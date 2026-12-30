import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type CraftingRecipe,
  craftingErrors,
  craftingPurse,
  daysLeft,
  type Entry,
  matchesFilter,
  payment,
} from '@lorewyrm/plugin-api';
import apiSchema from '@lorewyrm/plugin-api/schema/v1.json' with { type: 'json' };

import plugin from './system';
import { tablesOf } from './test/book-tables';
import { fighter, testHost, wizard } from './test/characters';
import { pack, packEntries } from './test/pack';

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(apiSchema, 'api');
const isAnswer = ajv.getSchema('api#/$defs/CraftingRecipes')!;

const id = (local: string) => `dnd-2024:${local}`;
const gp = (amount: number) => ({ amount, currency: 'gold' });
const sp = (amount: number) => ({ amount, currency: 'silver' });
const cp = (amount: number) => ({ amount, currency: 'copper' });

type Request = { character?: CharacterDraft; extra?: Entry[]; locale?: string };

function recipes(ids: string[], { character = fighter(), extra, locale }: Request = {}) {
  const found = plugin.crafting!({ character, entries: ids }, testHost({ extra, locale }));
  isAnswer(found);
  expect(isAnswer.errors ?? []).toEqual([]);
  return found;
}

const recipe = (local: string, request?: Request): CraftingRecipe => recipes([id(local)], request)[id(local)]!;
const requirements = (local: string, request?: Request) =>
  recipe(local, request).requirements!.map(({ text, met }) => `${met ? 'met' : 'missing'}: ${text}`);
const terms = (local: string) => {
  const { cost, days, quantity = 1 } = recipe(local);
  return [cost, days, quantity];
};

function crafter({ proficient = [], held = [], prepared = [] }: Record<string, string[]>, base = fighter()): CharacterDraft {
  return {
    ...base,
    entries: [
      ...base.entries,
      ...proficient.map((local) => ({ id: id(local), as: 'proficiency' })),
      ...prepared.map((local) => ({ id: id(`spell:${local}`), as: 'prepared' })),
    ],
    play: { inventory: Object.fromEntries(held.map((local, index) => [`row-${index}`, { entry: id(local), quantity: 1 }])) },
  };
}

const chapter = (file: string) => readFileSync(join(import.meta.dirname, `../srd/book/en/${file}.md`), 'utf8');
const tableWith = (file: string, ...head: string[]) =>
  tablesOf(file, chapter(file)).find((table) => head.every((cell, index) => table.head[index] === cell))!.body;
const numberIn = (text: string) => Number(text.replace(/[^\d]/g, ''));

const craftable = packEntries.filter((entry) => matchesFilter(entry, pack.crafting!.entries));
const magicItems = packEntries.filter(({ type }) => type === 'magic-item');

describe('the crafting of nonmagical items', () => {
  it('needs 750 GP for the 1,500 GP of Plate Armor', () => {
    expect(terms('armor:plate')).toEqual([gp(750), 150, 1]);
  });

  it('takes 5 days for a Heavy Crossbow of 50 GP', () => {
    expect(terms('weapon:heavy-crossbow')).toEqual([gp(25), 5, 1]);
  });

  it.each([
    ['item:component-pouch', sp(125), 3],
    ['item:rope', sp(5), 1],
    ['item:bucket', cp(2), 1],
    ['item:candle', gp(0), 1],
    ['item:chest', sp(25), 1],
    ['weapon:longsword', sp(75), 2],
  ])('rounds the material of %s down and its days up', (local, cost, days) => {
    expect(terms(local)).toEqual([cost, days, 1]);
  });

  it('makes a bundle of ammunition and names the other one', () => {
    expect(terms('item:arrow')).toEqual([sp(5), 1, 20]);
    expect(terms('item:bullet')).toEqual([sp(15), 1, 10]);
    expect(recipe('item:bullet').note).toContain(
      'This is for 10 pieces (Firearm). 20 pieces (Sling) cost 2 CP and take 1 day.',
    );
  });

  it('says that the GM decides on the material', () => {
    expect(recipe('armor:plate').note).toBe('The GM determines whether the raw materials are available.');
  });

  it('gives no recipe without a price', () => {
    expect(recipes([id('item:spellbook'), id('item:arcane-focus'), id('item:unknown')])).toEqual({});
  });

  const invented = (local: string, data: object): Entry => ({
    id: id(local),
    type: 'item',
    name: { en: 'Invented Item' },
    data: { ...data },
  });

  it('has no recipe for a price in an unknown currency, and still answers for the others', () => {
    const extra = [invented('item:shells', { cost: { amount: 3, currency: 'shells' } }), invented('item:empty', { cost: {} })];

    expect(Object.keys(recipes([id('item:shells'), id('item:empty'), id('armor:plate')], { extra }))).toEqual([id('armor:plate')]);
  });

  it('takes half of a price with a fraction', () => {
    expect(recipe('item:cheap', { extra: [invented('item:cheap', { cost: { amount: 0.5, currency: 'gp' } })] }).cost).toEqual(cp(25));
  });

  it('names bundles without a use, and none next to a rule of its own', () => {
    const cost = { amount: 2, currency: 'gp' };
    const bundles = [{ count: 10, weight: 1, cost }, { count: 20, weight: 1, cost }];
    const extra = [invented('item:pins', { bundles }), invented('item:needles', { bundles, crafting: { cost, days: 1 } })];

    expect(recipe('item:pins', { extra }).note).toContain('This is for 10 pieces. 20 pieces cost 1 GP and take 1 day.');
    expect(recipe('item:needles', { extra })).toMatchObject({ cost: gp(2), days: 1, note: expect.not.stringContaining('pieces') });
  });

  it('reads the price of an entry that the shop does not sell', () => {
    const extra: Entry = {
      id: 'dnd-2024:weapon:invented-hook',
      type: 'weapon',
      name: { en: 'Invented Hook' },
      tags: ['martial', 'melee'],
      data: { unsoldPrice: { amount: 30, currency: 'gp' } },
    };

    expect(recipe('weapon:invented-hook', { extra: [extra] })).toMatchObject({ cost: gp(15), days: 3 });
    expect(requirements('weapon:invented-hook', { extra: [extra] })[0]).toBe('missing: Proficiency with Smith’s Tools');
  });
});

describe('the tool', () => {
  it('needs proficiency and the tool itself', () => {
    const smith = 'tool:smiths-tools';

    expect(requirements('armor:plate')).toEqual([
      'missing: Proficiency with Smith’s Tools',
      'missing: Smith’s Tools in the inventory',
    ]);
    expect(requirements('armor:plate', { character: crafter({ held: [smith] }) })).toEqual([
      'missing: Proficiency with Smith’s Tools',
      'met: Smith’s Tools in the inventory',
    ]);
    expect(requirements('armor:plate', { character: crafter({ proficient: [smith] }) })).toEqual([
      'met: Proficiency with Smith’s Tools',
      'missing: Smith’s Tools in the inventory',
    ]);
    expect(requirements('armor:plate', { character: crafter({ proficient: [smith], held: [smith] }) })).toEqual([
      'met: Proficiency with Smith’s Tools',
      'met: Smith’s Tools in the inventory',
    ]);
  });

  it('has to be one that the character is proficient with, when several fit', () => {
    const character = crafter({ proficient: ['tool:woodcarvers-tools'], held: ['tool:carpenters-tools'] });

    expect(requirements('weapon:club')).toEqual([
      'missing: Proficiency with Carpenter’s Tools or Woodcarver’s Tools',
      'missing: Carpenter’s Tools or Woodcarver’s Tools in the inventory',
    ]);
    expect(requirements('weapon:club', { character })).toEqual([
      'met: Proficiency with Woodcarver’s Tools',
      'missing: Woodcarver’s Tools in the inventory',
    ]);
  });

  it.each(['armor:shield', 'item:holy-water', 'tool:lute', 'item:explorers-pack'])(
    'is up to the GM for %s, which no tool names',
    (local) => {
      expect(requirements(local)).toEqual([
        'met: Proficiency with a tool that the GM determines. The sheet does not check it.',
      ]);
    },
  );

  it('counts a proficiency from an item only while the item is equipped', () => {
    const gloves: Entry = {
      id: id('magic-item:invented-gloves'),
      type: 'magic-item',
      name: { en: 'Invented Gloves' },
      data: { valueRules: [{ kind: 'proficiency', entries: [id('tool:smiths-tools')] }] },
    };
    const wearing = (equipped: boolean) =>
      fighter({ play: { inventory: { gloves: { entry: gloves.id, quantity: 1, equipped } } } });

    expect(requirements('armor:plate', { character: wearing(true), extra: [gloves] })[0]).toMatch(/^met/);
    expect(requirements('armor:plate', { character: wearing(false), extra: [gloves] })[0]).toMatch(/^missing/);
  });

  it('can come from a content pack when the character has it', () => {
    const tool: Entry = {
      id: 'dnd-2024:tool:invented-loom',
      type: 'tool',
      name: { en: 'Invented Loom' },
      data: { crafts: [{ ids: [id('item:holy-water')] }], craftsMagic: ['ring'] },
    };
    const character = crafter({ proficient: ['tool:invented-loom'] });

    expect(requirements('item:holy-water', { character, extra: [tool] })[0]).toBe('met: Proficiency with Invented Loom');
    expect(requirements('magic-item:ring-of-warmth', { character, extra: [tool] })[1]).toBe(
      'met: Proficiency with Invented Loom',
    );
  });
});

describe('the data of the tools', () => {
  const plain = craftable.filter(({ type, data }) => type !== 'magic-item' && (data?.cost || data?.bundles));
  const tools = packEntries.filter(({ type }) => type === 'tool');
  const textOf = ({ description }: Entry) => /\*\*Craft:\*\* (.+)/.exec(description!.en!)?.[1];

  const singular = (name: string) => name.toLowerCase().replaceAll('*', '').replace(/s$/, '');
  const aliasesOf = ({ name, data }: Entry): string[] => {
    const [head, ...rest] = name.en!.replace(/ \(.*\)$/, '').split(', ');
    const uses = (data?.bundles ?? []) as { for?: { en: string } }[];
    return [
      ...(rest.length > 0 ? [`${rest.join(' ')} ${head}`] : [head!]),
      ...uses.flatMap((bundle) => (bundle.for ? [`${bundle.for.en} ${head}`] : [])),
      ...(head!.endsWith(' Armor') ? [head!.replace(' Armor', '')] : []),
    ].map(singular);
  };
  const groups: Record<string, (entry: Entry) => boolean> = {
    'any melee weapon': ({ type, tags }) => type === 'weapon' && tags!.includes('melee'),
    'ranged weapons': ({ type, tags }) => type === 'weapon' && tags!.includes('ranged'),
    'medium armor': ({ type, tags }) => type === 'armor' && tags!.includes('medium'),
    'heavy armor': ({ type, tags }) => type === 'armor' && tags!.includes('heavy'),
  };
  const named = (term: string, among: readonly Entry[]) => {
    const found = among.filter((entry) => aliasesOf(entry).includes(singular(term)));
    expect(found, term).not.toEqual([]);
    return found;
  };
  const namedIn = (text: string) =>
    (text.match(/[^,(]+(?:\([^)]*\))?/g) ?? []).flatMap((part) => {
      const [, term = '', except] = /^\s*([^(]+?)\s*(?:\(except (.+)\))?$/.exec(part)!;
      const group = groups[term.toLowerCase()];
      if (!group) {
        return named(term, plain);
      }
      const members = plain.filter(group);
      const left = (except?.split(/,? and |, /) ?? []).flatMap((name) => named(name, members));
      return members.filter((entry) => !left.includes(entry));
    });

  it('name the same items as their text', () => {
    const makersOf = new Map<string, string[]>();
    for (const tool of tools) {
      for (const entry of new Set(namedIn(textOf(tool) ?? ''))) {
        makersOf.set(entry.id, [...(makersOf.get(entry.id) ?? []), tool.name.en!]);
      }
    }
    const listed = (names: string[]) =>
      names.length > 2 ? `${names.slice(0, -1).join(', ')}, or ${names.at(-1)}` : names.join(' or ');
    const expected = plain.map((entry) => {
      const makers = listed(makersOf.get(entry.id) ?? []);
      const isScroll = entry.data?.scrollLevel !== undefined;
      return [
        entry.id,
        isScroll
          ? `Proficiency in Arcana or with ${makers}`
          : makers
            ? `Proficiency with ${makers}`
            : 'Proficiency with a tool that the GM determines. The sheet does not check it.',
      ];
    });
    const found = recipes(plain.map((entry) => entry.id));

    expect(makersOf.size).toBeGreaterThan(100);
    expect(plain.map((entry) => [entry.id, found[entry.id]!.requirements![0]!.text])).toEqual(expected);
  });

  it('name the categories of the table of the magic item tools', () => {
    const rows = tableWith('11-magic-items', 'Item Category', 'Required Tool').map(([category, text]) => [
      category!.toLowerCase().replace(' ', '-'),
      tools.filter(({ name }) => text!.includes(name.en!)).map((tool) => tool.id),
    ]);

    expect(rows).toHaveLength(9);
    for (const [category, expected] of rows) {
      const makers = tools.filter(({ data }) => (data?.craftsMagic as string[] | undefined)?.includes(category as string));
      expect([category, makers.map((tool) => tool.id)]).toEqual([category, expected]);
    }
  });
});

describe('a Potion of Healing', () => {
  it.each(['item:potion-of-healing', 'magic-item:potions-of-healing-standard'])('is brewed as %s', (local) => {
    expect(terms(local)).toEqual([gp(25), 1, 1]);
    expect(requirements(local)).toEqual([
      'missing: Proficiency with Herbalism Kit',
      'missing: Herbalism Kit in the inventory',
    ]);
    expect(recipe(local).helpers).toBeUndefined();
  });

  it('of a higher rarity is a magic item', () => {
    expect(terms('magic-item:potions-of-healing-greater')).toEqual([gp(100), 5, 1]);
    expect(requirements('magic-item:potions-of-healing-greater')[0]).toBe('missing: Proficiency in Arcana');
  });
});

describe('a Spell Scroll', () => {
  it('costs what the table says for every level', () => {
    const rows = tableWith('07-equipment', 'Spell Level', 'Time', 'Cost');

    expect(rows).toHaveLength(10);
    rows.forEach(([level, time, cost], index) => {
      const slug = index === 0 ? 'cantrip' : `level-${level}`;
      expect(terms(`magic-item:spell-scroll-${slug}`)).toEqual([gp(numberIn(cost!)), numberIn(time!), 1]);
    });
    expect(terms('item:spell-scroll-cantrip')).toEqual([gp(15), 1, 1]);
    expect(terms('item:spell-scroll-level-1')).toEqual([gp(25), 1, 1]);
  });

  const scroll = 'magic-item:spell-scroll-level-3';

  it('needs Arcana or the supplies, and a prepared spell of the level', () => {
    expect(requirements(scroll)).toEqual([
      'missing: Proficiency in Arcana or with Calligrapher’s Supplies',
      'missing: A prepared level 3 spell',
    ]);
    expect(
      requirements(scroll, { character: crafter({ proficient: ['skill:arcana'], prepared: ['fireball', 'fly', 'web'] }) }),
    ).toEqual(['met: Proficiency in Arcana or with Calligrapher’s Supplies', 'met: A prepared level 3 spell: Fireball, Fly']);
    expect(requirements(scroll, { character: crafter({ proficient: ['tool:calligraphers-supplies'] }) })[0]).toMatch(/^met/);
  });

  it.each([
    ['cantrip', 'fire-bolt', 'magic-item:spell-scroll-cantrip', 'met: A cantrip: Fire Bolt'],
    ['always-prepared', 'fireball', scroll, 'met: A prepared level 3 spell: Fireball'],
  ])('counts a spell with the role %s', (as, spell, local, expected) => {
    const character = wizard();
    const entries = [...character.entries, { id: id(`spell:${spell}`), as }];

    expect(requirements(local, { character: { ...character, entries } })[1]).toBe(expected);
  });

  it('does not count a spell that is only in the spellbook', () => {
    const character = wizard();
    const inBook = { ...character, entries: [...character.entries, { id: id('spell:fireball'), as: 'spellbook' }] };

    expect(requirements(scroll, { character: inBook })[1]).toBe('missing: A prepared level 3 spell');
  });

  it('is scribed alone', () => {
    expect(recipe(scroll).helpers).toBeUndefined();
  });
});

describe('the crafting of magic items', () => {
  const rarities = tableWith('11-magic-items', 'Item Rarity', 'Time*', 'Cost*');

  it('costs what the table says for the rarity', () => {
    expect(rarities).toHaveLength(5);
    rarities.forEach(([rarity, time, cost], index) => {
      const slug = rarity!.toLowerCase().replace(' ', '-');
      const extra: Entry = {
        id: `dnd-2024:magic-item:invented-${index}`,
        type: 'magic-item',
        name: { en: `Invented Ring ${index}` },
        data: { category: 'ring', rarity: slug },
      };
      expect(recipe(`magic-item:invented-${index}`, { extra: [extra] })).toMatchObject({
        cost: gp(numberIn(cost!)),
        days: numberIn(time!),
      });
    });
  });

  it('needs 3,500 GP for +1 Plate Armor, or 2,000 GP and the armor', () => {
    expect(terms('magic-item:plate-1')).toEqual([gp(3500), 50, 1]);
    expect(recipe('magic-item:plate-1').note).toContain(
      'The cost includes 1,500 GP for Plate Armor. If you craft that item yourself, you pay 2,000 GP here.',
    );
  });

  it.each([
    ['magic-item:club-1', sp(2001)],
    ['magic-item:staff-of-power', sp(200002)],
    ['magic-item:robe-of-stars', gp(20001)],
    ['magic-item:lantern-of-revealing', gp(205)],
    ['magic-item:tome-of-understanding', gp(20025)],
    ['magic-item:manual-of-golems', gp(10025)],
  ])('adds the whole price of the item that %s is based on', (local, cost) => {
    expect(recipe(local).cost).toEqual(cost);
  });

  it.each([
    ['magic-item:potion-of-climbing', gp(25), 2, 1],
    ['magic-item:potion-of-flying', gp(10000), 62, 1],
    ['magic-item:dust-of-disappearance', gp(100), 5, 1],
    ['magic-item:quaals-feather-token-bird', gp(1000), 25, 1],
    ['magic-item:arrow-1', sp(1005), 5, 10],
    ['magic-item:needle-3', sp(100002), 62, 10],
    ['magic-item:ammunition-of-slaying-dragons', gp(10000), 62, 1],
  ])('halves cost and time of the consumable %s', (local, cost, days, quantity) => {
    expect(terms(local)).toEqual([cost, days, quantity]);
  });

  it.each([
    ['ring-of-warmth', 'Jeweler’s Tools'],
    ['immovable-rod', 'Woodcarver’s Tools'],
    ['staff-of-the-python', 'Woodcarver’s Tools'],
    ['wand-of-secrets', 'Woodcarver’s Tools'],
    ['potion-of-climbing', 'Alchemist’s Supplies or Herbalism Kit'],
    ['boots-of-speed', 'Tinker’s Tools'],
    ['rope-of-climbing', 'Tinker’s Tools or Weaver’s Tools'],
    ['plate-1', 'Smith’s Tools'],
    ['leather-2', 'Leatherworker’s Tools'],
    ['padded-1', 'Weaver’s Tools'],
    ['longbow-1', 'Woodcarver’s Tools'],
    ['whip-1', 'Leatherworker’s Tools'],
    ['club-1', 'Woodcarver’s Tools'],
    ['arrow-1', 'Woodcarver’s Tools'],
  ])('needs Arcana and the tool of the category for %s', (slug, tool) => {
    expect(requirements(`magic-item:${slug}`)).toEqual([
      'missing: Proficiency in Arcana',
      `missing: Proficiency with ${tool}`,
      `missing: ${tool} in the inventory`,
    ]);
  });

  it.each(['shield-1', 'musket-1'])('leaves the tool of %s to the GM, because no tool of the table makes it', (slug) => {
    expect(requirements(`magic-item:${slug}`)[1]).toBe(
      'met: Proficiency with a tool that the GM determines. The sheet does not check it.',
    );
  });

  it('needs half for a Candle of Invocation, the candle itself, a tool that makes candles, and Gate', () => {
    const found = recipe('magic-item:candle-of-invocation');
    const character = crafter({ proficient: ['tool:herbalism-kit'], held: ['tool:herbalism-kit'], prepared: ['gate'] });

    expect([found.cost, found.days]).toEqual([cp(1_000_001), 62]);
    expect(found.note).toContain('The cost includes 1 CP for Candle.');
    expect(requirements('magic-item:candle-of-invocation', { character })).toEqual([
      'missing: Proficiency in Arcana',
      'met: Proficiency with Herbalism Kit',
      'met: Herbalism Kit in the inventory',
      'met: Gate prepared',
    ]);
  });

  it.each([
    ['horn-of-blasting', gp(2_003), 50],
    ['iron-flask', cp(10_000_002), 250],
  ])('adds the price of the item that %s is', (slug, cost, days) => {
    expect(terms(`magic-item:${slug}`)).toEqual([cost, days, 1]);
  });

  it('needs one of the tools of the category for an item whose base is open', () => {
    expect(requirements('magic-item:flame-tongue')[1]).toBe(
      'missing: Proficiency with Leatherworker’s Tools, Smith’s Tools, or Woodcarver’s Tools, depending on the kind of item. The sheet does not check which one fits.',
    );
    const character = crafter({ proficient: ['tool:smiths-tools'] });
    expect(requirements('magic-item:flame-tongue', { character })[1]).toMatch(/^met: /);
    expect(recipe('magic-item:flame-tongue').note).toContain('that price is added');
  });

  it('needs every spell that the item casts, prepared', () => {
    const character = crafter({ proficient: ['skill:arcana'], prepared: ['fireball', 'burning-hands'] });

    expect(requirements('magic-item:staff-of-fire', { character })).toEqual([
      'met: Proficiency in Arcana',
      'missing: Proficiency with Woodcarver’s Tools',
      'missing: Woodcarver’s Tools in the inventory',
      'met: Burning Hands prepared',
      'met: Fireball prepared',
      'missing: Wall of Fire prepared',
    ]);
    expect(requirements('magic-item:ring-of-elemental-command-air').filter((text) => text.includes('prepared'))).toEqual(
      ['Chain Lightning', 'Feather Fall', 'Gust of Wind', 'Wind Wall'].map((spell) => `missing: ${spell} prepared`),
    );
  });

  it('is not possible for an Artifact or a collective entry with an open rarity', () => {
    const open = ['orb-of-dragonkind', 'weapon-1-2-or-3', 'spell-scroll', 'potions-of-healing', 'horn-of-valhalla'];

    expect(recipes(open.map((slug) => id(`magic-item:${slug}`)))).toEqual({});
  });
});

describe('the spells of the magic items', () => {
  const castsOf = ({ data }: Entry) => (data?.casts ?? []) as string[];
  const nameOf = (spell: string) => packEntries.find((entry) => entry.id === spell)!.name.en!;
  const withoutOwnSpells = [
    'deck-of-many-things',
    'dust-of-disappearance',
    'efreeti-bottle',
    'potion-of-invisibility',
    'ring-of-spell-storing',
    'rod-of-absorption',
    'robe-of-eyes',
    'spell-scroll',
    'ioun-stone',
    'orb-of-dragonkind',
    'armor-of-vulnerability',
    'daerns-instant-fortress',
    'talisman-of-pure-good',
    'talisman-of-ultimate-evil',
    'figurine-of-wondrous-power',
    'ring-of-elemental-command',
  ].map((slug) => id(`magic-item:${slug}`));

  it('are named in the text of the item', () => {
    for (const entry of magicItems) {
      for (const spell of castsOf(entry)) {
        expect(entry.description!.en, entry.id).toContain(nameOf(spell));
      }
    }
  });

  it('are there for every item that casts one', () => {
    const casting = magicItems.filter(({ data, description }) => !data?.base && /\bcast(s|ing)?\b(?!-)/i.test(description!.en!));

    expect(casting.filter((entry) => castsOf(entry).length === 0).map((entry) => entry.id).sort()).toEqual(
      [...withoutOwnSpells].sort(),
    );
  });

  it('are all spells of a table of spells', () => {
    for (const entry of magicItems.filter((item) => castsOf(item).length > 0)) {
      const tables = tablesOf(entry.id, entry.description!.en!).filter(({ head }) => head.join() === 'Spell,Charge Cost');
      for (const { body } of tables) {
        expect(castsOf(entry).map(nameOf).sort(), entry.id).toEqual(body.map(([cell]) => cell!.replace(/ \(.*/, '')).sort());
      }
    }
  });
});

describe('an item that only some can craft', () => {
  const craftedBy = { creatures: { en: 'glassblowers of the moon', de: 'Glasbläser des Mondes' }, ids: [id('species:gnome'), id('feature:cleric-channel-divinity')] };
  const lens = (data: object, type = 'item'): Entry => ({
    id: id(`${type}:moon-lens`),
    type,
    name: { en: 'Moon Lens' },
    data: { ...data },
  });
  const plain = lens({ cost: { amount: 20, currency: 'gp' }, craftedBy });
  const gnome = fighter({ entries: [{ id: id('class:fighter') }, { id: id('species:gnome') }] });
  const first = (entry: Entry, request: Request = {}) =>
    requirements(entry.id.slice('dnd-2024:'.length), { extra: [entry], ...request })[0];

  it.each([
    ['a plain item', plain],
    ['a magic item', lens({ category: 'ring', rarity: 'rare', craftedBy }, 'magic-item')],
    ['a scroll', lens({ scrollLevel: 1, craftedBy })],
  ])('asks who crafts it first, for %s', (_, entry) => {
    expect(first(entry)).toBe('missing: Crafted only by: glassblowers of the moon.');
    expect(first(entry, { character: gnome })).toBe('met: Crafted only by: glassblowers of the moon.');
    expect(first(entry, { locale: 'de' })).toBe('missing: Herstellbar nur durch: Glasbläser des Mondes.');
  });

  it('counts a feature of the character', () => {
    const cleric = fighter({ entries: [{ id: id('class:cleric') }, { id: id('feature:cleric-channel-divinity') }] });

    expect(first(plain, { character: cleric })).toBe('met: Crafted only by: glassblowers of the moon.');
  });

  it.each([
    ['without ids', { creatures: craftedBy.creatures }],
    ['with an empty list of ids', { creatures: craftedBy.creatures, ids: [] }],
  ])('is crafted by nobody at the table %s', (_, nobody) => {
    const entry = lens({ cost: { amount: 20, currency: 'gp' }, craftedBy: nobody });

    expect(first(entry, { character: gnome })).toBe('missing: Crafted only by: glassblowers of the moon.');
  });

  it('keeps the rest of the recipe as without the field', () => {
    const open = lens({ cost: { amount: 20, currency: 'gp' } });
    const { requirements: all, ...rest } = recipe('item:moon-lens', { extra: [plain] });

    expect(recipe('item:moon-lens', { extra: [open] })).toEqual({ ...rest, requirements: all!.slice(1) });
  });
});

describe('helpers', () => {
  it('divide the time of one person among two', () => {
    const { days, helpers } = recipe('weapon:heavy-crossbow');

    expect(helpers!.note).toBe(
      'One other character can help. They need proficiency with the same tool. The GM can allow more helpers.',
    );
    expect(daysLeft({ days, done: 0, helpers: 1, pace: helpers!.pace })).toBe(3);
    expect(recipe('magic-item:plate-1').helpers!.note).toContain('proficiency in Arcana and with the same tool');
  });

  it('are left out when one day is enough', () => {
    expect(recipe('item:rope').helpers).toBeUndefined();
  });
});

describe('the answer for the app', () => {
  it('pays with the coins of the character', () => {
    expect(craftingErrors(pack.crafting!)).toEqual([]);
    const purse = craftingPurse(pack.crafting!, (key) => (key === 'platinum' ? 80 : 0));

    expect(payment(purse, recipe('armor:plate').cost)).toEqual({ kind: 'paid', coins: { platinum: 5 } });
  });

  it.each(['en', 'de'])('fits the schema for every entry in %s', (locale) => {
    const found = recipes(craftable.map((entry) => entry.id), { locale });

    expect(Object.keys(found).length).toBeGreaterThan(1200);
  });

  it('is in German', () => {
    const character = crafter({ prepared: ['fireball'] });

    expect(requirements('magic-item:wand-of-fireballs', { character, locale: 'de' })).toEqual([
      'missing: Übung in Arkane Kunde',
      'missing: Übung im Umgang mit Holzschnitzwerkzeug',
      'missing: Holzschnitzwerkzeug im Inventar',
      'met: Feuerball vorbereitet',
    ]);
    expect(recipe('magic-item:plate-1', { locale: 'de' }).note).toContain(
      'Die Kosten enthalten 1.500 GM für: Ritterrüstung. Wenn du diesen Gegenstand selbst herstellst, zahlst du hier 2.000 GM.',
    );
  });
});
