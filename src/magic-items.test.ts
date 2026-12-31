import { describe, expect, it } from 'vitest';

import type { CharacterDraft, DerivedStats, Entry, InventoryItem } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { describeRolls } from './describe';
import { deriveStats, prerequisiteValues } from './stats';
import { armored, type Armored } from './test/armored';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';

const id = (local: string) => `dnd-2024:${local}`;
const charm = (slug: string, data: object, rest: Partial<Entry> = {}): Entry => ({
  id: id(`magic-item:${slug}`),
  type: 'magic-item',
  name: { en: slug },
  data: { attunement: true, ...data },
  ...rest,
});

const glassCharms = ['a', 'b', 'c', 'd'].map((letter) =>
  charm(`glass-charm-${letter}`, { valueRules: [{ kind: 'bonus', targets: ['armorClass'], amount: 1 }] }),
);
const host = testHost({ extra: glassCharms });

type State = 'attuned' | 'equipped' | 'carried' | 'attuned-only';
type Wearer = Partial<Armored> & { items?: Record<string, State>; rows?: Record<string, InventoryItem> };

function rowOf(slug: string, state: State): InventoryItem {
  const isAttuned = state === 'attuned' || state === 'attuned-only';
  return {
    entry: slug.includes(':') ? id(slug) : id(`magic-item:${slug}`),
    quantity: 1,
    equipped: state === 'attuned' || state === 'equipped',
    ...(isAttuned ? { states: { attuned: true } } : {}),
  };
}

function wearing({ items = {}, rows, overrides, ...rest }: Wearer) {
  const inventory = rows ?? Object.fromEntries(Object.entries(items).map(([slug, state]) => [slug, rowOf(slug, state)]));
  const character: CharacterDraft = {
    ...armored({ classId: 'fighter', ...rest }),
    play: { inventory, ...(overrides ? { overrides } : {}) },
  };
  const stats: DerivedStats = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const roll = (rollId: string) => rolls.find((found) => found.id === rollId);
  return {
    character,
    stats,
    values: stats.values,
    roll,
    effects: stats.texts!.itemEffects,
    inactive: stats.texts!.inactiveItems,
    attack: (slug: string) => {
      const { dice, damage } = roll(`${slug}-attack`)!;
      return [dice, ...damage!.map((part) => part.text)];
    },
    action: (slug: string) => stats.actions!.find((found) => found.id === slug),
  };
}

type Kind = { item: string; value: string; on: number; off: number | undefined; as?: Partial<Armored> };

const needsAttunement: Kind[] = [
  { item: 'ring-of-protection', value: 'armorClass', on: 14, off: 13 },
  { item: 'ring-of-protection', value: 'save.wis', on: 3, off: 2 },
  { item: 'cloak-of-protection', value: 'save.cha', on: 1, off: 0 },
  { item: 'gauntlets-of-ogre-power', value: 'str', on: 19, off: 14 },
  { item: 'gauntlets-of-ogre-power', value: 'save.str', on: 6, off: 4 },
  { item: 'headband-of-intellect', value: 'skill.arcana', on: 4, off: 1 },
  { item: 'belt-of-giant-strength-storm', value: 'str', on: 29, off: 14 },
  { item: 'belt-of-dwarvenkind', value: 'con', on: 16, off: 14 },
  { item: 'ioun-stone-agility', value: 'dex', on: 18, off: 16 },
  { item: 'ioun-stone-mastery', value: 'proficiencyBonus', on: 3, off: 2 },
  { item: 'ioun-stone-mastery', value: 'save.str', on: 5, off: 4 },
  { item: 'cloak-of-the-manta-ray', value: 'speed.swim', on: 60, off: undefined },
  { item: 'ring-of-elemental-command-air', value: 'speed.fly', on: 30, off: undefined },
  { item: 'brooch-of-shielding', value: 'resistance.force', on: 1, off: undefined },
  { item: 'periapt-of-proof-against-poison', value: 'conditionImmunity.poisoned', on: 1, off: undefined },
  { item: 'robe-of-eyes', value: 'senses.truesight', on: 120, off: undefined },
  { item: 'dragon-scale-mail-black', value: 'resistance.acid', on: 1, off: undefined },
  { item: 'armor-of-resistance-chain-mail-fire', value: 'resistance.fire', on: 1, off: undefined },
  { item: 'armor-of-vulnerability-plate-slashing', value: 'resistance.slashing', on: 1, off: undefined },
  { item: 'stone-of-good-luck-luckstone', value: 'skill.stealth', on: 4, off: 3 },
  { item: 'stone-of-good-luck-luckstone', value: 'initiative', on: 4, off: 3 },
  { item: 'bracers-of-defense', value: 'armorClass', on: 15, off: 13 },
  { item: 'robe-of-the-archmagi', value: 'armorClass', on: 18, off: 13, as: { classId: 'wizard' } },
  { item: 'robe-of-the-archmagi', value: 'spellSaveDc', on: 13, off: 11, as: { classId: 'wizard' } },
  { item: 'wand-of-the-war-mage-2', value: 'spellAttack', on: 5, off: 3, as: { classId: 'wizard' } },
  { item: 'staff-of-power', value: 'spellAttack', on: 5, off: 3, as: { classId: 'wizard' } },
];

const needsNone: Kind[] = [
  { item: 'gloves-of-thievery', value: 'skill.sleightOfHand', on: 8, off: 3 },
  { item: 'goggles-of-night', value: 'senses.darkvision', on: 60, off: undefined },
  { item: 'ring-of-swimming', value: 'speed.swim', on: 40, off: undefined },
  { item: 'ring-of-resistance-cold', value: 'resistance.cold', on: 1, off: undefined },
];

describe('a value that a magic item changes', () => {
  it.each(needsAttunement)('$value of $item needs both the item in use and attunement', ({ item, value, on, off, as }) => {
    const inState = (state: State) => wearing({ ...as, items: { [item]: state } }).values[value];

    expect(inState('attuned')).toBe(on);
    expect(inState('equipped')).toBe(off);
    expect(inState('attuned-only')).toBe(off);
    expect(inState('carried')).toBe(off);
  });

  it.each(needsNone)('$value of $item needs only the item in use', ({ item, value, on, off }) => {
    expect(wearing({ items: { [item]: 'equipped' } }).values[value]).toBe(on);
    expect(wearing({ items: { [item]: 'carried' } }).values[value]).toBe(off);
  });

  it('adds up over different items', () => {
    const { values } = wearing({ items: { 'ring-of-protection': 'attuned', 'cloak-of-protection': 'attuned' } });

    expect(values.armorClass).toBe(15);
    expect(values['save.dex']).toBe(5);
  });

  it('counts the best of two variants of the same item', () => {
    const { values } = wearing({
      classId: 'wizard',
      items: { 'wand-of-the-war-mage-1': 'attuned', 'wand-of-the-war-mage-3': 'attuned' },
    });

    expect(values.spellAttack).toBe(6);
  });

  it('adds up all rules of one item', () => {
    const amounts = [{ value: 'proficiencyBonus' }, { value: 'conModifier' }];
    const valueRules = amounts.map((amount) => ({ kind: 'bonus', targets: ['armorClass'], amount }));
    const extra = [charm('glass-shell', { valueRules })];
    const character = { ...armored({ classId: 'fighter' }), play: { inventory: { shell: rowOf('glass-shell', 'attuned') } } };

    expect(deriveStats(character, testHost({ extra })).values.armorClass).toBe(13 + 2 + 2);
  });

  it('gives no spell values to a character without spells', () => {
    const { values } = wearing({ items: { 'talisman-of-pure-good': 'attuned' } });

    expect(values).not.toHaveProperty('spellAttack');
  });

  it('loses against a value set by hand', () => {
    const { values, effects } = wearing({
      items: { 'ring-of-protection': 'attuned', 'gauntlets-of-ogre-power': 'attuned' },
      overrides: { armorClass: 11, str: 12 },
    });

    expect(values.armorClass).toBe(11);
    expect(values.str).toBe(12);
    expect(values.strModifier).toBe(1);
    expect(effects!.en).toBe('Saving Throws: +1 (Ring of Protection)');
  });

  it('is not named when every saving throw is set by hand', () => {
    const saves = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((ability) => [`save.${ability}`, 0]);
    const { effects } = wearing({ items: { 'ring-of-protection': 'attuned' }, overrides: Object.fromEntries(saves) });

    expect(effects!.en).toBe('Armor Class: +1 (Ring of Protection)');
  });
});

describe('an ability score of a magic item', () => {
  it('does not lower a higher score', () => {
    const { values, effects } = wearing({ abilities: { str: 20 }, items: { 'gauntlets-of-ogre-power': 'attuned' } });

    expect(values.str).toBe(20);
    expect(effects).toBeUndefined();
  });

  it('increases to 20 at most and leaves a higher score', () => {
    const con = (score: number) =>
      wearing({ abilities: { con: score }, items: { 'belt-of-dwarvenkind': 'attuned' } }).values.con;

    expect([con(18), con(19), con(20), con(22)]).toEqual([20, 20, 20, 22]);
  });

  it('counts for hit points, carrying capacity and weapons', () => {
    const items = { 'amulet-of-health': 'attuned', 'gauntlets-of-ogre-power': 'attuned', 'mace-of-smiting': 'equipped' } as const;
    const { stats, values, attack } = wearing({ items });

    expect(stats.resources!.hitPoints!.max).toBe(14);
    expect(values.carryingCapacity).toBe(19 * 15);
    expect(attack('mace-of-smiting')).toEqual(['1d20+7', '1d6+5 bludgeoning']);
  });

  it('is not the score that a prerequisite of a choice asks for', () => {
    const { character } = wearing({ items: { 'gauntlets-of-ogre-power': 'attuned' } });

    expect(deriveStats(character, host).values.str).toBe(19);
    expect(prerequisiteValues(activeCharacter(character, host)).str).toBe(14);
  });

  it('of the gauntlets gets 4 higher with the Hammer of Thunderbolts, and only while they count', () => {
    const strength = (gauntlets: State) =>
      wearing({ items: { 'gauntlets-of-ogre-power': gauntlets, 'hammer-of-thunderbolts-warhammer': 'attuned' } });

    expect(strength('attuned').values.str).toBe(23);
    expect(strength('attuned').effects!.en).toBe('Strength: 23 (Gauntlets of Ogre Power, Hammer of Thunderbolts (Warhammer))');
    expect(strength('equipped').values.str).toBe(14);
  });

  it('names only the item that sets the score when it is higher than a bonus', () => {
    const items = { 'ioun-stone-strength': 'attuned', 'belt-of-giant-strength-hill': 'attuned' } as const;

    expect(wearing({ items }).effects!.en).toBe('Strength: 21 (Belt of Giant Strength (hill))');
  });

  it('of a belt with the hammer ends at 30', () => {
    const items = { 'belt-of-giant-strength-storm': 'attuned', 'hammer-of-thunderbolts-maul': 'attuned' } as const;

    expect(wearing({ items }).values.str).toBe(30);
  });
});

describe('the places for attunement', () => {
  const charms = (...states: State[]) =>
    Object.fromEntries(states.map((state, index) => [`glass-charm-${'abcd'[index]!}`, state]));

  it('are three, and a fourth item has no effect', () => {
    const { values, stats, inactive } = wearing({ items: charms('attuned', 'attuned', 'attuned', 'attuned') });

    expect(values.armorClass).toBe(13 + 3);
    expect(stats.resources!.attunement!.max).toBe(3);
    expect(inactive!.en).toBe('glass-charm-d (attuned to too many items)');
  });

  it('are taken by an attuned item that is not worn', () => {
    const { values } = wearing({ items: charms('attuned-only', 'attuned', 'attuned', 'attuned') });

    expect(values.armorClass).toBe(13 + 2);
  });

  it('are four for a Thief from level 13', () => {
    const thief = (level: number) =>
      wearing({
        classId: 'rogue',
        level,
        choices: { [id('feature:rogue-subclass#subclass')]: { entries: [id('subclass:thief')] } },
        owned: ['subclass:thief'],
        items: charms('attuned', 'attuned', 'attuned', 'attuned'),
      });

    expect(thief(12).stats.resources!.attunement!.max).toBe(3);
    expect(thief(12).values.armorClass).toBe(13 + 3);
    expect(thief(13).stats.resources!.attunement!.max).toBe(4);
    expect(thief(13).values.armorClass).toBe(13 + 4);
  });

  it('open no item for a character whose other item has no place', () => {
    const thrower = (...first: string[]) => {
      const worn = [...first, 'dwarven-thrower', 'belt-of-dwarvenkind'];
      return wearing({ items: Object.fromEntries(worn.map((slug) => [slug, 'attuned'])) }).attack('dwarven-thrower')[0];
    };

    expect(thrower('ring-of-protection')).toBe('1d20+7');
    expect(thrower('ring-of-protection', 'cloak-of-protection')).toBe('1d20+4');
  });

  it('follow a number set by hand', () => {
    const items = charms('attuned', 'attuned', 'attuned', 'attuned');

    expect(wearing({ items, overrides: { 'attunement.max': 1 } }).values.armorClass).toBe(13 + 1);
    expect(wearing({ items, overrides: { 'attunement.max': 4 } }).values.armorClass).toBe(13 + 4);
  });

  it('take two copies of an item as one, whose effect counts once', () => {
    const copy = rowOf('ring-of-protection', 'attuned');
    const rows = { one: copy, two: copy, a: rowOf('glass-charm-a', 'attuned'), b: rowOf('glass-charm-b', 'attuned') };

    expect(wearing({ rows }).values.armorClass).toBe(13 + 1 + 2);
  });

  it('do not join the attunement of one copy with the use of another', () => {
    const rows = { one: rowOf('ring-of-protection', 'attuned-only'), two: rowOf('ring-of-protection', 'equipped') };

    expect(wearing({ rows }).values.armorClass).toBe(13);
  });
});

describe('an item that a class cannot attune to', () => {
  it('has no effect and takes no place', () => {
    const { values, inactive } = wearing({
      items: {
        'robe-of-the-archmagi': 'attuned',
        'glass-charm-a': 'attuned',
        'glass-charm-b': 'attuned',
        'glass-charm-c': 'attuned',
      },
    });

    expect(values.armorClass).toBe(13 + 3);
    expect(inactive).toEqual({
      en: 'Robe of the Archmagi (attunement not possible)',
      de: expect.stringContaining('(Einstimmung nicht möglich)') as string,
    });
  });
});

describe('the Armor Class', () => {
  const bracers = { 'bracers-of-defense': 'attuned' } as const;
  const together: { with: string; items: Record<string, State>; armorClass: number }[] = [
    { with: 'nothing else', items: {}, armorClass: 15 },
    { with: 'a shield', items: { 'armor:shield': 'equipped' }, armorClass: 15 },
    { with: 'leather armor', items: { 'armor:leather': 'equipped' }, armorClass: 14 },
  ];

  it.each(together)('of the Bracers of Defense with $with is $armorClass', ({ items, armorClass }) => {
    expect(wearing({ items: { ...bracers, ...items } }).values.armorClass).toBe(armorClass);
  });

  it('says why the bracers do not count', () => {
    const { inactive, stats } = wearing({ items: { ...bracers, 'armor:shield': 'equipped' } });

    expect(inactive).toEqual({
      en: 'Bracers of Defense (only without armor and shield)',
      de: expect.stringContaining('(nur ohne Rüstung und Schild)') as string,
    });
    expect(stats.texts!.inactiveFeatures).toBeUndefined();
  });

  it('is the best formula, with the bonuses of other items', () => {
    const robe = { 'robe-of-the-archmagi': 'attuned', 'ring-of-protection': 'attuned' } as const;
    const mage = (abilities: Armored['abilities'], owned: string[] = []) =>
      wearing({ classId: 'wizard', abilities, owned, items: robe }).values.armorClass;

    expect(mage({ dex: 14 })).toBe(15 + 2 + 1);
    expect(mage({ dex: 14, con: 18 }, ['feature:barbarian-unarmored-defense'])).toBe(15 + 2 + 1);
    expect(mage({ dex: 14, con: 24 }, ['feature:barbarian-unarmored-defense'])).toBe(10 + 2 + 7 + 1);
  });

  it('of the robe does not count in armor', () => {
    const items = { 'robe-of-the-archmagi': 'attuned', 'armor:leather': 'equipped' } as const;

    expect(wearing({ classId: 'wizard', items }).values.armorClass).toBe(14);
  });

  it.each([
    { item: 'demon-armor-plate', state: 'attuned', armorClass: 19 },
    { item: 'demon-armor-plate', state: 'equipped', armorClass: 18 },
    { item: 'dwarven-plate-plate', state: 'equipped', armorClass: 20 },
    { item: 'glamoured-studded-leather', state: 'equipped', armorClass: 12 + 3 + 1 },
    { item: 'dragon-scale-mail', state: 'attuned', armorClass: 14 + 2 + 1 },
    { item: 'shield-of-the-cavalier', state: 'attuned', armorClass: 13 + 4 },
    { item: 'shield-of-the-cavalier', state: 'equipped', armorClass: 13 + 2 },
  ] as const)('of $item, $state, is $armorClass', ({ item, state, armorClass }) => {
    expect(wearing({ items: { [item]: state } }).values.armorClass).toBe(armorClass);
  });
});

describe('armor with less of a burden', () => {
  it('of mithral needs no Strength and leaves Stealth alone', () => {
    const { values, roll } = wearing({ items: { 'mithral-armor-plate': 'equipped' } });

    expect(values['speed.walk']).toBe(30);
    expect(roll('skill-stealth')!.dice).toBe('1d20+3');
  });

  it('counts the Elven Chain as armor that everyone is trained with', () => {
    const { stats, values } = wearing({ classId: 'wizard', items: { 'elven-chain-chain-mail': 'equipped' } });

    expect(values.armorClass).toBe(17);
    expect(stats.texts!.armorTraining).toBeUndefined();
  });

  it('keeps the Speed with the Boots of Striding and Springing', () => {
    const items = { 'armor:plate': 'equipped', 'boots-of-striding-and-springing': 'attuned' } as const;

    expect(wearing({ items: { 'armor:plate': 'equipped' } }).values['speed.walk']).toBe(20);
    const { values, stats, effects } = wearing({ items });
    expect(values['speed.walk']).toBe(30);
    expect(stats.texts!.armorStrength).toBeUndefined();
    expect(effects!.en).toBe('Speed: not reduced by armor (Boots of Striding and Springing)');
  });
});

describe('the attacks', () => {
  it.each([
    { item: 'holy-avenger-longsword', classId: 'paladin', state: 'attuned', attack: ['1d20+7', '1d8+5 slashing', '1d10+5 slashing'] },
    { item: 'holy-avenger-longsword', classId: 'paladin', state: 'equipped', attack: ['1d20+4', '1d8+2 slashing', '1d10+2 slashing'] },
    { item: 'holy-avenger-longsword', classId: 'fighter', state: 'attuned', attack: ['1d20+4', '1d8+2 slashing', '1d10+2 slashing'] },
    { item: 'frost-brand-rapier', classId: 'fighter', state: 'attuned', attack: ['1d20+5', '1d8+3 piercing', '1d6 cold'] },
    { item: 'frost-brand-rapier', classId: 'fighter', state: 'equipped', attack: ['1d20+5', '1d8+3 piercing'] },
    { item: 'vicious-weapon-dagger', classId: 'fighter', state: 'equipped', attack: ['1d20+5', '1d4+3 piercing', '2d6 piercing'] },
    { item: 'dagger-of-venom', classId: 'fighter', state: 'equipped', attack: ['1d20+6', '1d4+4 piercing'] },
    { item: 'sun-blade', classId: 'rogue', state: 'attuned', attack: ['1d20+7', '1d8+5 radiant', '1d10+5 radiant'] },
    { item: 'sun-blade', classId: 'wizard', state: 'attuned', attack: ['1d20+5', '1d8+5 radiant', '1d10+5 radiant'] },
    { item: 'energy-bow-longbow', classId: 'fighter', state: 'attuned', attack: ['1d20+6', '1d8+4 force'] },
    { item: 'staff-of-power', classId: 'wizard', state: 'attuned', attack: ['1d20+6', '1d6+4 bludgeoning', '1d8+4 bludgeoning'] },
    { item: 'staff-of-power', classId: 'fighter', state: 'attuned', attack: ['1d20+4', '1d6+2 bludgeoning', '1d8+2 bludgeoning'] },
  ] as const)('of a $classId with $item, $state', ({ item, classId, state, attack }) => {
    expect(wearing({ classId, items: { [item]: state } }).attack(item)).toEqual(attack);
  });

  it('with a bow get the damage and the proficiency of the Bracers of Archery, which are named', () => {
    const archer = (state: State) =>
      wearing({ classId: 'wizard', items: { 'weapon:longbow': 'equipped', 'bracers-of-archery': state } });

    expect(archer('attuned').attack('longbow')).toEqual(['1d20+5', '1d8+5 piercing']);
    expect(archer('attuned').action('longbow')!.marks!.map(({ label }) => label.en)).toContain('Bracers of Archery');
    expect(archer('equipped').attack('longbow')).toEqual(['1d20+3', '1d8+3 piercing']);
  });

  it('with the Energy Bow do not use magic arrows, but with the bow alone they do', () => {
    const archer = (state: State) => wearing({ items: { 'energy-bow-longbow': state, 'arrow-3': 'equipped' } });

    expect(archer('attuned').attack('energy-bow-longbow')).toEqual(['1d20+6', '1d8+4 force']);
    expect(archer('attuned').action('energy-bow-longbow')!.marks ?? []).not.toContainEqual(
      expect.objectContaining({ label: { en: 'Arrow +3', de: 'Pfeil +3' } }),
    );
    expect(archer('equipped').attack('energy-bow-longbow')).toEqual(['1d20+8', '1d8+6 piercing']);
  });

  it.each(['dwarven-plate-plate', 'sentinel-shield', 'ring-of-protection'])('do not list %s, which has none', (item) => {
    for (const state of ['attuned', 'equipped'] as const) {
      expect(wearing({ items: { [item]: state } }).action(item)).toBeUndefined();
    }
  });

  it('without a weapon get the claws of the Demon Armor', () => {
    const strike = (state: State) => {
      const { roll } = wearing({ items: { 'demon-armor-plate': state } });
      const { dice, damage } = roll('unarmed-strike')!;
      return [dice, damage![0]!.text];
    };

    expect(strike('attuned')).toEqual(['1d20+5', '1d8+3 slashing']);
    expect(strike('equipped')).toEqual(['1d20+4', '3 bludgeoning']);
  });

  it('lose the magic of a weapon that is not attuned, but not the weapon', () => {
    const { action, inactive } = wearing({ items: { 'sword-of-wounding-greatsword': 'equipped' } });

    expect(action('sword-of-wounding-greatsword')).toBeDefined();
    expect(inactive!.en).toBe('Sword of Wounding (Greatsword) (not attuned)');
  });
});

describe('the curse and the languages of SRD items', () => {
  const known = (stats: DerivedStats, language: string) =>
    stats.entries!.some((entry) => entry.id === id(`language:${language}`));

  it.each(['battleaxe', 'greataxe', 'halberd'])('gives Disadvantage with other weapons to the Berserker Axe %s', (base) => {
    const axe = `berserker-axe-${base}`;
    const { roll } = wearing({ items: { [axe]: 'attuned', 'weapon:longbow': 'equipped' } });
    const { roll: unattuned } = wearing({ items: { [axe]: 'equipped', 'weapon:longbow': 'equipped' } });

    expect(roll('longbow-attack')!.dice).toBe('2d20kl1+5');
    expect(roll(`${axe}-attack`)!.dice).toBe('1d20+5');
    expect(unattuned('longbow-attack')!.dice).toBe('1d20+5');
  });

  const demonArmors = packEntries.filter(({ data }) => (data as { base?: string } | undefined)?.base === id('magic-item:demon-armor'));

  it.each([
    ...demonArmors.map(({ id: armor }) => ({ item: armor.split(':')[2]!, language: 'abyssal' })),
    { item: 'belt-of-dwarvenkind', language: 'dwarvish' },
  ])('teaches $language while $item is attuned', ({ item, language }) => {
    expect(known(wearing({ items: { [item]: 'attuned' } }).stats, language)).toBe(true);
    expect(known(wearing({ items: { [item]: 'equipped' } }).stats, language)).toBe(false);
  });

  it('has a Demon Armor of every armor', () => {
    expect(demonArmors).toHaveLength(12);
  });
});

describe('the rolls', () => {
  it('have the advantage of an item that counts', () => {
    const stealth = (state: State) => wearing({ items: { 'cloak-of-elvenkind': state } }).roll('skill-stealth')!;

    expect(stealth('attuned').dice).toBe('2d20kh1+3');
    expect(stealth('attuned').circumstance!.reason).toBe('Cloak of Elvenkind');
    expect(stealth('equipped').dice).toBe('1d20+3');
  });

  it('add the Stone of Good Luck to every ability check, also to one without a skill', () => {
    const { roll, character } = wearing({ items: { 'stone-of-good-luck-luckstone': 'attuned' } });

    expect(roll('check-str')!.modifier).toBe(3);
    expect(roll('skill-arcana')!.modifier).toBe(2);
    expect(roll('save-int')!.modifier).toBe(2);
    expect(describeRolls({ rolls: [{ id: 'x', type: 'check', stat: 'str' }], character }, host)[0]!.modifier).toBe(3);
  });
});

describe('the text about the effects', () => {
  it('names each value, how it changes, and the item, in both languages', () => {
    const { effects } = wearing({
      items: {
        'ring-of-protection': 'attuned',
        'gauntlets-of-ogre-power': 'attuned',
        'bracers-of-defense': 'attuned',
        'gloves-of-thievery': 'equipped',
        'goggles-of-night': 'equipped',
        'boots-of-elvenkind': 'equipped',
      },
    });

    expect(effects!.en!.split('\n').sort()).toEqual([
      'Armor Class: +2 (Bracers of Defense), +1 (Ring of Protection)',
      'Darkvision: +60 ft. (Goggles of Night)',
      'Saving Throws: +1 (Ring of Protection)',
      'Sleight of Hand: +5 (Gloves of Thievery)',
      'Stealth: Advantage (Boots of Elvenkind)',
      'Strength: 19 (Gauntlets of Ogre Power)',
    ]);
    expect(effects!.de).toContain('Rüstungsklasse: +2 (');
    expect(effects!.de).toContain('Stärke: 19 (');
    expect(effects!.de).toContain('Dunkelsicht: +60 Fuß (');
    expect(effects!.de).toContain('Heimlichkeit: Vorteil (');
  });

  it('names the formula and the magic of armor and shield', () => {
    const robe = wearing({ classId: 'wizard', items: { 'robe-of-the-archmagi': 'attuned' } });
    const steel = wearing({ items: { 'plate-1': 'equipped', 'shield-2': 'equipped' } });

    expect(robe.effects!.en).toContain('Armor Class: 18 (Robe of the Archmagi)');
    expect(steel.effects!.en).toBe('Armor Class: +1 (Plate Armor +1), +2 (Shield +2)');
  });

  it('names a resistance without a number', () => {
    expect(wearing({ items: { 'brooch-of-shielding': 'attuned' } }).effects!.en).toBe(
      'Resistance to Force (Brooch of Shielding)',
    );
  });

  it('does not exist for a character without magic items', () => {
    const { effects, inactive } = wearing({ items: { 'weapon:longsword': 'equipped' } });

    expect(effects).toBeUndefined();
    expect(inactive).toBeUndefined();
  });
});
