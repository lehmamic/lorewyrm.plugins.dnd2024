import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { armored } from './test/armored';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';

const text = (en: string) => ({ en, de: `${en} (de)` });
const slug = (id: string) => id.split(':').pop()!;
const ofType = (type: string) => packEntries.filter((entry) => entry.type === type);

type Hero = {
  classId: string;
  level?: number;
  subclass?: string;
  species?: string;
  entries?: CharacterDraft['entries'];
  choices?: CharacterDraft['choices'];
  abilities?: Record<string, number>;
  wear?: string[];
};

function draftOf({ classId, level = 1, subclass, species = 'human', entries = [], choices = {}, abilities, wear }: Hero) {
  const draft = armored({ classId, level, abilities, wear });
  return {
    ...draft,
    entries: [
      ...draft.entries,
      { id: `dnd-2024:species:${species}` },
      ...(subclass ? [{ id: `dnd-2024:subclass:${subclass}` }] : []),
      ...entries,
    ],
    choices: { ...draft.choices, ...choices },
  };
}

function derive(hero: Hero, extra: Entry[] = []) {
  const host = testHost({ extra });
  const character = draftOf({ ...hero, entries: [...(hero.entries ?? []), ...extra.map(({ id }) => ({ id, as: 'prepared' }))] });
  const stats = deriveStats(character, host);
  const rolls = new Map(describeRolls({ character }, host).map((roll) => [roll.id, roll]));
  const action = (id: string) => stats.actions!.find((found) => found.id === id);
  const damage = (id: string) =>
    (action(id)?.rolls ?? []).flatMap((roll) => {
      const found = rolls.get(roll)!;
      return found.type === 'damage' ? [found.text] : [];
    });
  return { stats, actions: stats.actions!, action, damage, rolls };
}

const pick = (entry: string, choice: string, option: string) => ({
  [`dnd-2024:${entry}#${choice}`]: { options: [option] },
});

describe('the extra damage of the SRD', () => {
  it.each<{ row: string; hero: Hero; damage: string[]; group?: string }>([
    { row: 'rogue-sneak-attack-sneak-attack', hero: { classId: 'rogue' }, damage: ['1d6'] },
    { row: 'rogue-sneak-attack-sneak-attack', hero: { classId: 'rogue', level: 20 }, damage: ['10d6'] },
    { row: 'barbarian-rage-rage', hero: { classId: 'barbarian' }, damage: ['2'], group: 'bonus-action' },
    { row: 'barbarian-rage-rage', hero: { classId: 'barbarian', level: 16 }, damage: ['4'], group: 'bonus-action' },
    { row: 'barbarian-brutal-strike-brutal-strike', hero: { classId: 'barbarian', level: 9 }, damage: ['1d10'] },
    { row: 'barbarian-brutal-strike-brutal-strike', hero: { classId: 'barbarian', level: 17 }, damage: ['2d10'] },
    {
      row: 'path-of-the-berserker-frenzy-frenzy',
      hero: { classId: 'barbarian', level: 9, subclass: 'path-of-the-berserker' },
      damage: ['3d6'],
    },
    {
      row: 'cleric-blessed-strikes-divine-strike',
      hero: { classId: 'cleric', level: 14, choices: pick('feature:cleric-blessed-strikes', 'blessed-strikes', 'divine-strike') },
      damage: ['2d8 necrotic or radiant'],
    },
    {
      row: 'druid-elemental-fury-primal-strike',
      hero: { classId: 'druid', level: 7, choices: pick('feature:druid-elemental-fury', 'elemental-fury', 'primal-strike') },
      damage: ['1d8 cold, fire, lightning or thunder'],
    },
    {
      row: 'hunter-hunters-prey-colossus-slayer',
      hero: { classId: 'ranger', level: 3, subclass: 'hunter', choices: pick('feature:hunter-hunters-prey', 'hunters-prey', 'colossus-slayer') },
      damage: ['1d8'],
    },
    { row: 'hunter-superior-hunters-prey-superior-hunters-prey', hero: { classId: 'ranger', level: 11, subclass: 'hunter' }, damage: ['1d6 force'] },
    { row: 'hunter-superior-hunters-prey-superior-hunters-prey', hero: { classId: 'ranger', level: 20, subclass: 'hunter' }, damage: ['1d10 force'] },
    { row: 'paladin-radiant-strikes-radiant-strikes', hero: { classId: 'paladin', level: 11 }, damage: ['1d8 radiant'] },
    {
      row: 'warlock-eldritch-smite-eldritch-smite',
      hero: { classId: 'warlock', level: 5, entries: [{ id: 'dnd-2024:feature:warlock-eldritch-smite' }] },
      damage: ['4d8 force'],
    },
    {
      row: 'warlock-eldritch-smite-eldritch-smite',
      hero: { classId: 'warlock', level: 9, entries: [{ id: 'dnd-2024:feature:warlock-eldritch-smite' }] },
      damage: ['6d8 force'],
    },
    {
      row: 'fiend-patron-hurl-through-hell-hurl-through-hell',
      hero: { classId: 'warlock', level: 14, subclass: 'fiend-patron' },
      damage: ['8d10 psychic'],
    },
    {
      row: 'goliath-fires-burn',
      hero: { classId: 'fighter', species: 'goliath', choices: pick('species:goliath', 'giant-ancestry', 'fires-burn') },
      damage: ['1d10 fire'],
    },
  ])('gives $row $damage', ({ row, hero, damage, group }) => {
    const found = derive(hero);

    expect(found.damage(row)).toEqual(damage);
    expect(found.action(row)!.group).toBe(group);
  });

  it('shows only the picked option of Blessed Strikes, and no damage for Potent Spellcasting', () => {
    const choices = pick('feature:cleric-blessed-strikes', 'blessed-strikes', 'potent-spellcasting');
    const { actions, damage } = derive({ classId: 'cleric', level: 7, choices });
    const rows = actions.filter(({ entry }) => entry === 'dnd-2024:feature:cleric-blessed-strikes');

    expect(rows.map(({ id }) => id)).toEqual(['cleric-blessed-strikes-potent-spellcasting']);
    expect(rows[0]!.properties!.en).toMatch(/^Always: /);
    expect(damage(rows[0]!.id)).toEqual([]);
  });

  it.each(['str', 'dex'])('adds the %s score that Irresistible Offense raised', (ability) => {
    const feat = 'dnd-2024:feat:boon-of-irresistible-offense';
    const hero = {
      classId: 'fighter',
      level: 19,
      abilities: { str: 18, dex: 15 },
      entries: [{ id: feat }],
      choices: { [`${feat}#ability-score`]: { assign: { [ability]: 1 } } },
    };
    const { actions, damage, stats } = derive(hero);
    const rows = actions.filter(({ entry }) => entry === feat);

    expect(rows).toHaveLength(1);
    expect(damage(rows[0]!.id)).toEqual([`${stats.values[ability]}`]);
  });

  it('keeps the damage of Rage and says in heavy armor that Rage is not available', () => {
    const { action, damage } = derive({ classId: 'barbarian', wear: ['plate'] });

    expect(action('barbarian-rage-rage')!.properties!.en).toMatch(/^Not available/);
    expect(damage('barbarian-rage-rage')).toEqual(['2']);
  });
});

describe('the rows of spells that add to a hit', () => {
  const smites = ['divine-smite', 'searing-smite', 'shining-smite', 'ensnaring-strike', 'divine-favor', 'hex', 'hunters-mark', 'magic-weapon'];

  it.each(smites)('lists %s as a Bonus Action with damage and the level of the spell', (spell) => {
    const { action, damage } = derive({ classId: 'paladin', level: 9, entries: [{ id: `dnd-2024:spell:${spell}`, as: 'prepared' }] });
    const level = spell === 'shining-smite' || spell === 'magic-weapon' ? 2 : 1;

    expect(action(spell)!.group).toBe('bonus-action');
    expect(action(spell)!.properties!.en).toMatch(new RegExp(`^Level ${level}: `));
    expect(action(spell)!.properties!.de).toMatch(new RegExp(`^${level}\\. Grad: `));
    expect(damage(spell).length).toBeGreaterThan(0);
  });

  it('has no row for a spell that is only in the spellbook', () => {
    const { action } = derive({ classId: 'wizard', entries: [{ id: 'dnd-2024:spell:magic-weapon', as: 'spellbook' }] });

    expect(action('magic-weapon')).toBeUndefined();
  });

  it.each([
    { classId: 'paladin', level: 2, spell: 'divine-smite', resource: 'paladinsSmite' },
    { classId: 'ranger', level: 1, spell: 'hunters-mark', resource: 'favoredEnemy' },
  ])('ticks the free cast of $spell at the row of the spell', ({ classId, level, spell, resource }) => {
    const { actions } = derive({ classId, level });

    expect(actions.filter((action) => action.resource === resource).map(({ id }) => id)).toEqual([spell]);
    expect(actions.find(({ id }) => id === spell)!.description!.en).toContain('without expending a spell slot');
  });

  it('gives Hunter’s Mark a d10 at Ranger level 20', () => {
    expect(derive({ classId: 'ranger', level: 19 }).damage('hunters-mark')).toEqual(['1d6 force']);
    expect(derive({ classId: 'ranger', level: 20 }).damage('hunters-mark')).toEqual(['1d10 force']);
  });

  it('lists a spell of the Tiefling once, with its free cast', () => {
    const { actions } = derive({
      classId: 'fighter',
      level: 3,
      species: 'tiefling',
      choices: { ...pick('species:tiefling', 'legacy', 'infernal'), ...pick('species:tiefling', 'spellcasting-ability', 'cha') },
    });
    const rebukes = actions.filter(({ label }) => label.en === 'Hellish Rebuke');

    expect(rebukes.map(({ id, resource }) => [id, resource])).toEqual([['hellish-rebuke', 'fiendishLegacy3']]);
  });
});

describe('Potent Spellcasting of the Druid', () => {
  const druid = (level: number) =>
    derive({
      classId: 'druid',
      level,
      abilities: { wis: 16 },
      choices: {
        'dnd-2024:class:druid#subclass': { entries: ['dnd-2024:subclass:circle-of-the-land'] },
        ...pick('feature:druid-elemental-fury', 'elemental-fury', 'potent-spellcasting'),
        ...pick('feature:circle-of-the-land-circle-of-the-land-spells', 'land', 'polar-land'),
        'dnd-2024:class:druid#cantrips-1': { entries: ['dnd-2024:spell:poison-spray'] },
      },
    });
  const row = (level: number, spell: string) => {
    const { action, rolls } = druid(level);
    const { rolls: [attack] = [], range } = action(spell)!;
    return { damage: rolls.get(attack!)!.damage!.map(({ text }) => text), range: range?.en };
  };

  it.each([
    { spell: 'poison-spray', level: 14, damage: '3d12+3 poison', range: '30 ft.' },
    { spell: 'poison-spray', level: 15, damage: '3d12+3 poison', range: '330 ft.' },
    { spell: 'ray-of-frost', level: 14, damage: '3d8+3 cold', range: '60 ft.' },
    { spell: 'ray-of-frost', level: 15, damage: '3d8+3 cold', range: '360 ft.' },
  ])('counts for the cantrip $spell at Druid level $level', ({ spell, level, damage, range }) => {
    expect(row(level, spell)).toEqual({ damage: [damage], range });
  });
});

describe('the extra damage of a content pack', () => {
  const feature = (name: string, data: Entry['data']): Entry => ({
    id: `dnd-2024:feature:${name}`,
    type: 'feature',
    name: text(name),
    data,
  });
  const action = (more: object) => ({ actions: [{ id: 'glass-edge', text: text('Cut.'), ...more }] });
  const fixed = (amount: number) => ({ kind: 'fixed', amount });

  it('has its condition and a flat or rolled damage with the damage types', () => {
    const flat = feature('glass-edge', action({ condition: text('Always'), damage: { count: fixed(3) } }));
    const rolled = feature(
      'glass-edge',
      action({ damage: { count: { kind: 'value', value: 'level', plus: 1 }, die: fixed(4), types: ['fire'] } }),
    );

    const first = derive({ classId: 'fighter' }, [flat]);
    const second = derive({ classId: 'fighter', level: 2 }, [rolled]);

    expect(first.action('glass-edge')!.properties).toEqual(text('Always'));
    expect(first.damage('glass-edge')).toEqual(['3']);
    expect(second.damage('glass-edge')).toEqual(['3d4 fire']);
  });

  it.each([
    { condition: 7 },
    { damage: { die: { kind: 'fixed', amount: 4 } } },
    { damage: { count: { kind: 'fixed', amount: 1 }, die: 4 } },
    { damage: { count: { kind: 'fixed', amount: 1 }, types: 'fire' } },
    { spell: 7 },
  ])('ignores an action with the broken field %j', (broken) => {
    const { action: found } = derive({ classId: 'fighter' }, [feature('glass-edge', action(broken))]);

    expect(found('glass-edge')).toBeUndefined();
  });

  const bolt: Entry = {
    id: 'dnd-2024:spell:glass-bolt',
    type: 'spell',
    name: text('glass-bolt'),
    data: { level: 0, castingTime: 'Action' },
    rolls: [
      { id: 'attack', type: 'attack', stat: 'spellAttack' },
      { id: 'damage', type: 'damage', dice: '1d6', damageType: 'force' },
    ],
  };
  const caster = feature('glass-caster', {
    actions: [{ id: 'free', text: text('Free.'), resource: 'glass', spell: bolt.id }],
    uses: [{ resource: 'glass', max: fixed(1), recharge: 'long-rest' }],
  });

  it('gives the free cast to the row of the spell, and lists it alone without the spell', () => {
    const withSpell = derive({ classId: 'wizard' }, [bolt, caster]);
    const without = derive({ classId: 'wizard' }, [caster]);

    expect(withSpell.action('glass-caster-free')).toBeUndefined();
    expect(withSpell.action('glass-bolt')).toMatchObject({ resource: 'glass', description: text('Free.') });
    expect(without.action('glass-caster-free')!.resource).toBe('glass');
  });

  it('keeps every row when a spell names itself as the spell that it casts', () => {
    const own: Entry = {
      ...bolt,
      data: { ...(bolt.data as object), actions: [{ id: 'glass-bolt', text: text('Again.'), spell: bolt.id }] },
    };
    const ids = (extra: Entry[]) => derive({ classId: 'wizard' }, extra).actions.map(({ id }) => id);

    expect(ids([own])).toEqual(ids([bolt]));
  });

  it('changes the die of the spells that a value rule names', () => {
    const die = feature('glass-die', { valueRules: [{ kind: 'spell-die', spells: { by: 'ids', ids: [bolt.id] }, sides: 12 }] });

    expect(derive({ classId: 'wizard' }, [bolt, die]).damage('glass-bolt')).toEqual(['1d12 force']);
  });

  it('lists a resource whose key only starts like one of the plugin', () => {
    const entry = feature('glass-uses', { uses: [{ resource: 'hitDiceBonus', max: fixed(2), recharge: 'long-rest' }] });

    expect(derive({ classId: 'fighter' }, [entry]).action('glass-uses')!.resource).toBe('hitDiceBonus');
  });

  it('marks the flat damage of a spell as not possible in armor without training', () => {
    const blade: Entry = {
      ...bolt,
      id: 'dnd-2024:spell:glass-blade',
      data: { level: 1, ...action({ damage: { count: fixed(1) } }) },
      rolls: [],
    };
    const inArmor = derive({ classId: 'wizard', wear: ['chain-mail'] }, [blade]);
    const without = derive({ classId: 'wizard' }, [blade]);
    const id = without.action('glass-blade-glass-edge')!.rolls![0]!;

    expect(inArmor.rolls.get(id)!.circumstance?.tone).toBe('impossible');
    expect(without.rolls.get(id)!.circumstance).toBeUndefined();
  });

  it('lists a resource that no action names under its entry, so that its uses can be ticked', () => {
    const entry = feature('glass-uses', { uses: [{ resource: 'glass', max: fixed(2), recharge: 'long-rest' }] });

    const { action: found } = derive({ classId: 'fighter' }, [entry]);

    expect(found('glass-uses')).toEqual({ id: 'glass-uses', label: text('glass-uses'), resource: 'glass', entry: entry.id });
  });
});

describe('the limited uses of the SRD', () => {
  const elsewhere = /^(hitPoints|hitDice|attunement|pactSlots|spellSlots\..+|deathSaves\..+)$/;
  const levels = Array.from({ length: 20 }, (_, index) => index + 1);
  const host = testHost();
  const unticked = (hero: Hero) =>
    levels.flatMap((level) => {
      const stats = deriveStats(draftOf({ ...hero, level }), host);
      const named = new Set(stats.actions!.filter(({ description }) => description).map(({ resource }) => resource));
      return Object.keys(stats.resources!)
        .filter((resource) => !elsewhere.test(resource) && !named.has(resource))
        .map((resource) => `${resource} at level ${level}`);
    });

  it.each(
    ofType('subclass').map(({ id, data }) => ({ classId: (data as { class: string }).class.split(':').pop()!, id })),
  )('each have an action for $id', ({ classId, id }) => {
    expect(unticked({ classId, subclass: slug(id) })).toEqual([]);
  });

  const species = ofType('species').flatMap(({ id, choices = [] }) => {
    const picks = choices.flatMap((choice) =>
      choice.type === 'pick' && choice.options
        ? [{ key: `${id}#${choice.id}`, options: choice.options.map((option) => option.id) }]
        : [],
    );
    const first = Object.fromEntries(picks.map(({ key, options }) => [key, { options: [options[0]!] }]));
    const variants = picks.flatMap(({ key, options }) =>
      options.map((option) => ({ ...first, [key]: { options: [option] } })),
    );
    return (variants.length > 0 ? variants : [first]).map((picked) => ({ id, picked }));
  });

  it.each(species)('each have an action for $id $picked', ({ id, picked }) => {
    expect(unticked({ classId: 'fighter', species: slug(id), choices: picked })).toEqual([]);
  });

  const feats = ofType('feat').map(({ id }) => id);

  it.each(feats)('each have an action for %s', (id) => {
    expect(unticked({ classId: 'fighter', entries: [{ id }] })).toEqual([]);
  });
});
