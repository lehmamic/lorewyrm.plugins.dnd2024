import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, InventoryItem } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { armored } from './test/armored';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { masteryTexts } from './weapon-masteries';

const id = (local: string) => `dnd-2024:${local}`;
const magic = (slug: string) => id(`magic-item:${slug}`);

const folder = join(import.meta.dirname, '../srd/entries');
const maintained = readdirSync(folder).flatMap(
  (file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as Entry[],
);
const generated = packEntries.filter(({ unlisted }) => unlisted);
const variants = generated.filter(({ data }) => String(data!.base).endsWith('-1-2-or-3') && data!.category !== 'wand');
const find = (slug: string) => packEntries.find((entry) => entry.id === magic(slug))!;

const kindSlugs = new Map(
  maintained.map((entry) => {
    const { kinds = [] } = (entry.data?.magic ?? {}) as { kinds?: { slug: string }[] };
    return [entry.id, kinds.map(({ slug }) => slug)];
  }),
);
const isOfKind = (entry: Entry) =>
  (kindSlugs.get(entry.data!.base as string) ?? []).some((slug) => entry.id.endsWith(`-${slug}`));
const variantsOfKind = (slug: string) => generated.filter((entry) => entry.data!.base === magic(slug) && isOfKind(entry));
const rarityTags = ['common', 'uncommon', 'rare', 'very-rare', 'legendary', 'rarity-varies'];
const rarityTexts = {
  common: ['Common', 'Gewöhnlich'],
  uncommon: ['Uncommon', 'Ungewöhnlich'],
  rare: ['Rare', 'Selten'],
  'very-rare': ['Very Rare', 'Sehr selten'],
  legendary: ['Legendary', 'Legendär'],
} as const;
type Rarity = keyof typeof rarityTexts;

const each = (rarity: Rarity, slugs: string) =>
  Object.fromEntries(slugs.split(' ').map((slug): [string, Rarity] => [slug, rarity]));
const slainTypes =
  'aberrations beasts celestials constructs dragons elementals humanoids fey fiends giants monstrosities oozes plants undead';
const damageTypes = 'acid cold fire force lightning necrotic poison psychic radiant thunder';

const forms: [item: string, rarities: Record<string, Rarity>][] = [
  [
    'figurine-of-wondrous-power',
    {
      ...each('rare', 'bronze-griffon ebony-fly golden-lions ivory-goats marble-elephant onyx-dog serpentine-owl'),
      ...each('very-rare', 'obsidian-steed'),
      ...each('uncommon', 'silver-raven'),
    },
  ],
  ['quaals-feather-token', { ...each('uncommon', 'anchor fan tree'), ...each('rare', 'bird swan-boat whip') }],
  ['horn-of-valhalla', { ...each('rare', 'silver brass'), ...each('very-rare', 'bronze'), ...each('legendary', 'iron') }],
  [
    'potion-of-giant-strength',
    { ...each('uncommon', 'hill'), ...each('rare', 'frost-or-stone fire'), ...each('very-rare', 'cloud'), ...each('legendary', 'storm') },
  ],
  [
    'potions-of-healing',
    { ...each('common', 'standard'), ...each('uncommon', 'greater'), ...each('rare', 'superior'), ...each('very-rare', 'supreme') },
  ],
  [
    'spell-scroll',
    {
      ...each('common', 'cantrip level-1'),
      ...each('uncommon', 'level-2 level-3'),
      ...each('rare', 'level-4 level-5'),
      ...each('very-rare', 'level-6 level-7 level-8'),
      ...each('legendary', 'level-9'),
    },
  ],
  ['dragon-scale-mail', each('very-rare', 'black blue brass bronze copper gold green red silver white')],
  ['ring-of-resistance', each('rare', damageTypes)],
  ['potion-of-resistance', each('uncommon', damageTypes)],
  [
    'ammunition-of-slaying',
    each(
      'very-rare',
      ['', 'arrow-', 'bolt-', 'bullet-', 'needle-']
        .flatMap((ammunition) => slainTypes.split(' ').map((creature) => `${ammunition}${creature}`))
        .join(' '),
    ),
  ],
  ['bag-of-tricks', each('uncommon', 'gray rust tan')],
  ['carpet-of-flying', each('very-rare', '3-by-5 4-by-6 5-by-7 6-by-9')],
  ['elemental-gem', each('uncommon', 'blue-sapphire emerald red-corundum yellow-diamond')],
  ['manual-of-golems', each('very-rare', 'clay flesh iron stone')],
];

describe('the magic variants of the SRD pack', () => {
  it('are three for each of the 38 weapons, 12 armors, the shield, and 4 kinds of ammunition', () => {
    const count = (key: string) => variants.filter(({ data }) => data![key] !== undefined).length;

    expect(count('baseWeapon')).toBe(38 * 3);
    expect(count('baseArmor')).toBe((12 + 1) * 3);
    expect(count('baseAmmunition')).toBe(4 * 3);
    expect(variants).toHaveLength(165);
  });

  it('are added to the maintained entries, which keep their ids and stay listed', () => {
    const listed = packEntries.filter(({ unlisted }) => !unlisted).map((entry) => entry.id);

    expect(listed.sort()).toEqual(maintained.map((entry) => entry.id).sort());
  });

  it.each([
    { base: 'weapon-1-2-or-3', rarities: ['uncommon', 'rare', 'very-rare'] },
    { base: 'ammunition-1-2-or-3', rarities: ['uncommon', 'rare', 'very-rare'] },
    { base: 'armor-1-2-or-3', rarities: ['rare', 'very-rare', 'legendary'] },
    { base: 'shield-1-2-or-3', rarities: ['uncommon', 'rare', 'very-rare'] },
  ])('of $base have the rarities $rarities', ({ base, rarities }) => {
    const found = variants.filter(({ data }) => data!.base === magic(base));

    expect(found).not.toEqual([]);
    for (const { id: variant, data, tags } of found) {
      const rarity = rarities[Number(variant.at(-1)) - 1];
      expect([variant, data!.rarity]).toEqual([variant, rarity]);
      expect(tags!.filter((tag) => ['uncommon', 'rare', 'very-rare', 'legendary'].includes(tag))).toEqual([rarity]);
    }
  });

  it('of the wand are no weapons', () => {
    const wands = generated.filter(({ data }) => data!.base === magic('wand-of-the-war-mage-1-2-or-3'));

    expect(wands.map(({ data }) => data!.rarity)).toEqual(['uncommon', 'rare', 'very-rare']);
    expect(wands.every(({ data }) => data!.baseWeapon === undefined)).toBe(true);
  });

  it('cost what the SRD says for Plate Armor +1', () => {
    expect(packEntries.find((entry) => entry.id === magic('plate-1'))!.data!.cost).toEqual({
      amount: 5500,
      currency: 'gp',
    });
  });
});

describe('the magic items on a base item', () => {
  const effects = ({ grants, data }: Entry) => ({
    grants,
    valueRules: data!.valueRules,
    armorRules: data!.armorRules,
    trained: data!.trained,
  });
  const onBase = generated.filter(
    (entry) => !variants.includes(entry) && !isOfKind(entry) && (entry.data!.baseWeapon ?? entry.data!.baseArmor),
  );

  it('carry the effects of the item that they are a variant of', () => {
    expect(onBase.length).toBeGreaterThan(0);
    for (const variant of onBase) {
      const collective = packEntries.find(({ id: known }) => known === variant.data!.base)!;
      expect([variant.id, effects(variant)]).toEqual([variant.id, effects(collective)]);
    }
  });

  it('exist for every base that the SRD allows', () => {
    const basesOf = (slug: string) =>
      onBase.filter(({ data }) => data!.base === magic(slug)).map(({ data }) => (data!.baseWeapon ?? data!.baseArmor) as string);

    expect(basesOf('energy-bow').sort()).toEqual([id('weapon:longbow'), id('weapon:shortbow')]);
    expect(basesOf('vorpal-sword')).toHaveLength(4);
    expect(basesOf('holy-avenger')).toHaveLength(38);
    expect(basesOf('demon-armor')).toHaveLength(12);
    expect(basesOf('mithral-armor')).not.toContain(id('armor:hide'));
  });

  it.each([
    ['dagger-of-venom', 'weapon:dagger'],
    ['sun-blade', 'weapon:longsword'],
    ['staff-of-striking', 'weapon:quarterstaff'],
  ])('is the one entry %s when there is only one', (slug, base) => {
    expect(find(slug)).toMatchObject({ data: { baseWeapon: id(base), baseCategory: expect.any(String) as string } });
    expect(find(slug)).not.toHaveProperty('unlisted');
  });

  it('keep the build data out of the pack', () => {
    expect(packEntries.filter(({ data }) => data && 'magic' in data)).toEqual([]);
  });
});

describe('the kinds of a magic item', () => {
  it('have the rarity of the kind in data, tags, and text', () => {
    const cloud = find('belt-of-giant-strength-cloud');

    expect(cloud.name).toEqual({ en: 'Belt of Giant Strength (cloud)', de: 'Gürtel der Riesenstärke (Wolken)' });
    expect(cloud.data!.rarity).toBe('legendary');
    expect(cloud.tags).toEqual(['wondrous-item', 'attunement', 'legendary']);
    expect(cloud.description!.en).toContain('**Rarity:** Legendary');
    expect(cloud.description!.de).toContain('**Seltenheit:** Legendär');
  });

  it('describe only their own rules', () => {
    const { en, de } = find('ioun-stone-mastery').description!;

    expect(en).toContain('Mastery (Legendary)');
    expect(en).not.toContain('Fortitude');
    expect(de).not.toContain('Standhaftigkeit');
    expect(find('ring-of-elemental-command-fire').description!.en).not.toMatch(/\*\*(Air|Earth|Water)\.\*\*/);
  });
});

describe('every form of an SRD magic item with its own rarity or values', () => {
  it.each(forms)('of %s is a variant with that one rarity in data, tags, and text', (item, rarities) => {
    const found = variantsOfKind(item);

    expect(found.map(({ id: variant }) => variant).sort()).toEqual(
      Object.keys(rarities).map((slug) => magic(`${item}-${slug}`)).sort(),
    );
    for (const [slug, rarity] of Object.entries(rarities)) {
      const { data, tags, description } = find(`${item}-${slug}`);
      const [en, de] = rarityTexts[rarity];
      expect([slug, data!.rarity, tags!.filter((tag) => rarityTags.includes(tag))]).toEqual([slug, rarity, [rarity]]);
      expect(description!.en).toContain(`**Rarity:** ${en}\n`);
      expect(description!.de).toContain(`**Seltenheit:** ${de}\n`);
    }
  });

  it.each([
    { item: 'armor-of-resistance', kinds: damageTypes.split(' ') },
    { item: 'armor-of-vulnerability', kinds: ['bludgeoning', 'piercing', 'slashing'] },
  ])('of $item is a variant for each of the 12 armors, which keep theirs', ({ item, kinds }) => {
    const found = variantsOfKind(item);

    expect(found).toHaveLength(12 * kinds.length);
    for (const slug of kinds) {
      const variant = find(`${item}-chain-mail-${slug}`);
      expect(variant.data).toMatchObject({ rarity: 'rare', baseArmor: id('armor:chain-mail'), base: magic(item) });
      expect(variant.grants).toEqual([{ type: 'value', target: `resistance.${slug}`, amount: 1, mode: 'set' }]);
    }
    expect(find(`${item}-chain-mail`)).not.toHaveProperty('grants');
  });

  it.each([
    { resistance: 'acid', dragons: ['black', 'copper'] },
    { resistance: 'cold', dragons: ['silver', 'white'] },
    { resistance: 'fire', dragons: ['brass', 'gold', 'red'] },
    { resistance: 'lightning', dragons: ['blue', 'bronze'] },
    { resistance: 'poison', dragons: ['green'] },
  ])('gives resistance to $resistance with the scales of $dragons', ({ resistance, dragons }) => {
    const found = variantsOfKind('dragon-scale-mail').filter(({ grants }) =>
      grants!.some((grant) => grant.type === 'value' && grant.target === `resistance.${resistance}`),
    );

    expect(found.map((entry) => entry.id)).toEqual(dragons.map((dragon) => magic(`dragon-scale-mail-${dragon}`)));
    expect(found.every(({ grants }) => grants!.length === 1)).toBe(true);
  });

  it.each(damageTypes.split(' '))('gives resistance to %s with its ring', (type) => {
    expect(find(`ring-of-resistance-${type}`).grants).toEqual([
      { type: 'value', target: `resistance.${type}`, amount: 1, mode: 'set' },
    ]);
  });

  it.each([
    { levels: ['cantrip', 'level-1', 'level-2'], save: 13, attack: 5 },
    { levels: ['level-3', 'level-4'], save: 15, attack: 7 },
    { levels: ['level-5', 'level-6'], save: 17, attack: 9 },
    { levels: ['level-7', 'level-8'], save: 18, attack: 10 },
    { levels: ['level-9'], save: 19, attack: 11 },
  ])('names save DC $save and attack bonus +$attack for a scroll of $levels', ({ levels, save, attack }) => {
    for (const level of levels) {
      const { en, de } = find(`spell-scroll-${level}`).summary!;
      expect(en).toContain(`Save DC ${save}, attack bonus +${attack}.`);
      expect(de).toContain(`Rettungswurf-SG ${save}, Angriffsbonus +${attack}.`);
    }
  });

  it('has the healing dice of its potion', () => {
    const dice = ['standard', 'greater', 'superior', 'supreme'].map(
      (slug) => find(`potions-of-healing-${slug}`).rolls,
    );

    expect(dice).toEqual(
      ['2d4+2', '4d4+4', '8d4+8', '10d4+20'].map((formula) => [
        { id: 'healing', type: 'damage', dice: formula, damageType: 'healing' },
      ]),
    );
  });

  it.each([
    { item: 'figurine-of-wondrous-power', only: 'ivory-goats', roll: 'save' },
    { item: 'quaals-feather-token', only: 'whip', roll: 'attack' },
  ])('of $item has the roll $roll only for $only', ({ item, only, roll }) => {
    const rolled = variantsOfKind(item).filter(({ rolls }) => rolls !== undefined);

    expect(rolled.map((entry) => [entry.id, entry.rolls!.map((found) => found.id)])).toEqual([
      [magic(`${item}-${only}`), [roll]],
    ]);
  });

  it('describes its own section only', () => {
    const figurine = (slug: string) => find(`figurine-of-wondrous-power-${slug}`).description!;
    const token = (slug: string) => find(`quaals-feather-token-${slug}`).description!;

    expect(figurine('ebony-fly').en).toContain('**Giant Fly**');
    expect(figurine('ivory-goats').en).toContain('**Goat of Travail.**');
    expect(figurine('silver-raven').en).not.toMatch(/Giant Fly|Goat of|Bronze Griffon/);
    expect(figurine('silver-raven').de).not.toMatch(/Riesenfliege|Ziege|Greif/);
    expect(token('anchor').en).toContain('**Feather Tokens**');
    expect(token('anchor').en).not.toContain('***Whip');
    expect(token('anchor').de).toContain('**Federfigur**');
    expect(find('bag-of-tricks-rust').description!.en).not.toMatch(/Gray Bag|Tan Bag/);
    expect(find('bag-of-tricks-rust').description!.de).toContain('**Rostfarbener Trickbeutel**');
  });

  it('has the name of the SRD for a potion of healing and a bag', () => {
    expect(find('potions-of-healing-standard').name).toEqual({ en: 'Potion of Healing', de: 'Heiltrank' });
    expect(find('bag-of-tricks-tan').name).toEqual({ en: 'Tan Bag of Tricks', de: 'Beigefarbener Trickbeutel' });
  });

  it('keeps the ids that stored inventories have', () => {
    const stored = [
      'armor-of-resistance',
      'armor-of-resistance-chain-mail',
      'armor-of-vulnerability-plate',
      'dragon-scale-mail',
      'potions-of-healing',
      'horn-of-valhalla',
    ];

    expect(stored.filter((slug) => find(slug) === undefined)).toEqual([]);
  });
});

type Carrier = {
  classId: string;
  items: string[];
  abilities?: Parameters<typeof armored>[0]['abilities'];
  mastered?: string[];
  extra?: Entry[];
};

function carrying({ classId, items, abilities, mastered = [], extra = [] }: Carrier) {
  const inventory = Object.fromEntries(
    items.map((entry, index): [string, InventoryItem] => [`row-${index}`, { entry, quantity: 1, equipped: true }]),
  );
  const character: CharacterDraft = {
    ...armored({ classId, ...(abilities ? { abilities } : {}) }),
    choices: { [id(`class:${classId}#weapon-mastery-1`)]: { entries: mastered } },
    play: { inventory },
  };
  const host = testHost({ extra });
  const stats = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const roll = (rollId: string) => rolls.find((found) => found.id === rollId)!;
  return {
    stats,
    roll,
    action: (slug: string) => stats.actions!.find((found) => found.id === slug)!,
    attack: (slug: string) => {
      const { dice, damage } = roll(`${slug}-attack`);
      return [dice, ...damage!.map((part) => part.dice)];
    },
  };
}

describe('an equipped magic weapon, with Strength +2, Dexterity +3, and a Proficiency Bonus of 2', () => {
  it('Dagger +1 attacks with the higher ability, proficiency, and its bonus', () => {
    const { attack, action } = carrying({ classId: 'fighter', items: [magic('dagger-1')] });

    expect(attack('dagger-1')).toEqual(['1d20+6', '1d4+4']);
    expect(action('dagger-1')).toMatchObject({
      label: { en: 'Dagger +1', de: 'Dolch +1' },
      group: 'action',
      properties: { en: 'Finesse, Light, Thrown' },
    });
    expect(action('dagger-1').range!.en).toContain('20/60');
  });

  it('is not an attack until it is equipped', () => {
    const character = armored({ classId: 'fighter' });
    const inventory = { row: { entry: magic('dagger-1'), quantity: 1, equipped: false } };

    const { actions } = deriveStats({ ...character, play: { inventory } }, testHost());

    expect(actions!.map((action) => action.id)).not.toContain('dagger-1');
  });

  it('Longsword +2 adds its bonus to the damage with one hand and with two', () => {
    const { attack } = carrying({ classId: 'fighter', items: [magic('longsword-2')] });

    expect(attack('longsword-2')).toEqual(['1d20+6', '1d8+4', '1d10+4']);
  });

  it('Rapier +1 counts as a Finesse weapon for the proficiency of a rogue', () => {
    expect(carrying({ classId: 'rogue', items: [magic('rapier-1')] }).attack('rapier-1')).toEqual(['1d20+6', '1d8+4']);
  });

  it('Greatsword +1 has no proficiency for a rogue', () => {
    expect(carrying({ classId: 'rogue', items: [magic('greatsword-1')] }).attack('greatsword-1')).toEqual([
      '1d20+3',
      '2d6+3',
    ]);
  });

  it('Club +1 is a monk weapon with Dexterity and the Martial Arts die', () => {
    expect(carrying({ classId: 'monk', items: [magic('club-1')] }).attack('club-1')).toEqual(['1d20+6', '1d6+4']);
  });

  it('has the mastery that was chosen for its base weapon, which the list of masteries names once', () => {
    const dagger = id('weapon:dagger');
    const { action, stats, roll } = carrying({
      classId: 'fighter',
      items: [magic('dagger-1'), magic('dagger-2')],
      mastered: [dagger],
    });

    expect(action('dagger-1').marks).toEqual([
      { label: expect.anything(), entry: id('rule:weapon-mastery-nick') },
    ]);
    expect(roll('dagger-2-attack').notes).toContain('Nick');
    expect(stats.texts!.weaponMasteries!.en).toBe(`Dagger (Nick): ${masteryTexts.nick!.en}`);
  });

  it('has no mastery when another weapon was chosen', () => {
    const { action } = carrying({
      classId: 'fighter',
      items: [magic('dagger-1')],
      mastered: [id('weapon:greatsword')],
    });

    expect(action('dagger-1').marks).toBeUndefined();
  });
});

describe('equipped magic armor', () => {
  it('Chain Mail +1 gives 17 without Dexterity and Disadvantage on Stealth', () => {
    const { stats, roll } = carrying({ classId: 'fighter', items: [magic('chain-mail-1')] });

    expect(stats.values.armorClass).toBe(17);
    expect(stats.values['speed.walk']).toBe(30);
    expect(roll('skill-stealth').dice).toBe('2d20kl1+3');
  });

  it('Chain Mail +1 slows a character with less than Strength 13', () => {
    const { stats } = carrying({ classId: 'fighter', items: [magic('chain-mail-1')], abilities: { str: 12 } });

    expect(stats.values['speed.walk']).toBe(20);
  });

  it('Scale Mail +2 counts no more than 2 of the Dexterity modifier', () => {
    expect(carrying({ classId: 'fighter', items: [magic('scale-mail-2')] }).stats.values.armorClass).toBe(14 + 2 + 2);
  });

  it('Shield +2 adds 2 + 2 with training, and nothing without', () => {
    expect(carrying({ classId: 'fighter', items: [magic('shield-2')] }).stats.values.armorClass).toBe(10 + 3 + 4);
    expect(carrying({ classId: 'wizard', items: [magic('shield-2')] }).stats.values.armorClass).toBe(10 + 3);
  });

  it('without training blocks spells and gives Disadvantage', () => {
    const { stats, roll } = carrying({ classId: 'wizard', items: [magic('chain-mail-1')] });

    expect(stats.texts!.armorTraining!.en).toContain('no spells can be cast');
    expect(roll('check-str').dice).toBe('2d20kl1+2');
  });

  it('shares the places for one armor and one shield with other armor', () => {
    const { stats } = carrying({
      classId: 'fighter',
      items: [magic('chain-mail-1'), id('armor:plate'), magic('shield-1'), id('armor:shield')],
    });
    const rows = Object.values(stats.inventory!).map((row) =>
      'entry' in row ? { equipped: row.equipped ?? false, slot: row.slot } : row,
    );

    expect(rows).toEqual([
      { equipped: true, slot: 'armor' },
      { equipped: false, slot: 'armor' },
      { equipped: true, slot: 'shield' },
      { equipped: false, slot: 'shield' },
    ]);
    expect(stats.values.armorClass).toBe(17 + 3);
  });
});

describe('equipped magic ammunition', () => {
  const longbow = id('weapon:longbow');

  it('Arrow +1 adds its bonus to attack and damage of the Longbow and is marked there', () => {
    const { attack, action } = carrying({ classId: 'fighter', items: [longbow, magic('arrow-1')] });

    expect(attack('longbow')).toEqual(['1d20+6', '1d8+4']);
    expect(action('longbow').marks).toEqual([{ label: { en: 'Arrow +1', de: 'Pfeil +1' }, entry: magic('arrow-1') }]);
  });

  it('adds to the bonus of a magic bow', () => {
    const { attack } = carrying({ classId: 'fighter', items: [magic('longbow-1'), magic('arrow-1')] });

    expect(attack('longbow-1')).toEqual(['1d20+7', '1d8+5']);
  });

  it('counts and is marked for a magic bow of a pack without data on its ammunition, whose base names it by slug', () => {
    const base = packEntries.find((entry) => entry.id === longbow)!;
    const plain = { ...base, id: id('weapon:glass-bow'), data: { ...base.data, ammunition: 'arrow' } };
    const rolls = JSON.parse(JSON.stringify(base.rolls).replaceAll(longbow, plain.id)) as Entry['rolls'];
    const glimmering: Entry = {
      id: magic('glimmer-bow'),
      type: 'magic-item',
      name: { en: 'Glimmer Bow' },
      data: { baseWeapon: plain.id, baseCategory: 'martial' },
      rolls,
    };
    const { attack, action } = carrying({
      classId: 'fighter',
      items: [glimmering.id, magic('arrow-1')],
      extra: [{ ...plain, rolls }, glimmering],
    });

    expect(attack('glimmer-bow')).toEqual(['1d20+6', '1d8+4']);
    expect(action('glimmer-bow').marks).toEqual([expect.objectContaining({ entry: magic('arrow-1') })]);
  });

  it('counts once, with the highest bonus', () => {
    const { attack, action } = carrying({
      classId: 'fighter',
      items: [longbow, magic('arrow-1'), magic('arrow-3'), magic('arrow-2')],
    });

    expect(attack('longbow')).toEqual(['1d20+8', '1d8+6']);
    expect(action('longbow').marks).toEqual([{ label: { en: 'Arrow +3', de: 'Pfeil +3' }, entry: magic('arrow-3') }]);
  });

  it('does not count for a weapon with other ammunition or with none', () => {
    const { attack, action } = carrying({
      classId: 'fighter',
      items: [id('weapon:light-crossbow'), id('weapon:dagger'), magic('arrow-1')],
    });

    expect(attack('light-crossbow')).toEqual(['1d20+5', '1d8+3']);
    expect(attack('dagger')).toEqual(['1d20+5', '1d4+3']);
    expect(action('light-crossbow').marks).toBeUndefined();
  });

  it('does not count until it is equipped', () => {
    const character = armored({ classId: 'fighter', weapons: ['longbow'] });
    const inventory = {
      bow: { entry: longbow, quantity: 1, equipped: true },
      arrows: { entry: magic('arrow-1'), quantity: 20, equipped: false },
    };

    const rolls = describeRolls({ character: { ...character, play: { inventory } } }, testHost());

    expect(rolls.find(({ id: roll }) => roll === 'longbow-attack')!.dice).toBe('1d20+5');
  });
});
