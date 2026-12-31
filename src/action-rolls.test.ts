import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const text = (en: string) => ({ en, de: `${en} (de)` });
const fixed = (amount: number) => ({ kind: 'fixed', amount });
const valueOf = (value: string, more: object = {}) => ({ kind: 'value', value, ...more });
const known = (local: string) => ({ id: `dnd-2024:${local}`, as: 'prepared' });

type Hero = Armored & { knows?: string[]; options?: Record<string, number | boolean>; locale?: string };

function sheetOf({ knows = [], options, locale, ...hero }: Hero, extra: Entry[] = []) {
  const host = testHost({ extra, locale });
  const plain = armored(hero);
  const added = extra.map(({ id, type }) => ({ id, ...(type === 'spell' ? { as: 'prepared' } : {}) }));
  const character = { ...plain, entries: [...plain.entries, ...knows.map(known), ...added] };
  const { actions = [] } = deriveStats(character, host);
  const rolls = describeRolls({ character, ...(options ? { options } : {}) }, host);
  const row = (id: string) => actions.find((action) => action.id === id);
  const shown = (id: string) =>
    (row(id)?.rolls ?? []).map((rollId) => {
      const roll = rolls.find((found) => found.id === rollId)!;
      return [roll.text, ...(roll.damage ?? []).map((damage) => damage.text)].join(', ');
    });
  return { actions, rolls, row, shown };
}

function feature(actions: object[], rest: object = {}): Entry {
  return {
    id: 'dnd-2024:feature:glass-arts',
    type: 'feature',
    name: text('Glass Arts'),
    data: { actions: actions.map((action, index) => ({ id: `act-${index + 1}`, text: text('Glass.'), ...action })) },
    ...rest,
  };
}

describe('dice with a bonus', () => {
  const damageOf = (damage: object, hero: Partial<Hero> = {}) =>
    sheetOf({ classId: 'fighter', level: 3, ...hero }, [feature([{ damage }])]).shown('glass-arts-act-1');
  const die = { count: fixed(1), die: fixed(6) };

  it.each([
    ['a number by level', { ...die, bonus: valueOf('level'), types: ['fire'] }, '1d6+3 fire'],
    ['a modifier', { ...die, bonus: valueOf('wisModifier') }, '1d6+2'],
    ['a negative modifier', { ...die, bonus: valueOf('chaModifier') }, '1d6-1'],
    ['a negative modifier with a minimum', { ...die, bonus: valueOf('chaModifier', { min: 0 }) }, '1d6'],
    ['a sum with a negative modifier', { ...die, bonus: { kind: 'sum', of: [fixed(2), valueOf('chaModifier')] } }, '1d6+1'],
    ['a flat damage', { count: fixed(2), bonus: valueOf('wisModifier') }, '4'],
  ])('adds %s', (_, damage, expected) => {
    expect(damageOf(damage, { abilities: { cha: 8 } })).toEqual([expected]);
  });

  it('doubles the dice of a Critical Hit, but not the bonus', () => {
    expect(damageOf({ ...die, bonus: valueOf('level') }, { options: { critical: true } })).toEqual(['2d6+3']);
  });

  it.each([
    ['feature:fighter-second-wind', { classId: 'fighter', level: 5 }, 'fighter-second-wind-second-wind', ['1d10+5 healing']],
    ['feature:monk-uncanny-metabolism', { classId: 'monk', level: 5 }, 'monk-uncanny-metabolism-uncanny-metabolism', ['1d8+5 healing']],
    [
      'feature:warrior-of-the-open-hand-wholeness-of-body',
      { classId: 'monk', level: 11, owned: ['subclass:warrior-of-the-open-hand'] },
      'warrior-of-the-open-hand-wholeness-of-body-wholeness-of-body',
      ['1d10+2 healing'],
    ],
    [
      'feature:cleric-channel-divinity',
      { classId: 'cleric', level: 7 },
      'cleric-channel-divinity-divine-spark',
      ['DC 13 CON, 2d8+2 healing, necrotic or radiant', '2d8+2 healing, necrotic or radiant'],
    ],
    [
      'feature:circle-of-the-land-lands-aid',
      { classId: 'druid', level: 10, owned: ['subclass:circle-of-the-land'] },
      'circle-of-the-land-lands-aid-lands-aid',
      ['DC 14 CON, 3d6 necrotic', '3d6 necrotic', '3d6 healing'],
    ],
    [
      'feature:warrior-of-the-open-hand-quivering-palm',
      { classId: 'monk', level: 17, owned: ['subclass:warrior-of-the-open-hand'] },
      'warrior-of-the-open-hand-quivering-palm-end-vibrations',
      ['DC 16 CON, 10d12 force', '10d12 force'],
    ],
    [
      'feature:oath-of-devotion-holy-nimbus',
      { classId: 'paladin', level: 20, abilities: { cha: 18 }, owned: ['subclass:oath-of-devotion'] },
      'oath-of-devotion-holy-nimbus-holy-nimbus',
      ['10 radiant'],
    ],
    [
      'feature:monk-deflect-attacks',
      { classId: 'monk', level: 11 },
      'monk-deflect-attacks-redirect',
      ['DC 14 DEX, 2d10+3', '2d10+3'],
    ],
    [
      'feature:cleric-sear-undead',
      { classId: 'cleric', level: 5, abilities: { wis: 17 } },
      'cleric-sear-undead-sear-undead',
      ['3d8 radiant'],
    ],
    [
      'feature:cleric-sear-undead with a low Wisdom',
      { classId: 'cleric', level: 5, abilities: { wis: 8 } },
      'cleric-sear-undead-sear-undead',
      ['1d8 radiant'],
    ],
  ])('rolls the dice of %s', (_, hero, id, expected) => {
    expect(sheetOf(hero).shown(id)).toEqual(expected);
  });
});

describe('the rolls of an entry at its actions', () => {
  const shapes = {
    id: 'shape',
    type: 'pick',
    count: 1,
    options: [
      { id: 'bow', name: text('Bow') },
      { id: 'blades', name: text('Blades') },
    ],
  };
  const blade = (id: string, dice: string) => ({
    id,
    type: 'attack',
    stat: 'str',
    proficient: true,
    data: { finesse: true },
    damage: [{ id: 'damage', type: 'damage', dice, stat: 'str', damageType: 'psychic', data: { finesse: true } }],
  });
  const entry = feature(
    [
      { option: { choice: 'shape', option: 'bow' }, rolls: ['shot'] },
      { option: { choice: 'shape', option: 'blades' }, rolls: ['first'] },
      { option: { choice: 'shape', option: 'blades' }, rolls: ['second'], group: 'bonus-action' },
    ],
    {
      choices: [shapes],
      rolls: [
        {
          id: 'shot',
          type: 'attack',
          stat: 'spellAttack',
          damage: [
            {
              id: 'damage',
              type: 'damage',
              dice: '1d8',
              damageType: 'radiant',
              data: { addModifier: 'spellcasting', scaling: { kind: 'cantrip', dice: '1d8', levels: [10] } },
            },
          ],
        },
        blade('first', '1d6'),
        blade('second', '1d4'),
      ],
    } as Partial<Entry>,
  );
  const picked = (option: string, level: number) =>
    sheetOf({ classId: 'druid', level, choices: { [`${entry.id}#shape`]: { options: [option] } } }, [entry]);

  it('shows a spell attack whose dice grow by level and add the spellcasting modifier', () => {
    expect(picked('bow', 9).shown('glass-arts-act-1')).toEqual(['1d20+6, 1d8+2 radiant']);
    expect(picked('bow', 10).shown('glass-arts-act-1')).toEqual(['1d20+6, 2d8+2 radiant']);
  });

  it('shows each attack of a weapon that the feature creates at its own action', () => {
    const { shown } = picked('blades', 3);

    expect(shown('glass-arts-act-2')).toEqual(['1d20+5, 1d6+3 psychic']);
    expect(shown('glass-arts-act-3')).toEqual(['1d20+5, 1d4+3 psychic']);
  });

  it('leaves out the rolls of an option that is not picked', () => {
    const own = (option: string) =>
      picked(option, 3).rolls.filter((roll) => roll.entry === entry.id).map(({ id }) => id);

    expect(own('bow')).toEqual(['glass-arts-shot']);
    expect(own('blades')).toEqual(['glass-arts-first', 'glass-arts-second']);
  });

  it('keeps a roll that no action names at the first action', () => {
    const plain = feature([{ rolls: ['second'] }, {}], { rolls: [blade('first', '1d6'), blade('second', '1d4')] });
    const other = feature([{}, { rolls: ['second'] }], { rolls: [blade('first', '1d6'), blade('second', '1d4')] });

    expect(sheetOf({ classId: 'druid' }, [plain]).row('glass-arts-act-1')!.rolls).toEqual([
      'glass-arts-first',
      'glass-arts-second',
    ]);
    expect(sheetOf({ classId: 'druid' }, [other]).row('glass-arts-act-1')!.rolls).toEqual(['glass-arts-first']);
  });

  it('blocks a roll in armor only when its action does not work there', () => {
    const inPlate = feature([{ rolls: ['first'] }, { rolls: ['second'], anyArmor: true }], {
      rolls: [blade('first', '1d6'), blade('second', '1d4')],
    });
    const data = { ...inPlate.data, armorRules: [{ kind: 'feature', while: { armor: ['none'] } }] };
    const { rolls } = sheetOf({ classId: 'fighter', wear: ['plate'] }, [{ ...inPlate, data }]);
    const toneOf = (id: string) => rolls.find((roll) => roll.id === id)!.circumstance?.tone;

    expect(toneOf('glass-arts-first')).toBe('impossible');
    expect(toneOf('glass-arts-second')).toBeUndefined();
  });
});

describe('an attack with the equipped weapon', () => {
  const butt = {
    group: 'bonus-action',
    withWeapon: {
      weapons: ['dnd-2024:weapon:quarterstaff', { category: 'martial', range: 'melee', property: 'reach' }],
      damage: { count: fixed(1), die: fixed(4), types: ['bludgeoning'] },
    },
  };
  const fighterWith = (weapons: string[], more: Partial<Hero> = {}) =>
    sheetOf({ classId: 'fighter', weapons, ...more }, [feature([butt])]);

  it('has the attack roll of each weapon that fits, with another die and type', () => {
    const { shown, rolls, row } = fighterWith(['halberd', 'quarterstaff', 'greataxe']);

    expect(shown('glass-arts-act-1')).toEqual(['1d20+4, 1d4+2 bludgeoning', '1d20+4, 1d4+2 bludgeoning']);
    expect(row('glass-arts-act-1')!.rolls).toEqual([
      'glass-arts-act-1-halberd-attack',
      'glass-arts-act-1-quarterstaff-attack',
    ]);
    expect(rolls.find(({ id }) => id === 'glass-arts-act-1-halberd-attack')).toMatchObject({
      label: 'Halberd (Glass Arts)',
      entry: 'dnd-2024:feature:glass-arts',
    });
    expect(shown('halberd')).toEqual(['1d20+4, 1d10+2 slashing']);
  });

  it('keeps the bonus of a magic weapon', () => {
    const { shown } = fighterWith([], { equipped: ['magic-item:quarterstaff-2'] });

    expect(shown('glass-arts-act-1')).toEqual(['1d20+6, 1d4+4 bludgeoning']);
  });

  it('leaves out of the extra attack of a Light weapon what the action of a later level names', () => {
    const odd: Entry = {
      id: 'dnd-2024:weapon:odd-blade',
      type: 'weapon',
      name: text('Odd Blade'),
      data: {
        category: 'simple-melee',
        properties: ['light'],
        actions: [{ id: 'flare', from: 10, rolls: ['fire'], text: text('Glass.') }],
      },
      rolls: [
        { id: 'attack', type: 'attack', stat: 'str', damage: [{ id: 'damage', type: 'damage', dice: '1d6' }] },
        { id: 'fire', type: 'damage', dice: '1d8', damageType: 'fire' },
      ],
    };
    const character = armored({ classId: 'fighter', weapons: ['dagger'] });
    const entries = [...character.entries, { id: odd.id, as: 'equipped' }];
    const { actions = [] } = deriveStats({ ...character, entries }, testHost({ extra: [odd] }));

    expect(actions.find(({ id }) => id === 'odd-blade-extra-attack')?.rolls).toEqual(['odd-blade-extra-attack-attack']);
  });

  it('has no roll while no weapon fits', () => {
    expect(fighterWith(['greataxe']).row('glass-arts-act-1')).not.toHaveProperty('rolls');
  });

  it.each([
    [1, '1d8+3'],
    [5, '1d10+3'],
    [11, '1d12+3'],
    [17, '2d6+3'],
  ])('uses the die of Shillelagh at level %i', (level, dice) => {
    const druid = { classId: 'druid', level, abilities: { wis: 16 }, weapons: ['quarterstaff', 'dagger'] };
    const bonus = level < 5 ? 5 : level < 9 ? 6 : level < 13 ? 7 : level < 17 ? 8 : 9;

    expect(sheetOf({ ...druid, knows: ['spell:shillelagh'] }).shown('shillelagh')).toEqual([
      `1d20+${bonus}, ${dice} bludgeoning or force`,
    ]);
  });

  it('keeps Strength for Shillelagh when it is higher, and does not add Potent Spellcasting', () => {
    const choices = { 'dnd-2024:feature:druid-elemental-fury#elemental-fury': { options: ['potent-spellcasting'] } };
    const druid = { classId: 'druid', level: 7, abilities: { str: 18, wis: 16 }, weapons: ['club'], choices };

    expect(sheetOf({ ...druid, knows: ['spell:shillelagh'] }).shown('shillelagh')).toEqual([
      '1d20+7, 1d10+4 bludgeoning or force',
    ]);
  });

  it('uses the spellcasting ability for True Strike, also when it is lower, and only with a known weapon', () => {
    const wizard = { classId: 'wizard', abilities: { int: 12, dex: 16 }, knows: ['spell:true-strike'] };
    const shown = (level: number, weapons: string[]) => sheetOf({ ...wizard, level, weapons }).shown('true-strike');

    expect(shown(1, ['dagger', 'longsword'])).toEqual(['1d20+3, 1d4+1 piercing or radiant']);
    expect(shown(11, ['light-crossbow'])).toEqual(['1d20+5, 1d8+1 piercing or radiant', '2d6 radiant']);
  });

  it('keeps the two-handed damage of a Versatile weapon', () => {
    const wizard = { classId: 'wizard', abilities: { int: 16 }, weapons: ['quarterstaff'], knows: ['spell:true-strike'] };

    expect(sheetOf(wizard).shown('true-strike')).toEqual([
      '1d20+5, 1d6+3 bludgeoning or radiant, 1d8+3 bludgeoning or radiant',
    ]);
  });

  it('gives a pact weapon Charisma, proficiency and its damage types', () => {
    const warlock = { classId: 'warlock', abilities: { cha: 17 }, weapons: ['greatsword'] };
    const { shown } = sheetOf({ ...warlock, owned: ['feature:warlock-pact-of-the-blade'] });

    expect(shown('warlock-pact-of-the-blade-pact-weapon')).toEqual([
      '1d20+5, 2d6+3 slashing, necrotic, psychic or radiant',
    ]);
    expect(shown('greatsword')).toEqual(['1d20+2, 2d6+2 slashing']);
  });

  it.each([
    ['str', { str: 14, dex: 16 }, '1d20+4, 1d8+2 piercing'],
    ['dex', { str: 18, dex: 16 }, '1d20+5, 1d8+3 piercing'],
  ])('replaces the better ability of a Finesse weapon with %s', (ability, abilities, expected) => {
    const entry = feature([{ withWeapon: { weapons: ['dnd-2024:weapon:rapier'], ability } }]);

    expect(sheetOf({ classId: 'fighter', abilities, weapons: ['rapier'] }, [entry]).shown('glass-arts-act-1')).toEqual([
      expected,
    ]);
  });

  it('keeps the two-handed damage until the action has dice of its own', () => {
    const damage = { count: { kind: 'steps', steps: [{ at: 5, amount: 1 }] }, die: fixed(12) };
    const entry = feature([{ withWeapon: { weapons: ['dnd-2024:weapon:longsword'], damage } }]);
    const at = (level: number) =>
      sheetOf({ classId: 'fighter', level, abilities: { str: 14 }, weapons: ['longsword'] }, [entry]).shown(
        'glass-arts-act-1',
      );

    expect(at(4)).toEqual(['1d20+4, 1d8+2 slashing, 1d10+2 slashing']);
    expect(at(5)).toEqual(['1d20+5, 1d12+2 slashing']);
  });

  it('shows the range of each pact weapon, and the properties of the only one', () => {
    const warlock = { classId: 'warlock', owned: ['feature:warlock-pact-of-the-blade'] };
    const rowWith = (weapons: string[]) => sheetOf({ ...warlock, weapons }).row('warlock-pact-of-the-blade-pact-weapon')!;

    expect(rowWith(['longsword'])).toMatchObject({ range: { en: '5 ft.' }, properties: { en: 'Versatile' } });
    expect(rowWith(['longsword', 'glaive'])).toMatchObject({ range: { en: '5 ft. or 10 ft.', de: '5 Fuß oder 10 Fuß' } });
    expect(rowWith(['longsword', 'glaive'])).not.toHaveProperty('properties');
  });

  it('gives the natural weapons of Alter Self the spellcasting ability', () => {
    const sorcerer = { classId: 'sorcerer', level: 3, abilities: { cha: 17 }, knows: ['spell:alter-self'] };

    expect(sheetOf(sorcerer).shown('alter-self')).toEqual(['1d20+5, 1d6+3']);
  });

  it('is in German too', () => {
    const druid: Hero = { classId: 'druid', weapons: ['club'], knows: ['spell:shillelagh'], locale: 'de' };
    const { rolls } = sheetOf(druid);

    expect(rolls.find(({ id }) => id === 'shillelagh-club-attack')).toMatchObject({
      label: 'Knüppel (Shillelagh)',
      damage: [{ text: '1d8+2 Wucht oder Energie' }],
    });
  });
});

describe('dice that grow at certain slot levels', () => {
  const spell: Entry = {
    id: 'dnd-2024:spell:glass-edge',
    type: 'spell',
    name: text('Glass Edge'),
    data: { level: 3, castingTime: 'Action', actions: [{ id: 'glass-edge', text: text('Glass.') }] },
    rolls: [
      {
        id: 'damage',
        type: 'damage',
        dice: '1d4',
        damageType: 'fire',
        data: { scaling: { kind: 'slot-levels', dice: '1d4', levels: [5, 7] } },
      },
    ],
  };
  const atSlot = (id: string, slotLevel: number | undefined, extra: Entry[] = []) =>
    sheetOf(
      { classId: 'wizard', level: 13, knows: ['spell:magic-weapon'], ...(slotLevel ? { options: { slotLevel } } : {}) },
      extra,
    ).shown(id);

  it.each([
    [undefined, '1d4 fire'],
    [3, '1d4 fire'],
    [4, '1d4 fire'],
    [5, '2d4 fire'],
    [6, '2d4 fire'],
    [7, '3d4 fire'],
    [9, '3d4 fire'],
  ])('has with a slot of level %s the damage %s', (slotLevel, damage) => {
    expect(atSlot('glass-edge', slotLevel, [spell])).toEqual([damage]);
  });

  it.each([
    [undefined, '1'],
    [2, '1'],
    [3, '2'],
    [5, '2'],
    [6, '3'],
    [9, '3'],
  ])('gives Magic Weapon with a slot of level %s the bonus %s', (slotLevel, bonus) => {
    expect(atSlot('magic-weapon', slotLevel)).toEqual([bonus]);
  });
});

describe('an action with a field that cannot be read', () => {
  const weapons = ['dnd-2024:weapon:club'];

  it.each([
    { damage: { count: fixed(1), die: fixed(6), bonus: 3 } },
    { damage: { count: fixed(1), scaling: { kind: 'slot-levels', dice: '1d1' } } },
    { damage: { count: fixed(1), scaling: { kind: 'slot', dice: '1d6+1', baseLevel: 1 } } },
    { rolls: 'attack' },
    { withWeapon: { weapons: [] } },
    { withWeapon: { weapons, ability: 'luck' } },
    { withWeapon: { weapons, proficiency: true } },
    { withWeapon: { weapons, damage: { die: fixed(4) } } },
    { withWeapon: { weapons, orTypes: 'fire' } },
  ])('is left out: %j', (broken) => {
    expect(sheetOf({ classId: 'fighter' }, [feature([broken])]).row('glass-arts-act-1')).toBeUndefined();
  });
});

describe('attacks of magic items', () => {
  it.each([
    ['ring-of-the-ram', '1d20+7, 2d10 force'],
    ['quaals-feather-token', '1d20+9, 1d6+5 force'],
    ['shield-of-the-cavalier', '1d20+5, 2d6+5 force'],
    ['iron-bands-of-bilarro', '1d20+3'],
  ])('shows the attack of %s', (slug, expected) => {
    const character = armored({ classId: 'fighter', abilities: { str: 16, dex: 12 }, equipped: [`magic-item:${slug}`] });
    const row = { entry: `dnd-2024:magic-item:${slug}`, quantity: 1, equipped: true, states: { attuned: true } };
    const rolls = describeRolls({ character: { ...character, play: { inventory: { row } } } }, testHost());
    const attack = rolls.find(({ id }) => id.startsWith(slug))!;

    expect([attack.text, ...(attack.damage ?? []).map((damage) => damage.text)].join(', ')).toBe(expected);
  });
});
