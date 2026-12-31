import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { magicKinds } from './magic-kinds.ts';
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
const pearl: Entry = { ...shard, id: 'dnd-2024:item:pearl', name: both('Pearl', 'Perle') };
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

  it('are crafted only by those who craft the collective entry', () => {
    const craftedBy = { creatures: both('glassblowers', 'Glasbläser') };
    const restricted = { ...weapons, data: { ...weapons.data, craftedBy } };

    expect(magicVariants([shard, blade, bow, restricted]).map(({ data }) => data!.craftedBy)).toContainEqual(craftedBy);
    expect(variant('glass-blade-1').data).not.toHaveProperty('craftedBy');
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

const kind = (slug: string, fields: object = {}) => ({
  slug,
  label: both(slug, `${slug}-de`),
  rarity: 'rare',
  summary: both(`${slug}.`, `${slug}-de.`),
  ...fields,
});

function varied(slug: string, data: object, text: [en: string, de: string], fields: Partial<Entry> = {}): Entry {
  return entry('magic-item', slug, {
    name: both('Chime', 'Klang'),
    description: both(...text),
    tags: ['wondrous-item', 'rarity-varies'],
    data: { category: 'wondrous-item', rarity: 'rarity-varies', ...data },
    ...fields,
  });
}

const plain: [string, string] = ['*Wondrous Item, Rarity Varies*\n\nIt rings.', '*Ding, Seltenheit variiert*\n\nEs klingt.'];
const magicItemsWith = (item: Entry) => magicKinds([plate, pane, shard, pearl, item]).filter((found) => found.type === 'magic-item');
const short = ({ id }: Entry) => id.split(':')[2];

describe('the kinds of a magic item on base items', () => {
  const ward = (subtype: string) =>
    varied(
      'ward',
      {
        category: 'armor',
        subtype,
        rarity: 'rare',
        magic: {
          kinds: ['ember', 'frost'].map((slug) =>
            kind(slug, { grants: [{ type: 'value', target: `resistance.${slug}`, amount: 1, mode: 'set' }] }),
          ),
        },
      },
      ['*Armor (any), Rare*\n\nIt wards.', '*Rüstung (beliebig), selten*\n\nSie schützt.'],
    );

  it('are one variant of each kind for each base, beside those of the bases', () => {
    const found = magicItemsWith(ward('Glass Plate or Pane'));
    const last = found.at(-1)!;

    expect(found.map(short)).toEqual([
      'ward',
      'ward-glass-plate',
      'ward-pane',
      'ward-glass-plate-ember',
      'ward-glass-plate-frost',
      'ward-pane-ember',
      'ward-pane-frost',
    ]);
    expect(last.name).toEqual(both('Chime (Pane, frost)', 'Klang (Scheibe, frost-de)'));
    expect(last.data).toMatchObject({ base: 'dnd-2024:magic-item:ward', baseArmor: pane.id, armorClassBonus: 3 });
    expect(last.grants).toMatchObject([{ target: 'resistance.frost' }]);
    expect(found[2]).not.toHaveProperty('grants');
  });

  it('are made from the entry on the base when there is only one', () => {
    const found = magicItemsWith(ward('Glass Plate'));

    expect(found.map(short)).toEqual(['ward', 'ward-ember', 'ward-frost']);
    expect(found[1]!.name).toEqual(both('Chime (ember)', 'Klang (ember-de)'));
    expect(found[1]!.data).toMatchObject({ baseArmor: plate.id, baseArmorClass: 17 });
  });

  it('are made for each ammunition, and also without a base when the item says so', () => {
    const magic = { kinds: [kind('ember'), kind('frost')] };
    const data = { category: 'weapon', subtype: 'Any Ammunition', rarity: 'rare' };
    const texts: [string, string] = ['*Weapon (any), Rare*\n\nIt chimes.', '*Waffe (beliebig), selten*\n\nSie klingt.'];
    const found = magicItemsWith(varied('volley', { ...data, magic: { ...magic, kindsWithoutBase: true } }, texts));
    const onBase = found.find((item) => short(item) === 'volley-shard-frost')!;

    expect(found.map(short)).toEqual([
      'volley',
      'volley-shard',
      'volley-pearl',
      'volley-ember',
      'volley-frost',
      'volley-shard-ember',
      'volley-shard-frost',
      'volley-pearl-ember',
      'volley-pearl-frost',
    ]);
    expect(found.find((item) => short(item) === 'volley-ember')!.data).not.toHaveProperty('baseAmmunition');
    expect(onBase.data).toMatchObject({ baseAmmunition: shard.id, weight: shard.data!.weight });
    expect(onBase.data).not.toHaveProperty('bonus');
  });
});

describe('the rolls of a kind', () => {
  const roll = (id: string) => ({ id, type: 'damage' as const, dice: '1d4' });
  const item = varied(
    'chime',
    { magic: { kinds: [kind('same'), kind('none', { rolls: [] }), kind('own', { rolls: [roll('own')] })] } },
    plain,
    { rolls: [roll('shared')] },
  );

  it('are those of the item unless the kind has its own', () => {
    const [, same, none, own] = magicItemsWith(item);

    expect(same!.rolls).toEqual([roll('shared')]);
    expect(none).not.toHaveProperty('rolls');
    expect(own!.rolls).toEqual([roll('own')]);
  });
});

describe('the text of a kind', () => {
  const paragraphs = [
    '*Wondrous Item, Rarity Varies*',
    'Both ring.',
    '***Low (Rare).*** It hums.',
    '**Echo**',
    '*A sound*',
    '**First.** It echoes.',
    '***High (Rare).*** It shrieks.',
    '**Glass**',
    '**Second.** It breaks.',
    '**Chimes**',
    '| a |\n|---|\n| b |',
    '**Red Chime**',
    '| c |\n|---|\n| d |',
    '**Blue Chime**',
    '| e |\n|---|\n| f |',
  ];
  const text = paragraphs.join('\n\n');
  const kinds = [
    kind('low', { label: both('Low', 'Low') }),
    kind('high', { label: both('High', 'High') }),
    kind('red', { name: both('Red Chime', 'Red Chime') }),
    kind('blue', { name: both('Blue Chime', 'Blue Chime') }),
  ];
  const [, low, high, red] = magicItemsWith(
    varied('chime', { magic: { kinds } }, [text, text.replace('Rarity Varies', 'Seltenheit variiert')]),
  );
  const rest = (found: Entry) => found.description!.en!.split('\n\n').slice(1);
  const at = (...indexes: number[]) => indexes.map((index) => paragraphs[index]);

  it('keeps the nested headings of its own section and the table after all of them', () => {
    expect(rest(low!)).toEqual(at(1, 2, 3, 4, 5, 9, 10));
    expect(rest(high!)).toEqual(at(1, 6, 7, 8, 9, 10));
  });

  it('finds a section by the name of a kind', () => {
    expect(rest(red!)).toEqual(at(1, 9, 10, 11, 12));
  });
});

describe('an open rarity', () => {
  const metals = (rarity: string) =>
    `*Wondrous Item, ${rarity} (Requires Attunement)*\n\nIt rings.`;
  const item = varied('chime', { rarity: ['rare', 'very-rare', 'legendary'], magic: { kinds: [kind('tin', { rarity: 'very-rare' })] } }, [
    metals('Rare (Tin or Zinc), Very Rare (Lead), or Legendary (Gold)'),
    metals('selten (Zinn oder Zink), sehr selten (Blei) oder legendär (Gold)'),
  ]);

  it('becomes that of the kind in every line that lists several', () => {
    const [, tin] = magicItemsWith(item);

    expect(tin!.description!.en).toContain('*Wondrous Item, Very Rare (Requires Attunement)*');
    expect(tin!.description!.de).toContain('*Wondrous Item, sehr selten (Requires Attunement)*');
  });

  it('stops the build when its line has nothing to replace', () => {
    const fixed = varied('chime', { magic: { kinds: [kind('tin')] } }, ['*Item, Rare*', '*Ding, selten*']);

    expect(() => magicItemsWith(fixed)).toThrow('dnd-2024:magic-item:chime');
  });

  it.each([{ rarity: 'rarity-varies' }, { rarity: ['rare', 'legendary'] }])(
    'stops the build without kinds or base items: $rarity',
    ({ rarity }) => {
      expect(() => magicItemsWith(varied('chime', { rarity }, plain))).toThrow('needs kinds');
    },
  );
});
