import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { type Armored, armored, resolved, sheetOf } from './test/armored';
import { testHost } from './test/characters';

type Body = 'no armor' | 'leather' | 'scale-mail' | 'chain-mail';
type Training = 'none' | 'light' | 'light and shields' | 'medium and shields' | 'all';

const trained: Record<Training, { bodies: Body[]; hasShield: boolean }> = {
  none: { bodies: ['no armor'], hasShield: false },
  light: { bodies: ['no armor', 'leather'], hasShield: false },
  'light and shields': { bodies: ['no armor', 'leather'], hasShield: true },
  'medium and shields': { bodies: ['no armor', 'leather', 'scale-mail'], hasShield: true },
  all: { bodies: ['no armor', 'leather', 'scale-mail', 'chain-mail'], hasShield: true },
};

const classes: {
  classId: string;
  training: Training;
  casts: boolean;
  unarmored: number;
  unarmoredShield?: number;
}[] = [
  { classId: 'barbarian', training: 'medium and shields', casts: false, unarmored: 15 },
  { classId: 'bard', training: 'light', casts: true, unarmored: 13 },
  { classId: 'cleric', training: 'medium and shields', casts: true, unarmored: 13 },
  { classId: 'druid', training: 'light and shields', casts: true, unarmored: 13 },
  { classId: 'fighter', training: 'all', casts: false, unarmored: 13 },
  { classId: 'monk', training: 'none', casts: false, unarmored: 15, unarmoredShield: 13 },
  { classId: 'paladin', training: 'all', casts: true, unarmored: 13 },
  { classId: 'ranger', training: 'medium and shields', casts: true, unarmored: 13 },
  { classId: 'rogue', training: 'light', casts: false, unarmored: 13 },
  { classId: 'sorcerer', training: 'none', casts: true, unarmored: 13 },
  { classId: 'warlock', training: 'light', casts: true, unarmored: 13 },
  { classId: 'wizard', training: 'none', casts: true, unarmored: 13 },
];

const armoredClass: Record<Exclude<Body, 'no armor'>, number> = { leather: 14, 'scale-mail': 16, 'chain-mail': 16 };
const bodies: Body[] = ['no armor', 'leather', 'scale-mail', 'chain-mail'];

const spellAttack: Roll = { id: 'bolt', type: 'attack', stat: 'spellAttack' };

const table = classes.flatMap((found) =>
  bodies.flatMap((body) => [false, true].map((shield) => ({ ...found, body, shield }))),
);

function wear(body: Body, shield: boolean) {
  return [...(body === 'no armor' ? [] : [body]), ...(shield ? ['shield'] : [])];
}

describe('armor and shield for every class', () => {
  it.each(table)('$classId in $body, shield $shield', (row) => {
    const { classId, training, casts, body, shield, unarmored, unarmoredShield } = row;
    const character: Armored = { classId, wear: wear(body, shield) };
    const isTrained = trained[training].bodies.includes(body);
    const bare = shield ? (unarmoredShield ?? unarmored) : unarmored;
    const base = body === 'no armor' ? bare : armoredClass[body];

    const sheet = sheetOf(character);

    expect(sheet.armorClass).toBe(base + (shield && trained[training].hasShield ? 2 : 0));
    expect(sheet.speed).toBe(30);
    const dice = isTrained ? '1d20' : '2d20kl1';
    expect([sheet.roll('check-str').dice, sheet.roll('check-dex').dice, sheet.roll('check-wis').dice]).toEqual([
      `${dice}+2`,
      `${dice}+3`,
      '1d20+2',
    ]);
    expect(sheet.texts.armorTraining?.en.includes('no spells can be cast') ?? false).toBe(!isTrained);
    if (casts) {
      expect(resolved(character, spellAttack).total === null).toBe(!isTrained);
    }
  });

  it.each([
    { classId: 'cleric', order: 'divine-order', picked: 'protector', body: 'chain-mail', armorClass: 16 },
    { classId: 'druid', order: 'primal-order', picked: 'warden', body: 'scale-mail', armorClass: 16 },
  ])('gives $classId the training of $picked', ({ classId, order, picked, body, armorClass }) => {
    const choices = { [`dnd-2024:feature:${classId}-${order}#${order}`]: { options: [picked] } };

    const sheet = sheetOf({ classId, wear: [body], choices });

    expect(sheet.armorClass).toBe(armorClass);
    expect(sheet.texts.armorTraining).toBeUndefined();
    expect(sheet.roll('check-dex').dice).toBe('1d20+3');
  });
});

const monk: Armored = { classId: 'monk', abilities: { str: 12, dex: 16, wis: 16 }, weapons: ['spear'] };
const monkInArmor: Armored = { ...monk, wear: ['leather', 'shield'] };

const spearOf = (character: Armored) => {
  const { roll } = sheetOf(character);
  return [roll('spear-attack').dice, roll('spear-attack').damage![0]!.dice];
};

describe('a level 1 monk with a spear', () => {
  it('loses armor class, martial arts and the single die in leather armor with a shield', () => {
    const sheet = sheetOf(monkInArmor);

    expect(sheet.armorClass).toBe(14);
    expect(spearOf(monkInArmor)).toEqual(['2d20kl1+3', '1d6+1']);
    expect(
      sheet.rolls.filter(({ stat }) => stat === 'STR' || stat === 'DEX').filter(({ dice }) => !/^2d20kl1/.test(dice!)),
    ).toEqual([]);
  });

  it('has them without armor and shield', () => {
    expect(sheetOf(monk).armorClass).toBe(16);
    expect(spearOf(monk)).toEqual(['1d20+5', '1d6+3']);
  });

  it('loses armor class and martial arts but not the single die with only the shield', () => {
    const withShield = { ...monk, wear: ['shield'] };

    expect(sheetOf(withShield).armorClass).toBe(13);
    expect(spearOf(withShield)).toEqual(['1d20+3', '1d6+1']);
  });
});

describe('Martial Arts', () => {
  it.each([
    { level: 1, die: '1d6' },
    { level: 5, die: '1d8' },
    { level: 11, die: '1d10' },
    { level: 17, die: '1d12' },
  ])('rolls $die for a spear at level $level', ({ level, die }) => {
    expect(spearOf({ ...monk, level })[1]).toBe(`${die}+3`);
    expect(spearOf({ ...monk, level, wear: ['leather'] })[1]).toBe('1d6+1');
  });

  it.each([
    { weapon: 'quarterstaff', level: 1, damage: '1d6+3' },
    { weapon: 'quarterstaff', level: 5, damage: '1d8+3' },
    { weapon: 'dagger', level: 1, damage: '1d6+3' },
    { weapon: 'shortsword', level: 5, damage: '1d8+3' },
    { weapon: 'longsword', level: 5, damage: '1d8+1' },
    { weapon: 'shortbow', level: 5, damage: '1d6+3' },
    { weapon: 'dart', level: 5, damage: '1d4+3' },
  ])('gives a $weapon $damage at level $level', ({ weapon, level, damage }) => {
    const { roll } = sheetOf({ ...monk, level, weapons: [weapon] });

    expect(roll(`${weapon}-attack`).damage![0]!.dice).toBe(damage);
  });

  it('also styles a damage roll on its own', () => {
    const damage: Roll = {
      id: 'damage',
      type: 'damage',
      dice: '1d4',
      stat: 'str',
      data: { weapon: 'dnd-2024:weapon:dagger' },
    };

    const [described] = describeRolls({ character: armored(monk), rolls: [damage] }, testHost());

    expect(described!.dice).toBe('1d6+3');
  });
});

describe('features that need the right armor', () => {
  const speedOf = (character: Armored) => sheetOf(character).speed;
  const offIn = (character: Armored) => sheetOf(character).texts.inactiveFeatures?.en ?? '';

  it('adds Dexterity and Constitution to a barbarian only without armor, also with a shield', () => {
    const barbarian = { classId: 'barbarian' };

    expect(sheetOf({ ...barbarian, wear: ['shield'] }).armorClass).toBe(17);
    expect(sheetOf({ ...barbarian, wear: ['leather'] }).armorClass).toBe(14);
    expect(offIn({ ...barbarian, wear: ['shield'] })).toBe('');
    expect(offIn({ ...barbarian, wear: ['leather'] })).toBe('Unarmored Defense (only without armor)');
  });

  it('uses Draconic Resilience only without armor and always counts its hit points', () => {
    const sorcerer: Armored = {
      classId: 'sorcerer',
      level: 3,
      abilities: { cha: 16 },
      owned: ['subclass:draconic-sorcery'],
    };
    const bare = sheetOf(sorcerer);
    const inArmor = sheetOf({ ...sorcerer, wear: ['leather'] });

    expect(bare.armorClass).toBe(16);
    expect(inArmor.armorClass).toBe(14);
    expect(inArmor.hitPoints).toBe(bare.hitPoints);
    expect(inArmor.texts.inactiveFeatures?.en).toBe('Draconic Resilience (only without armor)');
  });

  it('adds 1 for Defense only in light, medium or heavy armor', () => {
    const fighter = { classId: 'fighter', owned: ['feat:defense'] };

    expect(sheetOf({ ...fighter, wear: ['leather'] }).armorClass).toBe(15);
    expect(sheetOf({ ...fighter, wear: ['scale-mail'] }).armorClass).toBe(17);
    expect(sheetOf({ ...fighter, wear: ['chain-mail'] }).armorClass).toBe(17);
    expect(sheetOf({ ...fighter, wear: ['shield'] }).armorClass).toBe(15);
    expect(offIn({ ...fighter, wear: ['shield'] })).toBe('Defense (only in light, medium or heavy armor)');
  });

  it.each([
    { name: 'Fast Movement', character: { classId: 'barbarian', level: 5 } },
    { name: 'Roving', character: { classId: 'ranger', level: 6 } },
  ])('adds 10 feet with $name only without heavy armor', ({ name, character }) => {
    expect(speedOf(character)).toBe(40);
    expect(speedOf({ ...character, wear: ['leather'] })).toBe(40);
    expect(speedOf({ ...character, wear: ['chain-mail'] })).toBe(30);
    expect(offIn({ ...character, wear: ['chain-mail'] })).toContain(`${name} (only without heavy armor)`);
    expect(offIn(character)).not.toContain(name);
  });

  it.each([
    { level: 2, speed: 40 },
    { level: 6, speed: 45 },
    { level: 10, speed: 50 },
    { level: 14, speed: 55 },
    { level: 18, speed: 60 },
  ])('moves a level $level monk $speed feet only without armor and shield', ({ level, speed }) => {
    expect(speedOf({ ...monk, level })).toBe(speed);
    expect(speedOf({ ...monk, level, wear: ['leather'] })).toBe(30);
    expect(speedOf({ ...monk, level, wear: ['shield'] })).toBe(30);
  });

  it.each([
    { classId: 'monk', level: 9, names: ['Acrobatic Movement'], wear: 'shield', condition: 'without armor and shield' },
    { classId: 'barbarian', level: 1, names: ['Rage'], wear: 'chain-mail', condition: 'without heavy armor' },
    {
      classId: 'barbarian',
      level: 15,
      names: ['Persistent Rage'],
      wear: 'chain-mail',
      condition: 'without heavy armor',
    },
  ])('names $names as off with its condition', ({ classId, level, names, wear: worn, condition }) => {
    for (const name of names) {
      expect(offIn({ classId, level, wear: [worn] })).toContain(`${name} (only ${condition})`);
      expect(offIn({ classId, level })).not.toContain(name);
    }
  });

  it('names the conditions in German', () => {
    expect(sheetOf({ classId: 'fighter', owned: ['feat:defense'] }).texts.inactiveFeatures?.de).toBe(
      'Verteidigung (nur in leichter, mittelschwerer oder schwerer Rüstung)',
    );
    expect(sheetOf({ classId: 'barbarian', wear: ['chain-mail'] }).texts.inactiveFeatures?.de).toContain(
      '(nur ohne schwere Rüstung)',
    );
  });
});

describe('untrained armor', () => {
  const wizard: Armored = { classId: 'wizard', abilities: { str: 8, int: 16 }, wear: ['leather'] };

  it('gives disadvantage on Strength and Dexterity only', () => {
    const { rolls } = sheetOf(wizard);
    const hindered = rolls.filter(({ circumstance }) => circumstance?.tone === 'unfavorable');

    expect([...new Set(hindered.map(({ stat }) => stat))].sort()).toEqual(['DEX', 'STR']);
    expect(hindered.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['initiative', 'save-str', 'save-dex', 'skill-athletics', 'skill-stealth']),
    );
    expect(sheetOf(wizard).roll('initiative').circumstance).toEqual({
      tone: 'unfavorable',
      label: 'Disadvantage',
      short: 'D',
      reason: 'No training with Leather Armor',
    });
  });

  it('says in the own language why', () => {
    const [initiative] = describeRolls({ character: armored(wizard) }, testHost({ locale: 'de' }));

    expect(initiative!.circumstance).toEqual({
      tone: 'unfavorable',
      label: 'Nachteil',
      short: 'N',
      reason: 'Keine Vertrautheit mit Lederrüstung',
    });
  });

  it('cancels out with advantage and does not add up with disadvantage', () => {
    const rolls = (advantage: string) =>
      describeRolls({ character: armored(wizard), options: { advantage } }, testHost());

    expect(rolls('advantage')[0]).not.toHaveProperty('circumstance');
    expect(rolls('advantage')[0]!.dice).toBe('1d20+3');
    expect(rolls('disadvantage')[0]!.dice).toBe('2d20kl1+3');

    const check: Roll = { id: 'check', type: 'check', stat: 'dex' };
    expect(resolved(wizard, check).dice).toHaveLength(2);
    expect(resolved(wizard, check, { advantage: 'advantage' }).dice).toHaveLength(1);
  });

  it('is one disadvantage with two reasons', () => {
    const sheet = sheetOf({ classId: 'wizard', wear: ['scale-mail'] });
    const stealth: Roll = { id: 'sneak', type: 'check', stat: 'dex', skill: 'dnd-2024:skill:stealth' };

    expect(sheet.roll('skill-stealth').dice).toBe('2d20kl1+3');
    expect(sheet.roll('skill-stealth').circumstance?.reason).toBe('No training with Scale Mail; Wearing Scale Mail');
    expect(resolved({ classId: 'wizard', wear: ['scale-mail'] }, stealth).dice).toHaveLength(2);
  });

  it('marks spell attacks as impossible and rolls none', () => {
    const spell: Armored = { ...wizard, owned: ['spell:fire-bolt'] };
    const { roll, rolls } = sheetOf(spell);
    const attack = rolls.find(({ entry, type }) => entry === 'dnd-2024:spell:fire-bolt' && type === 'attack')!;

    expect(attack.circumstance).toEqual({
      tone: 'impossible',
      label: 'Not possible',
      short: 'X',
      reason: 'No training with Leather Armor',
    });
    expect(roll(attack.id).dice).toBeDefined();
    expect(resolved(spell, spellAttack)).toEqual({ type: 'attack', total: null, dice: [], outcome: null });
    expect(sheetOf({ ...spell, wear: [] }).roll(attack.id)).not.toHaveProperty('circumstance');
  });

  it('marks the save and the damage of a spell as impossible, but no save of a feature', () => {
    const breath: Entry = {
      id: 'dnd-2024:feature:test-breath',
      type: 'feature',
      name: { en: 'Test Breath' },
      rolls: [
        { id: 'save', type: 'save', stat: 'dex' },
        { id: 'damage', type: 'damage', dice: '1d6' },
      ],
    };
    const marksIn = (wear: string[]) => {
      const character = { classId: 'cleric', owned: ['spell:sacred-flame', 'feature:test-breath'], wear };
      const { rolls } = sheetOf(character, [breath]);
      return ['dnd-2024:spell:sacred-flame', breath.id].map((id) =>
        rolls.filter(({ entry }) => entry === id).map(({ type, circumstance }) => [type, circumstance]),
      );
    };
    const impossible = {
      tone: 'impossible',
      label: 'Not possible',
      short: 'X',
      reason: 'No training with Chain Mail',
    };
    const unmarked = [
      ['save', undefined],
      ['damage', undefined],
    ];

    expect(marksIn(['chain-mail'])).toEqual([
      [
        ['save', impossible],
        ['damage', impossible],
      ],
      unmarked,
    ]);
    expect(marksIn(['leather'])).toEqual([unmarked, unmarked]);
    expect(marksIn([])).toEqual([unmarked, unmarked]);
  });

  it('gives a shield no bonus and no disadvantage', () => {
    const sheet = sheetOf({ classId: 'wizard', wear: ['shield'] });

    expect(sheet.armorClass).toBe(13);
    expect(sheet.rolls.filter(({ circumstance }) => circumstance)).toEqual([]);
    expect(sheet.texts.armorTraining?.en).toBe('No training with Shield: no Armor Class bonus.');
  });
});

describe('the armor table', () => {
  it('gives disadvantage on Stealth also with training, and on no other Dexterity check', () => {
    const sheet = sheetOf({ classId: 'fighter', wear: ['chain-mail'] });

    expect(sheet.rolls.filter(({ circumstance }) => circumstance).map(({ id }) => id)).toEqual(['skill-stealth']);
  });

  it.each([
    { strength: 14, speed: 20, hint: 'Plate Armor requires Strength 15: speed reduced by 10 ft.' },
    { strength: 15, speed: 30, hint: undefined },
  ])('leaves a speed of $speed in plate armor with Strength $strength', ({ strength, speed, hint }) => {
    const sheet = sheetOf({ classId: 'fighter', abilities: { str: strength }, wear: ['plate'] });

    expect(sheet.speed).toBe(speed);
    expect(sheet.texts.armorStrength?.en).toBe(hint);
  });

  it('keeps overridden values', () => {
    const sheet = sheetOf({
      classId: 'wizard',
      abilities: { str: 8 },
      wear: ['plate'],
      overrides: { armorClass: 21, 'speed.walk': 35, 'skill.stealth': 9 },
    });

    expect(sheet.armorClass).toBe(21);
    expect(sheet.speed).toBe(35);
    expect(sheet.values['skill.stealth']).toBe(9);
    expect(sheet.roll('skill-stealth').dice).toBe('2d20kl1+9');
  });

  it('takes the plain formula when an ability of the special one is negative', () => {
    expect(sheetOf({ classId: 'barbarian', abilities: { dex: 8, con: 8 } }).armorClass).toBe(9);
  });
});
