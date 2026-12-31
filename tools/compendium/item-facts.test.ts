import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { withItemFacts } from './item-facts.ts';

const both = (en: string, de: string) => ({ en, de });

function entry(type: string, slug: string, fields: Partial<Entry> = {}): Entry {
  return {
    id: `dnd-2024:${type}:${slug}`,
    type,
    name: both(slug, slug),
    description: both('Made of glass.', 'Aus Glas.'),
    ...fields,
  };
}

const attack = (dice: string, damageType: string): Entry['rolls'] => [
  { id: 'attack', type: 'attack', stat: 'str', damage: [{ id: 'damage', type: 'damage', dice, damageType }] },
];

const shard = entry('item', 'shard', { name: both('Shard', 'Splitter') });
const blade = entry('weapon', 'glass-blade', {
  name: both('Glass Blade', 'Glasklinge'),
  description: both(
    'Simple Melee weapon. It is sharp.\n\n**Two-Handed (unless seated).** Hold it.',
    'Einfache Nahkampfwaffe. Sie ist scharf.\n\n**Zweihändig (sofern nicht sitzend):** Halte sie.',
  ),
  tags: ['simple', 'melee'],
  data: {
    properties: ['thrown', 'two-handed', 'versatile'],
    versatileDice: '1d10',
    range: { normal: 25, long: 75 },
    mastery: 'nick',
    weight: 1.5,
    cost: { amount: 1200, currency: 'gp' },
  },
  rolls: attack('2d6', 'slashing'),
});
const bow = entry('weapon', 'glass-bow', {
  name: both('Glass Bow', 'Glasbogen'),
  description: both('Martial Ranged weapon.', 'Fernkampf-Kriegswaffe.'),
  tags: ['martial', 'ranged'],
  data: { properties: ['ammunition'], ammunition: shard.id, range: { normal: 30, long: 90 }, weight: 1.5 },
  rolls: attack('1d1', 'piercing'),
});
const plate = entry('armor', 'glass-plate', { name: both('Glass Plate', 'Glasplatte'), data: { category: 'light' } });

const described = (given: Entry, others: readonly Entry[] = []) =>
  withItemFacts([given, ...others]).find(({ id }) => id === given.id)!;

const headOf = ({ description }: Entry, locale: 'en' | 'de') => description![locale]!.split('\n\n')[0]!.split('\n');

function magic(subtype: string | undefined, en: string, de: string, data: Entry['data'] = {}): Entry {
  return entry('magic-item', 'glimmer', {
    description: both(`*${en}*\n\nIt glimmers.`, `*${de}*\n\nEs schimmert.`),
    data: { category: 'weapon', subtype, attunement: false, ...data },
  });
}

describe('the facts of an item', () => {
  it('of a weapon stand before its text', () => {
    const found = described(blade);

    expect(headOf(found, 'en')).toEqual([
      '**Category:** Simple Melee weapon',
      '**Damage:** 2d6 Slashing',
      '**Properties:** Thrown (25/75 ft.), Two-Handed (unless seated), Versatile (1d10)',
      '**Mastery:** Nick',
      '**Weight:** 1½ lb.',
      '**Price:** 1,200 GP',
    ]);
    expect(headOf(found, 'de')).toEqual([
      '**Kategorie:** Einfache Nahkampfwaffe',
      '**Schaden:** 2W6 Hiebschaden',
      '**Eigenschaften:** Vielseitig (1W10), Wurfwaffe (25/75 Fuß), Zweihändig (sofern nicht sitzend)',
      '**Beherrschung:** Einkerben',
      '**Gewicht:** 1½ Pfund',
      '**Preis:** 1.200 GM',
    ]);
    expect(found.description!.en).toContain(`\n\n${blade.description!.en}`);
  });

  it('of a weapon name the ammunition and leave out nothing that is missing', () => {
    expect(headOf(described(bow, [shard]), 'de')).toEqual([
      '**Kategorie:** Fernkampf-Kriegswaffe',
      '**Schaden:** 1 Stichschaden',
      '**Eigenschaften:** Geschosse (30/90 Fuß, Splitter)',
      '**Beherrschung:** —',
      '**Gewicht:** 1½ Pfund',
      '**Preis:** —',
    ]);
  });

  it.each([
    { data: { category: 'light', baseArmorClass: 11 }, en: ['11 + Dex modifier', '—', '—'] },
    { data: { category: 'medium', baseArmorClass: 13 }, en: ['13 + Dex modifier (max 2)', '—', '—'] },
    {
      data: { category: 'heavy', baseArmorClass: 17, strength: 14, stealthDisadvantage: true },
      en: ['17', 'Str 14', 'Disadvantage'],
    },
    { data: { category: 'shield', armorClassBonus: 3 }, en: ['+3', '—', '—'] },
  ])('of armor of the category $data.category', ({ data, en }) => {
    const [armorClass, strength, stealth] = en;

    expect(headOf(described(entry('armor', 'glass', { data })), 'en')).toEqual([
      '**Category:** Made of glass',
      `**Armor Class:** ${armorClass}`,
      `**Strength:** ${strength}`,
      `**Stealth:** ${stealth}`,
      '**Weight:** —',
      '**Price:** —',
    ]);
  });

  it.each([
    { weight: 0.25, en: '1/4 lb.', de: '1/4 Pfund' },
    { weight: 0.5, en: '1/2 lb.', de: '1/2 Pfund' },
    { weight: 58.5, en: '58½ lb.', de: '58½ Pfund' },
    { weight: 1000, en: '1,000 lb.', de: '1.000 Pfund' },
    { weight: 0.0625, en: '1 oz.', de: '1 Unze' },
  ])('write the weight $weight as $en', ({ weight, en, de }) => {
    const found = described(entry('item', 'orb', { data: { weight } }));

    expect(headOf(found, 'en')).toEqual([`**Weight:** ${en}`, '**Price:** —']);
    expect(headOf(found, 'de')).toEqual([`**Gewicht:** ${de}`, '**Preis:** —']);
  });

  it('refuse a weight without a spelling', () => {
    expect(() => described(entry('item', 'orb', { data: { weight: 0.3 } }))).toThrow('The weight 0.3');
  });

  it('name every bundle of ammunition', () => {
    const bundles = [
      { count: 12, weight: 1.5, cost: { amount: 3, currency: 'sp' }, for: both('Bow', 'Bogen') },
      { count: 6, weight: 2, cost: { amount: 1, currency: 'pp' } },
    ];

    expect(headOf(described(entry('item', 'orb', { data: { bundles } })), 'de')).toEqual([
      '**Gewicht:** 1½ Pfund je 12 (Bogen), 2 Pfund je 6',
      '**Preis:** 3 SM je 12 (Bogen), 1 PM je 6',
    ]);
  });

  it('say that weight and price vary', () => {
    expect(headOf(described(entry('item', 'orb', { data: { varies: true } })), 'en')).toEqual([
      '**Weight:** Varies',
      '**Price:** Varies',
    ]);
  });

  it('of a tool replace the line of the SRD and keep a text of its own', () => {
    const data = { ability: 'wis', weight: 3, cost: { amount: 5, currency: 'cp' } };
    const line = both('**Ability:** Wisdom **Weight:** 3 lb.\n\n**Utilize:** Hum', '**Attribut:** Weisheit **Gewicht:** 1,5 kg');

    expect(described(entry('tool', 'chime', { data, description: line })).description).toEqual({
      en: '**Ability:** Wisdom\n**Weight:** 3 lb.\n**Price:** 5 CP\n\n**Utilize:** Hum',
      de: '**Attribut:** Weisheit\n**Gewicht:** 3 Pfund\n**Preis:** 5 KM',
    });
    expect(described(entry('tool', 'chime', { data })).description!.en).toBe(
      '**Ability:** Wisdom\n**Weight:** 3 lb.\n**Price:** 5 CP\n\nMade of glass.',
    );
  });

  it('of a poison replace the line of the SRD that names its type', () => {
    const data = { poisonType: 'contact', cost: { amount: 1200, currency: 'gp' } };
    const description = both('*Contact Poison*\n\nIt *tingles*.', '*Kontaktgift*\n\nEs kribbelt.');

    expect(described(entry('item', 'drip', { data, description })).description).toEqual({
      en: '**Type:** Contact Poison\n**Weight:** —\n**Price:** 1,200 GP\n\nIt *tingles*.',
      de: '**Art:** Kontaktgift\n**Gewicht:** —\n**Preis:** 1.200 GM\n\nEs kribbelt.',
    });
    expect(() => described(entry('item', 'drip', { data }))).toThrow('dnd-2024:item:drip');
  });

  it('of an animal that can be bought stand after its stat block', () => {
    const data = { cost: { amount: 1200, currency: 'gp' }, carryingCapacity: 1320 };
    const { description } = described(entry('monster', 'glass-ox', { data }));

    expect(description).toEqual(
      both(
        'Made of glass.\n\n---\n\n**Price:** 1,200 GP\n**Carrying Capacity:** 1,320 lb.',
        'Aus Glas.\n\n---\n\n**Preis:** 1.200 GM\n**Traglast:** 1.320 Pfund',
      ),
    );
  });

  it('leave the other types as they are', () => {
    const rule = entry('rule', 'glass');

    expect(described(rule)).toBe(rule);
  });
});

describe('the facts of a magic item', () => {
  it.each([
    {
      en: 'Wondrous Item, Very Rare',
      de: 'Wundersamer Gegenstand, sehr selten',
      facts: ['Wundersamer Gegenstand', 'Sehr selten', 'Nein'],
    },
    { en: 'Ring, Rarity Varies', de: 'Ring, Seltenheit variiert', facts: ['Ring', 'Variiert', 'Nein'] },
    {
      en: 'Wand, Uncommon (+1), Rare (+2), or Legendary (+3) (Requires Attunement by a Glazier)',
      de: 'Zauberstab, ungewöhnlich (+1), selten (+2) oder legendär (+3) (erfordert Einstimmung durch\u00a0einen Glaser)',
      facts: ['Zauberstab', 'Ungewöhnlich (+1), selten (+2) oder legendär (+3)', 'Ja, durch einen Glaser'],
      attunement: true,
    },
    {
      en: 'Rod, Artifact (Requires Attunement)',
      de: 'Zepter, Artefakt (erfordert Einstimmung)',
      facts: ['Zepter', 'Artefakt', 'Ja'],
      attunement: true,
    },
  ])('replace the line "$en"', ({ en, de, facts, attunement = false }) => {
    const found = described(magic(undefined, en, de, { attunement }));

    expect(found.description!.de).toBe(
      `**Art:** ${facts[0]}\n**Seltenheit:** ${facts[1]}\n**Einstimmung:** ${facts[2]}\n\nEs schimmert.`,
    );
  });

  it.each([
    { wrong: 'an unknown rarity', en: 'Ring, Shiny', attunement: false },
    { wrong: 'an attunement that the data does not have', en: 'Ring, Rare (Requires Attunement)', attunement: false },
    { wrong: 'no attunement but the data has one', en: 'Ring, Rare', attunement: true },
  ])('refuse a line with $wrong', ({ en, attunement }) => {
    expect(() => described(magic(undefined, en, 'Ring, selten', { attunement }))).toThrow('dnd-2024:magic-item:glimmer');
  });

  const line = ['Weapon (Any), Rare', 'Waffe (beliebig), selten'] as const;
  const bases = [shard, blade, bow, plate];

  it('end with a table of the matching weapons in the order of the SRD', () => {
    const club = { ...blade, id: 'dnd-2024:weapon:ash-club', name: both('Ash Club', 'Zierkeule') };
    const table = (locale: 'en' | 'de') =>
      described(magic('Any Simple or Martial', ...line), [...bases, club]).description![locale]!.split('\n\n').slice(-2);

    expect(table('en')).toEqual([
      '**Matching Weapons**',
      [
        '| Weapon | Damage | Properties | Mastery | Weight |',
        '| --- | --- | --- | --- | --- |',
        '| *Simple Melee Weapons* |  |  |  |  |',
        '| [Ash Club](entry:dnd-2024:weapon:ash-club) | 2d6 Slashing | Thrown (25/75 ft.), Two-Handed (unless seated), Versatile (1d10) | Nick | 1½ lb. |',
        '| [Glass Blade](entry:dnd-2024:weapon:glass-blade) | 2d6 Slashing | Thrown (25/75 ft.), Two-Handed (unless seated), Versatile (1d10) | Nick | 1½ lb. |',
        '| *Martial Ranged Weapons* |  |  |  |  |',
        '| [Glass Bow](entry:dnd-2024:weapon:glass-bow) | 1 Piercing | Ammunition (30/90 ft., Shard) | — | 1½ lb. |',
      ].join('\n'),
    ]);
    expect(table('de')[1]!.split('\n').map((row) => row.split('|')[1]!.trim())).toEqual([
      'Waffe',
      '---',
      '*Einfache Nahkampfwaffen*',
      '[Glasklinge](entry:dnd-2024:weapon:glass-blade)',
      '[Zierkeule](entry:dnd-2024:weapon:ash-club)',
      '*Fernkampf-Kriegswaffen*',
      '[Glasbogen](entry:dnd-2024:weapon:glass-bow)',
    ]);
  });

  it.each([
    { subtype: 'Glass Blade or Glass Bow', names: ['Glass Blade', 'Glass Bow'] },
    { subtype: 'Any Melee Weapon', names: [] },
    { subtype: 'Glass Bow', names: [] },
    { subtype: 'Any Ammunition', names: [] },
  ])('list $names for "$subtype"', ({ subtype, names }) => {
    const { description } = described(magic(subtype, ...line), bases);

    expect([...description!.en.matchAll(/\[([^\]]+)\]\(entry:/g)].map(([, name]) => name)).toEqual(names);
  });

  it('have no table for the magic weapon of any kind', () => {
    const rarity = ['uncommon', 'rare', 'very-rare'];
    const collective = magic('Any Simple or Martial', ...line, { rarity });

    expect(described(collective, bases).description!.en).not.toContain('|');
  });

  it('have the weight of the matching items when all weigh the same', () => {
    const heavy = { ...bow, data: { ...bow.data, weight: 9 } };
    const given = magic('Glass Blade or Glass Bow', ...line);

    expect(described(given, bases).data!.weight).toBe(1.5);
    expect(headOf(described(given, bases), 'en')).toContain('**Weight:** 1½ lb.');
    expect(described(given, [shard, blade, heavy]).data!.weight).toBeUndefined();
    expect(described({ ...given, data: { ...given.data, weight: 4 } }, bases).data!.weight).toBe(4);
  });

  it('refuse a subtype that names no item of the category', () => {
    expect(() => described(magic('Glass Blade or Glass Plate', ...line), bases)).toThrow('"Glass Plate"');
  });
});
