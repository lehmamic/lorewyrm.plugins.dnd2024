import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { magicVariants } from './magic-variants.ts';
import { packEntriesOf } from './pack-entries.ts';

const both = (en: string, de: string) => ({ en, de });

function entry(type: string, slug: string, fields: Partial<Entry>): Entry {
  return { id: `dnd-2024:${type}:${slug}`, type, name: both(slug, slug), ...fields };
}

const attack = (weapon: string, dice: string, damageType: string): Entry['rolls'] => [
  {
    id: 'attack',
    type: 'attack',
    stat: 'str',
    data: { weapon: `dnd-2024:weapon:${weapon}` },
    damage: [{ id: 'damage', type: 'damage', dice, stat: 'str', damageType }],
  },
];

const shard = entry('item', 'shard', {
  name: both('Shard', 'Splitter'),
  description: both('It is sharp.', 'Er ist scharf.'),
  tags: ['ammunition'],
  data: { weight: 0.25, bundles: [{ count: 12, weight: 3, cost: { amount: 1, currency: 'gp' } }] },
});
const blade = entry('weapon', 'glass-blade', {
  name: both('Glass Blade', 'Glasklinge'),
  description: both(
    'Simple Melee weapon.\n\n**Versatile (1d10).** Hold it.',
    'Einfache Nahkampfwaffe.\n\n**Vielseitig (1W10):** Halte sie.',
  ),
  tags: ['simple', 'melee', 'versatile'],
  data: {
    category: 'simple',
    properties: ['versatile'],
    versatileDice: '1d10',
    mastery: 'nick',
    weight: 1.5,
    cost: { amount: 15, currency: 'sp' },
  },
  rolls: attack('glass-blade', '1d8', 'slashing'),
});
const bow = entry('weapon', 'glass-bow', {
  name: both('Glass Bow', 'Glasbogen'),
  description: both('Martial Ranged weapon.', 'Fernkampf-Kriegswaffe.'),
  tags: ['martial', 'ranged', 'ammunition'],
  data: { category: 'martial', properties: ['ammunition'], ammunition: shard.id, range: { normal: 30, long: 90 } },
  rolls: attack('glass-bow', '1d6', 'piercing'),
});
const plate = entry('armor', 'glass-plate', {
  name: both('Glass Plate', 'Glasplatte'),
  description: both('Heavy armor.\n\n**Armor Training.** Learn it.', 'Schwere Rüstung.\n\n**Rüstungsvertrautheit:** Lerne es.'),
  tags: ['heavy'],
  data: { category: 'heavy', baseArmorClass: 17, strength: 14, stealthDisadvantage: true, weight: 40, cost: { amount: 900, currency: 'gp' } },
});
const pane = entry('armor', 'pane', {
  name: both('Pane', 'Scheibe'),
  description: both('Shield.', 'Schild.'),
  tags: ['shield'],
  data: { category: 'shield', armorClassBonus: 3, weight: 6, cost: { amount: 10, currency: 'gp' } },
});

function collective(slug: string, category: string, subtype: string, type: [en: string, de: string]): Entry {
  return entry('magic-item', slug, {
    name: both('Glimmer, +1, +2, or +3', 'Schimmer +1, +2 oder +3'),
    description: both(
      `*${type[0]} (${subtype}), Uncommon (+1), Rare (+2), or Very Rare (+3)*\n\nIt glimmers.`,
      `*${type[1]} (beliebig), ungewöhnlich (+1), selten (+2) oder sehr selten (+3)*\n\nEs schimmert.`,
    ),
    tags: [category, 'uncommon', 'rare', 'very-rare'],
    data: { category, subtype, attunement: false, rarity: ['uncommon', 'rare', 'very-rare'] },
  });
}

const weapons = collective('glimmer-weapon', 'weapon', 'Any Simple or Martial', ['Weapon', 'Waffe']);
const ammunition = collective('glimmer-shard', 'weapon', 'Any Ammunition', ['Weapon', 'Waffe']);
const armors = collective('glimmer-armor', 'armor', 'Glass Plate or Pane', ['Armor', 'Rüstung']);
const maintained = [shard, blade, bow, plate, pane, weapons, ammunition, armors];

const built = packEntriesOf(maintained, ['weapon', 'armor', 'item', 'magic-item']);
const variant = (slug: string) => built.find(({ id }) => id === `dnd-2024:magic-item:${slug}`)!;
const headOf = (slug: string, locale: 'en' | 'de') => variant(slug).description![locale]!.split('\n\n')[0]!.split('\n');

describe('the variants of a collective magic item', () => {
  it('are one unlisted entry for each matching item and bonus', () => {
    const ids = magicVariants(maintained).map(({ id }) => id.split(':')[2]);

    expect(ids).toEqual(
      ['glass-blade', 'glass-bow', 'shard', 'glass-plate', 'pane'].flatMap((slug) => [1, 2, 3].map((n) => `${slug}-${n}`)),
    );
    expect(magicVariants(maintained).every(({ unlisted }) => unlisted)).toBe(true);
  });

  it('leave the maintained entries as they are listed', () => {
    expect(built.filter(({ unlisted }) => !unlisted).map(({ id }) => id)).toEqual(maintained.map(({ id }) => id));
  });

  it('of a weapon have its data, the bonus in the rolls, and references to both', () => {
    const { name, data, rolls, tags } = variant('glass-blade-2');

    expect(name).toEqual(both('Glass Blade +2', 'Glasklinge +2'));
    expect(tags).toEqual(['weapon', 'rare', 'simple', 'melee', 'versatile']);
    expect(data).toMatchObject({
      category: 'weapon',
      baseCategory: 'simple',
      subtype: 'Glass Blade',
      rarity: 'rare',
      attunement: false,
      base: weapons.id,
      baseWeapon: blade.id,
      bonus: 2,
      properties: ['versatile'],
      versatileDice: '1d10',
      mastery: 'nick',
      weight: 1.5,
      cost: { amount: 4001.5, currency: 'gp' },
      display: { damage: { '1d8-slashing': true } },
    });
    expect(rolls).toMatchObject([{ bonus: 2, data: { weapon: blade.id }, damage: [{ dice: '1d8', bonus: 2 }] }]);
    expect(blade.rolls![0]).not.toHaveProperty('bonus');
  });

  it('of a weapon start with all facts, then the magic and the properties', () => {
    expect(headOf('glass-blade-1', 'en')).toEqual([
      '**Type:** Weapon (Glass Blade)',
      '**Rarity:** Uncommon',
      '**Attunement:** No',
      '**Damage:** 1d8 + 1 Slashing',
      '**Attack Rolls:** +1',
      '**Category:** Simple Melee weapon',
      '**Properties:** Versatile (1d10 + 1)',
      '**Mastery:** Nick',
      '**Weight:** 1½ lb.',
      '**Price:** 401 GP, 5 SP',
    ]);
    expect(headOf('glass-blade-3', 'de')).toEqual([
      '**Art:** Waffe (Glasklinge)',
      '**Seltenheit:** Sehr selten',
      '**Einstimmung:** Nein',
      '**Schaden:** 1W8 + 3 Hiebschaden',
      '**Angriffswürfe:** +3',
      '**Kategorie:** Einfache Nahkampfwaffe',
      '**Eigenschaften:** Vielseitig (1W10 + 3)',
      '**Beherrschung:** Einkerben',
      '**Gewicht:** 1½ Pfund',
      '**Preis:** 40.001 GM, 5 SM',
    ]);
    expect(variant('glass-blade-1').description!.en!.split('\n\n').slice(1)).toEqual([
      'It glimmers.',
      '**Versatile (1d10).** Hold it.',
    ]);
  });

  it('of armor have the bonus in the Armor Class', () => {
    expect(variant('glass-plate-1').data).toMatchObject({
      baseArmor: plate.id,
      baseCategory: 'heavy',
      baseArmorClass: 18,
      strength: 14,
      stealthDisadvantage: true,
      cost: { amount: 1300, currency: 'gp' },
    });
    expect(variant('pane-3').data).toMatchObject({ baseArmor: pane.id, baseCategory: 'shield', armorClassBonus: 6 });
    expect(headOf('glass-plate-1', 'en')).toEqual(
      expect.arrayContaining(['**Armor Class:** 18', '**Strength:** Str 14', '**Stealth:** Disadvantage']),
    );
  });

  it('of ammunition have the bonus and a price for ten pieces', () => {
    const { data } = variant('shard-2');

    expect(data).toMatchObject({ baseAmmunition: shard.id, bonus: 2, weight: 0.25 });
    expect(data).not.toHaveProperty('cost');
    expect(data).not.toHaveProperty('bundles');
    expect(headOf('shard-2', 'en').slice(3)).toEqual([
      '**Attack and Damage Rolls:** +2',
      '**Weight:** 3 lb. per 12',
      '**Price:** 2,000 GP per 10',
    ]);
  });

  it('have a summary in both languages', () => {
    expect(variant('glass-blade-1').summary).toEqual(
      both(
        '1d8 + 1 Slashing damage and +1 to attack rolls; Versatile (1d10 + 1). Mastery: Nick.',
        '1W8 + 1 Hiebschaden und +1 auf Angriffswürfe; Vielseitig (1W10 + 1). Beherrschung: Einkerben.',
      ),
    );
  });

  it('do not exist for an item with one rarity', () => {
    const single = { ...weapons, data: { ...weapons.data, rarity: 'rare' } };

    expect(magicVariants([blade, bow, single])).toEqual([]);
  });

  it('stop the build when one has the id of another entry', () => {
    const taken = entry('magic-item', 'glass-blade-1', {});

    expect(() => magicVariants([...maintained, taken])).toThrow('dnd-2024:magic-item:glass-blade-1');
  });
});
