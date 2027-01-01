import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { valueRulesOf } from './value-rules';

const id = (local: string) => `dnd-2024:${local}`;
const entryOf = (local: string) => packEntries.find((entry) => entry.id === id(local))!;
const skill = (slug: string) => id(`skill:${slug}`);

function invented(slug: string, data: Entry['data'], rest: Partial<Entry> = {}): Entry {
  return { id: id(`feature:glass-${slug}`), type: 'feature', name: { en: `Glass ${slug}` }, data, ...rest };
}

type Built = Armored & { species?: string; equipped?: string[]; extra?: Entry[] };

function play({ species, equipped = [], extra = [], ...character }: Built) {
  const built = armored(character);
  const entries = [
    ...built.entries.map((entry) => (species && entry.id === id('species:human') ? { id: id(species) } : entry)),
    ...equipped.map((local) => ({ id: id(local), as: 'equipped' })),
  ];
  const draft: CharacterDraft = { ...built, entries };
  const host = testHost({ extra });
  const rolls = describeRolls({ character: draft }, host);
  return {
    draft,
    host,
    values: deriveStats(draft, host).values,
    roll: (rollId: string) => rolls.find((candidate) => candidate.id === rollId)!,
  };
}

const picked = (key: string, option: string) => ({ [id(`feature:${key}`)]: { options: [option] } });

function druid(order: string, wis: number): Built {
  return {
    classId: 'druid',
    abilities: { int: 14, wis },
    owned: ['background:sage'],
    choices: picked('druid-primal-order#primal-order', order),
  };
}

describe('a bonus equal to another value', () => {
  const boon = (min?: number) =>
    invented(
      'boon',
      {
        valueRules: [
          {
            kind: 'bonus',
            option: { choice: 'gift', option: 'glass' },
            targets: ['skill.stealth'],
            amount: { value: 'wisModifier', ...(min === undefined ? {} : { min }) },
          },
        ],
      },
      { choices: [{ id: 'gift', type: 'pick', count: 1, options: [{ id: 'glass' }, { id: 'sand' }] }] },
    );

  const stealth = (wis: number, min: number | undefined, option: string | undefined) =>
    play({
      classId: 'fighter',
      abilities: { dex: 10, wis },
      owned: ['feature:glass-boon'],
      choices: option ? picked('glass-boon#gift', option) : {},
      extra: [boon(min)],
    }).values['skill.stealth'];

  it.each([
    { wis: 16, min: 1, bonus: 3 },
    { wis: 8, min: 1, bonus: 1 },
    { wis: 8, min: undefined, bonus: -1 },
    { wis: 16, min: undefined, bonus: 3 },
  ])('adds $bonus with Wisdom $wis and minimum $min', ({ wis, min, bonus }) => {
    expect(stealth(wis, min, 'glass')).toBe(bonus);
  });

  it.each([undefined, 'sand'])('adds nothing with the option %s', (option) => {
    expect(stealth(16, 1, option)).toBe(0);
  });

  it('reads the level and a value of the progression, whatever the order of the entries', () => {
    const progression = { track: 'level' as const, steps: [{ at: 1, values: { glass: 4 } }] };
    const counter = invented('counter', {}, { progression });
    const reader = invented('reader', {
      valueRules: [
        { kind: 'bonus', targets: ['skill.stealth'], amount: { value: 'glass' } },
        { kind: 'bonus', targets: ['skill.history'], amount: { value: 'level' } },
      ],
    });
    const { values } = play({
      classId: 'fighter',
      level: 3,
      abilities: { dex: 10, int: 10 },
      owned: ['feature:glass-reader', 'feature:glass-counter'],
      extra: [counter, reader],
    });

    expect([values['skill.stealth'], values['skill.history']]).toEqual([4, 3]);
  });

  it('counts for an item only while it is equipped', () => {
    const blade: Entry = {
      id: id('weapon:glass-blade'),
      type: 'weapon',
      name: { en: 'Glass Blade' },
      data: {
        category: 'simple',
        valueRules: [{ kind: 'bonus', targets: ['skill.stealth'], amount: { value: 'proficiencyBonus' } }],
      },
    };
    const carried = play({ classId: 'fighter', abilities: { dex: 10 }, owned: ['weapon:glass-blade'], extra: [blade] });
    const equipped = play({ classId: 'fighter', abilities: { dex: 10 }, weapons: ['glass-blade'], extra: [blade] });

    expect([carried.values['skill.stealth'], equipped.values['skill.stealth']]).toEqual([0, 2]);
  });

  it.each([
    { order: 'magician', wis: 15, arcana: 6, nature: 4 },
    { order: 'magician', wis: 8, arcana: 5, nature: 3 },
    { order: 'warden', wis: 15, arcana: 4, nature: 2 },
  ])('gives a Druid as $order with Wisdom $wis Arcana $arcana and Nature $nature', ({ order, wis, arcana, nature }) => {
    const { values, roll } = play(druid(order, wis));

    expect([values['skill.arcana'], values['skill.nature']]).toEqual([arcana, nature]);
    expect([roll('skill-arcana').modifier, roll('skill-nature').modifier]).toEqual([arcana, nature]);
  });

  it('gives the Thaumaturge Arcana and Religion and no other skill', () => {
    const cleric = (order: string) =>
      play({ classId: 'cleric', abilities: { wis: 16 }, choices: picked('cleric-divine-order#divine-order', order) })
        .values;
    const thaumaturge = cleric('thaumaturge');
    const protector = cleric('protector');
    const changed = Object.keys(thaumaturge)
      .filter((key) => thaumaturge[key] !== protector[key])
      .map((key) => [key, thaumaturge[key]! - protector[key]!]);

    expect(changed).toEqual([
      ['skill.arcana', 3],
      ['skill.religion', 3],
    ]);
  });

  it.each([
    { level: 5, cha: 16, saves: [2, 3, 2, 1, 5, 6] },
    { level: 6, cha: 16, saves: [5, 6, 5, 4, 8, 9] },
    { level: 6, cha: 8, saves: [3, 4, 3, 2, 6, 3] },
  ])('counts Aura of Protection on a level $level Paladin with Charisma $cha', ({ level, cha, saves }) => {
    const { values, roll } = play({ classId: 'paladin', level, abilities: { cha } });
    const keys = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

    expect(keys.map((key) => values[`save.${key}`])).toEqual(saves);
    expect(keys.map((key) => roll(`save-${key}`).modifier)).toEqual(saves);
  });
});

const learning = {
  id: id('feat:glass-learning'),
  type: 'feat',
  name: { en: 'Glass Learning' },
  grants: [
    { type: 'entry', entry: skill('arcana'), as: 'proficiency' },
    { type: 'entry', entry: skill('history'), as: 'proficiency' },
    { type: 'entry', entry: skill('history'), as: 'expertise' },
  ],
} satisfies Entry;

describe('half proficiency', () => {
  const bard = (level: number) => {
    const abilities = { int: 12, wis: 14 };
    return play({ classId: 'bard', level, abilities, owned: ['feat:glass-learning'], extra: [learning] });
  };

  it.each([
    { level: 1, bonus: 2, half: 0 },
    { level: 2, bonus: 2, half: 1 },
    { level: 9, bonus: 4, half: 2 },
  ])('adds $half at level $level to the skills without proficiency', ({ level, bonus, half }) => {
    const { values, roll } = bard(level);

    expect([values['skill.nature'], values['skill.stealth'], values['skill.perception']]).toEqual([
      1 + half,
      3 + half,
      2 + half,
    ]);
    expect([values['skill.arcana'], values['skill.history']]).toEqual([1 + bonus, 1 + 2 * bonus]);
    expect([values['save.int'], values['save.wis'], values.initiative]).toEqual([1, 2, 3]);
    expect([roll('check-int').modifier, roll('check-wis').modifier]).toEqual([1, 2]);
    expect([values['passive.perception'], values['passive.investigation'], values['passive.insight']]).toEqual([
      12 + half,
      11 + half,
      12 + half,
    ]);
    expect([roll('skill-nature').proficiency, roll('skill-arcana').proficiency]).toEqual([
      half > 0 ? 'half' : 'none',
      'proficient',
    ]);
  });
});

describe('a skill check', () => {
  const check = (skillSlug: string, stat: string): Roll => ({
    id: 'check',
    type: 'check',
    stat,
    skill: skill(skillSlug),
  });

  function modifiers(character: Built, roll: Roll) {
    const { draft, host } = play(character);
    const [described] = describeRolls({ character: draft, rolls: [roll] }, host);
    const resolved = resolveRoll({ roll, character: draft }, host);
    return [described!.modifier, resolved.total! - Number(resolved.details!.natural)];
  }

  const bard: Built = { classId: 'bard', level: 2, abilities: { str: 14, int: 12 } };

  it.each([
    { name: 'its own ability with the rule of the order', character: druid('magician', 15), stat: 'int', expected: 6 },
    { name: 'another ability with proficiency', character: druid('magician', 15), stat: 'wis', expected: 4 },
    { name: 'its own ability with half proficiency', character: bard, stat: 'int', expected: 2 },
    { name: 'another ability with half proficiency', character: bard, stat: 'str', expected: 3 },
    {
      name: 'its own ability with an override of the skill',
      character: { ...druid('magician', 15), overrides: { 'skill.arcana': 9 } },
      stat: 'int',
      expected: 9,
    },
  ])('with $name is $expected', ({ character, stat, expected }) => {
    expect(modifiers(character, check('arcana', stat))).toEqual([expected, expected]);
  });

  it('of a skill of a pack counts half proficiency', () => {
    expect(modifiers(bard, check('glass-blowing', 'int'))).toEqual([2, 2]);
  });
});

const cantrips = ['produce-flame', 'fire-bolt', 'sacred-flame', 'thunderwave', 'eldritch-blast', 'chill-touch'];

const caster = (character: Built, spells: string[]) =>
  play({ ...character, owned: [...(character.owned ?? []), ...spells.map((slug) => `spell:${slug}`)] });

const damageOf = ({ roll }: ReturnType<typeof play>, rollId: string) =>
  (roll(rollId).damage?.[0] ?? roll(rollId)).dice;

describe('damage of cantrips', () => {
  const spells = cantrips.slice(0, 4);
  const rollIds = ['produce-flame-attack', 'fire-bolt-attack', 'sacred-flame-radiant', 'thunderwave-thunder'];

  const druidSpells = (option: string) =>
    caster(
      {
        classId: 'druid',
        level: 7,
        abilities: { wis: 16 },
        weapons: ['quarterstaff'],
        choices: {
          ...picked('druid-elemental-fury#elemental-fury', option),
          [id('class:druid#cantrips-1')]: { entries: [id('spell:produce-flame')] },
        },
      },
      spells.filter((spell) => spell !== 'produce-flame'),
    );

  it('has the Wisdom modifier on Druid cantrips with Potent Spellcasting', () => {
    const potent = druidSpells('potent-spellcasting');
    const strike = druidSpells('primal-strike');

    expect(rollIds.map((rollId) => damageOf(potent, rollId))).toEqual(['2d8+3', '2d10', '2d8', '2d8']);
    expect(rollIds.map((rollId) => damageOf(strike, rollId))).toEqual(['2d8', '2d10', '2d8', '2d8']);
    expect(damageOf(potent, 'quarterstaff-attack')).toBe(damageOf(strike, 'quarterstaff-attack'));
  });

  it('has the Wisdom modifier on Cleric cantrips with Potent Spellcasting', () => {
    const cleric = (option: string, wis: number) =>
      caster(
        {
          classId: 'cleric',
          level: 7,
          abilities: { wis },
          choices: {
            ...picked('cleric-blessed-strikes#blessed-strikes', option),
            [id('class:cleric#cantrips-1')]: { entries: [id('spell:sacred-flame')] },
          },
        },
        spells.filter((spell) => spell !== 'sacred-flame'),
      );

    expect(damageOf(cleric('potent-spellcasting', 16), 'sacred-flame-radiant')).toBe('2d8+3');
    expect(damageOf(cleric('potent-spellcasting', 16), 'produce-flame-attack')).toBe('2d8');
    expect(damageOf(cleric('potent-spellcasting', 8), 'sacred-flame-radiant')).toBe('2d8-1');
    expect(damageOf(cleric('divine-strike', 16), 'sacred-flame-radiant')).toBe('2d8');
  });

  it('has the Charisma modifier only on the cantrip picked for Agonizing Blast', () => {
    const warlock = caster(
      {
        classId: 'warlock',
        level: 2,
        abilities: { cha: 16 },
        owned: ['feature:warlock-agonizing-blast'],
        choices: { [id('feature:warlock-agonizing-blast#cantrip')]: { entries: [id('spell:eldritch-blast')] } },
      },
      ['eldritch-blast', 'chill-touch'],
    );

    expect(damageOf(warlock, 'eldritch-blast-attack')).toBe('1d10+3');
    expect(damageOf(warlock, 'chill-touch-attack')).toBe('1d10');
  });
});

describe('the damage bonus of a spell', () => {
  const amount = { value: 'proficiencyBonus' };
  const surge = invented('surge', {
    valueRules: [
      { kind: 'spell-damage', spells: { by: 'tags', tags: ['cantrip', 'sorcerer'] }, amount },
      { kind: 'spell-damage', spells: { by: 'tags', tags: ['abjuration', 'level-1'] }, amount },
    ],
  });

  it.each([
    { name: 'counts for damage of a chosen type', spell: 'sorcerous-burst', rollId: 'attack', dice: ['1d8', '1d8+2'] },
    { name: 'does not count for healing', spell: 'cure-wounds', rollId: 'healing', dice: ['2d8+3', '2d8+3'] },
  ])('$name', ({ spell, rollId, dice }) => {
    const damage = [[], ['feature:glass-surge']].map((owned) => {
      const druidWith = caster({ classId: 'druid', abilities: { wis: 16 }, owned, extra: [surge] }, [spell]);
      return damageOf(druidWith, `${spell}-${rollId}`);
    });

    expect(damage).toEqual(dice);
  });
});

const speedsOf = (character: Built) => {
  const { values } = play(character);
  return [values['speed.walk'], values['speed.climb'], values['speed.swim']];
};

describe('a speed equal to the Speed', () => {
  const ranger: Built = { classId: 'ranger', level: 6 };
  const thief: Built = { classId: 'rogue', level: 3, owned: ['subclass:thief'] };
  const sprint: Entry['grants'] = [{ type: 'value', target: 'speed.climb', amount: 50, mode: 'set' }];
  const sprinter = invented('sprinter', {}, { grants: sprint });

  it.each([
    { name: 'a Ranger below Roving', character: { ...ranger, level: 5 }, speeds: [30, undefined, undefined] },
    { name: 'a Ranger with Roving', character: ranger, speeds: [40, 40, 40] },
    { name: 'a fast species', character: { ...ranger, species: 'species:goliath' }, speeds: [45, 45, 45] },
    { name: 'Heavy armor', character: { ...ranger, wear: ['plate'] }, speeds: [20, 20, 20] },
    {
      name: 'an override of the Speed',
      character: { ...ranger, overrides: { 'speed.walk': 25 } },
      speeds: [25, 25, 25],
    },
    {
      name: 'an override of the climb speed',
      character: { ...ranger, overrides: { 'speed.climb': 15 } },
      speeds: [40, 15, 40],
    },
    {
      name: 'a higher fixed climb speed',
      character: { ...ranger, owned: ['feature:glass-sprinter'], extra: [sprinter] },
      speeds: [40, 50, 40],
    },
    { name: 'a Thief', character: thief, speeds: [30, 30, undefined] },
    { name: 'a Rogue below the subclass', character: { ...thief, level: 2 }, speeds: [30, undefined, undefined] },
    {
      name: 'a Warlock with Gift of the Depths',
      character: { classId: 'warlock', level: 5, owned: ['feature:warlock-gift-of-the-depths'] },
      speeds: [30, undefined, 30],
    },
  ])('is calculated for $name', ({ character, speeds }) => {
    expect(speedsOf(character)).toEqual(speeds);
  });
});

describe('a magic item with a speed equal to the Speed', () => {
  it.each([
    { item: 'slippers-of-spider-climbing', speeds: [30, 30, undefined] },
    { item: 'cloak-of-arachnida', speeds: [30, 30, undefined] },
    { item: 'gloves-of-swimming-and-climbing', speeds: [30, 30, 30] },
  ])('counts only while it is equipped: $item', ({ item, speeds }) => {
    const entry = id(`magic-item:${item}`);
    const speedsWith = (equipped: boolean) => {
      const inventory = { row: { entry, quantity: 1, equipped, states: { attuned: true } } };
      const { values } = deriveStats({ ...armored({ classId: 'fighter' }), play: { inventory } }, testHost());
      return ['speed.walk', 'speed.climb', 'speed.swim'].map((key) => values[key]);
    };

    expect(speedsWith(false)).toEqual([30, undefined, undefined]);
    expect(speedsWith(true)).toEqual(speeds);
  });
});

describe('an entry of a content pack with the same data', () => {
  const copyOf = (local: string): Entry => ({ ...entryOf(local), id: id('feature:glass-copy') });

  it('gives the bonus of the entry of the SRD', () => {
    const { values } = play({
      classId: 'fighter',
      abilities: { int: 14, wis: 16 },
      owned: ['feature:glass-copy'],
      choices: picked('glass-copy#primal-order', 'magician'),
      extra: [copyOf('feature:druid-primal-order')],
    });

    expect([values['skill.arcana'], values['skill.nature']]).toEqual([5, 5]);
  });

  it('gives the cantrip bonus and the speed of the entry of the SRD', () => {
    const blast = caster(
      {
        classId: 'warlock',
        abilities: { cha: 16 },
        owned: ['feature:glass-copy'],
        choices: { [id('feature:glass-copy#cantrip')]: { entries: [id('spell:eldritch-blast')] } },
        extra: [copyOf('feature:warlock-agonizing-blast')],
      },
      ['eldritch-blast'],
    );
    const depths: Built = {
      classId: 'fighter',
      owned: ['feature:glass-copy'],
      extra: [copyOf('feature:warlock-gift-of-the-depths')],
    };

    expect(damageOf(blast, 'eldritch-blast-attack')).toBe('1d10+3');
    expect(speedsOf(depths)).toEqual([30, undefined, 30]);
  });
});

describe('a rule that cannot be read', () => {
  const amount = { value: 'wisModifier' };

  it.each([
    'not a rule',
    { kind: 'aura' },
    { kind: 'bonus', targets: ['str'], amount },
    { kind: 'bonus', targets: 'skill.stealth', amount },
    { kind: 'bonus', targets: [], amount },
    { kind: 'bonus', targets: ['skill.stealth'], amount: 'two' },
    { kind: 'bonus', targets: ['skill.stealth'], amount: { value: 'wisModifier', min: '1' } },
    { kind: 'bonus', targets: ['skill.stealth'], amount, option: { choice: 'gift' } },
    { kind: 'half-proficiency', option: 'gift' },
    { kind: 'spell-damage', amount },
    { kind: 'spell-damage', spells: { by: 'tags', tags: [] }, amount },
    { kind: 'spell-damage', spells: { by: 'choice' }, amount },
    { kind: 'spell-damage', spells: { by: 'school', tags: ['cantrip'] }, amount },
    { kind: 'speed', movements: ['walk'] },
    { kind: 'speed' },
  ])('is ignored: %j', (rule) => {
    expect(valueRulesOf(invented('broken', { valueRules: [rule] }))).toEqual([]);
  });

  it('does not stop the sheet, and the other rules of the entry count', () => {
    const broken = invented('broken', {
      valueRules: [
        null,
        { kind: 'bonus', targets: ['skill.stealth'], amount: { value: 'glass', min: 1 } },
        { kind: 'bonus', targets: ['skill.history'], amount: { value: 'proficiencyBonus' } },
      ],
    });
    const { values } = play({
      classId: 'fighter',
      abilities: { dex: 10, int: 10 },
      owned: ['feature:glass-broken'],
      extra: [broken],
    });

    expect([values['skill.stealth'], values['skill.history']]).toEqual([0, 2]);
  });
});

describe('permanent advantage', () => {
  const barbarian = (level: number): Built => ({ classId: 'barbarian', level });
  const champion = (level: number): Built => ({ classId: 'fighter', level, owned: ['subclass:champion'] });
  const gnome: Built = { classId: 'fighter', species: 'species:gnome' };

  const favored = ({ draft, host }: ReturnType<typeof play>, options: Record<string, string> = {}) =>
    describeRolls({ character: draft, options }, host)
      .filter((roll) => roll.circumstance?.tone === 'favorable')
      .map((roll) => roll.id);

  it.each([
    { name: 'Danger Sense', character: barbarian, level: 2, ids: ['save-dex'] },
    { name: 'Feral Instinct', character: barbarian, level: 7, ids: ['initiative'] },
    { name: 'Remarkable Athlete', character: champion, level: 3, ids: ['initiative', 'skill-athletics'] },
  ])('comes with $name at level $level', ({ name, character, level, ids }) => {
    const before = play(character(level - 1));
    const after = play(character(level));

    for (const rollId of ids) {
      expect(before.roll(rollId).dice).toMatch(/^1d20/);
      expect(after.roll(rollId).dice).toMatch(/^2d20kh1/);
      expect(after.roll(rollId).circumstance).toEqual({
        tone: 'favorable',
        label: 'Advantage',
        short: 'A',
        reason: name,
      });
    }
    expect(favored(after)).toEqual(expect.arrayContaining(ids));
  });

  it('comes with Gnomish Cunning on three saving throws', () => {
    expect(favored(play(gnome))).toEqual(['save-int', 'save-wis', 'save-cha']);
  });

  it('says it in German', () => {
    const { draft } = play(barbarian(7));
    const [initiative] = describeRolls({ character: draft }, testHost({ locale: 'de' }));

    expect(initiative!.circumstance).toEqual({
      tone: 'favorable',
      label: 'Vorteil',
      short: 'V',
      reason: 'Wilder Instinkt',
    });
  });

  it('cancels out with untrained armor', () => {
    const { draft, host, roll } = play({ classId: 'barbarian', level: 7, wear: ['chain-mail'] });
    const save: Roll = { id: 'save-dex', type: 'save', stat: 'dex' };

    for (const rollId of ['initiative', 'save-dex']) {
      expect(roll(rollId).dice).toMatch(/^1d20/);
      expect(roll(rollId)).not.toHaveProperty('circumstance');
    }
    expect(resolveRoll({ roll: save, character: draft }, host).dice).toHaveLength(1);
  });

  it.each<{ name: string; roll: Roll }>([
    { name: 'a saving throw', roll: { id: 'save-dex', type: 'save', stat: 'dex' } },
    { name: 'initiative', roll: { id: 'initiative', type: 'check', stat: 'dex' } },
    { name: 'a skill check', roll: { id: 'climb', type: 'check', stat: 'str', skill: skill('athletics') } },
  ])('counts when $name is rolled', ({ roll }) => {
    const { draft, host } = play({
      classId: 'barbarian',
      level: 7,
      owned: ['feature:champion-remarkable-athlete'],
    });
    const diceOf = (advantage?: string) =>
      resolveRoll({ roll, character: draft, ...(advantage ? { options: { advantage } } : {}) }, host).dice.length;

    expect([diceOf(), diceOf('advantage'), diceOf('disadvantage')]).toEqual([2, 2, 1]);
  });

  it('is no longer marked with a disadvantage of the player', () => {
    const built = play(barbarian(7));
    const rolls = describeRolls({ character: built.draft, options: { advantage: 'disadvantage' } }, built.host);
    const initiative = rolls.find((roll) => roll.id === 'initiative')!;

    expect(initiative.dice).toMatch(/^1d20/);
    expect(initiative).not.toHaveProperty('circumstance');
    expect(favored(built, { advantage: 'advantage' })).toContain('initiative');
  });

  const eye = (targets: string[], rest: object = {}) =>
    invented('eye', { valueRules: [{ kind: 'advantage', targets, ...rest }] });
  const watcher = (entry: Entry, more: Partial<Built> = {}) =>
    play({ classId: 'fighter', owned: ['feature:glass-eye'], extra: [entry], ...more });

  it.each(['perception', 'investigation', 'insight'])('adds 5 to passive %s', (slug) => {
    const plain = watcher(eye(['initiative']));
    const sharp = watcher(eye([`skill.${slug}`]));

    expect(sharp.values[`passive.${slug}`]).toBe(plain.values[`passive.${slug}`]! + 5);
  });

  it('holds only from its level and with its option', () => {
    const entry: Entry = {
      ...eye(['save.con'], { from: 3, option: { choice: 'gift', option: 'glass' } }),
      choices: [{ id: 'gift', type: 'pick', count: 1, options: [{ id: 'glass' }, { id: 'sand' }] }],
    };
    const diceOf = (level: number, option: string) =>
      watcher(entry, { level, choices: picked('glass-eye#gift', option) }).roll('save-con').dice!.split('+')[0];

    expect([diceOf(2, 'glass'), diceOf(3, 'sand'), diceOf(3, 'glass')]).toEqual(['1d20', '1d20', '2d20kh1']);
  });

  it('ignores a rule with a target it does not know', () => {
    expect(favored(watcher(eye(['initiative', 'skill.glass-blowing'])))).toEqual([]);
  });
});
