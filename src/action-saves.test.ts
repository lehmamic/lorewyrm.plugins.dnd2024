import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { actionId } from './action-damage';
import { type ActionRule, actionsOf } from './action-rules';
import { describeRolls } from './describe';
import { slugOf } from './entry-rolls';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';
import { packEntries } from './test/pack';
import { unarmedRollIds } from './unarmed-strike';

const text = (en: string) => ({ en, de: `${en} (de)` });
const id = (local: string) => `dnd-2024:${local}`;
const pick = (entry: string, choice: string, option: string) => ({
  [`${id(entry)}#${choice}`]: { options: [option] },
});

function sheetOf(character: CharacterDraft, extra: Entry[] = [], locale?: string) {
  const host = testHost({ extra, locale });
  const { actions = [], values } = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const row = (rowId: string) => actions.find((action) => action.id === rowId);
  const rollsAt = (rowId: string) => (row(rowId)?.rolls ?? []).map((rollId) => rolls.find((found) => found.id === rollId)!);
  const saves = (rowId: string) =>
    rollsAt(rowId)
      .filter((roll) => roll.type === 'save')
      .map((roll) => `${roll.label}: ${roll.text}`);
  const damage = (rowId: string) => rollsAt(rowId).flatMap((roll) => (roll.type === 'damage' ? [roll.text] : []));
  return { values, rolls, row, rollsAt, saves, damage };
}

function withEntries(hero: Armored, extra: Entry[]): CharacterDraft {
  const plain = armored(hero);
  return { ...plain, entries: [...plain.entries, ...extra.map(({ id: entry }) => ({ id: entry }))] };
}

const dragonborn = (level: number, ancestry?: string): CharacterDraft => {
  const plain = armored({ classId: 'fighter', level, abilities: { con: 16 } });
  return {
    ...plain,
    entries: plain.entries.map((entry) => (entry.id === id('species:human') ? { id: id('species:dragonborn') } : entry)),
    choices: ancestry ? pick('species:dragonborn', 'draconic-ancestry', ancestry) : {},
  };
};

const breath = 'dragonborn-breath-weapon';

const glassArts = (actions: object[], rest: object = {}): Entry => ({
  id: 'demo:feature:glass-arts',
  type: 'feature',
  name: text('Glass Arts'),
  data: { actions: actions.map((action, index) => ({ id: `act-${index + 1}`, text: text('Glass.'), ...action })) },
  ...rest,
});

describe('the saving throws of the SRD features', () => {
  const berserker = { classId: 'barbarian', owned: ['subclass:path-of-the-berserker'] };
  const openHand = { classId: 'monk', owned: ['subclass:warrior-of-the-open-hand'] };

  it.each<{ row: string; hero: Armored; saves: string[] }>([
    {
      row: 'monk-stunning-strike-stunning-strike',
      hero: { classId: 'monk', level: 5, abilities: { wis: 16 } },
      saves: ['Stunning Strike: DC 14 CON'],
    },
    {
      row: 'monk-deflect-attacks-redirect',
      hero: { classId: 'monk', level: 3 },
      saves: ['Deflect Attacks (1 Focus Point): DC 12 DEX'],
    },
    {
      row: 'warrior-of-the-open-hand-quivering-palm-end-vibrations',
      hero: { ...openHand, level: 17, abilities: { wis: 18 } },
      saves: ['Quivering Palm: End Vibrations: DC 18 CON'],
    },
    {
      row: 'warrior-of-the-open-hand-open-hand-technique-open-hand-technique',
      hero: { ...openHand, level: 3, abilities: { wis: 16 } },
      saves: ['Push: DC 13 STR', 'Topple: DC 13 DEX'],
    },
    {
      row: 'path-of-the-berserker-intimidating-presence-intimidating-presence',
      hero: { ...berserker, level: 14, abilities: { str: 18 } },
      saves: ['Intimidating Presence: DC 17 WIS'],
    },
    {
      row: 'rogue-cunning-strike-cunning-strike',
      hero: { classId: 'rogue', level: 5, abilities: { dex: 18 } },
      saves: ['Poison (1d6): DC 15 CON', 'Trip (1d6): DC 15 DEX'],
    },
    {
      row: 'rogue-devious-strikes-devious-strikes',
      hero: { classId: 'rogue', level: 14, abilities: { dex: 18 } },
      saves: ['Daze (2d6): DC 17 CON', 'Knock Out (6d6): DC 17 CON', 'Obscure (3d6): DC 17 DEX'],
    },
    {
      row: 'cleric-channel-divinity-divine-spark',
      hero: { classId: 'cleric', level: 2, abilities: { wis: 16 } },
      saves: ['Divine Spark: DC 13 CON'],
    },
    {
      row: 'cleric-channel-divinity-turn-undead',
      hero: { classId: 'cleric', level: 2, abilities: { wis: 16 } },
      saves: ['Turn Undead: DC 13 WIS'],
    },
    {
      row: 'circle-of-the-land-lands-aid-lands-aid',
      hero: { classId: 'druid', level: 3, abilities: { wis: 16 }, owned: ['subclass:circle-of-the-land'] },
      saves: ['Land’s Aid: DC 13 CON'],
    },
    {
      row: 'fiend-patron-hurl-through-hell-hurl-through-hell',
      hero: { classId: 'warlock', level: 14, abilities: { cha: 18 }, owned: ['subclass:fiend-patron'] },
      saves: ['Hurl Through Hell: DC 17 CHA'],
    },
    {
      row: 'paladin-abjure-foes-abjure-foes',
      hero: { classId: 'paladin', level: 9, abilities: { cha: 16 } },
      saves: ['Abjure Foes: DC 15 WIS'],
    },
  ])('show $saves at $row', ({ row, hero, saves }) => {
    expect(sheetOf(armored(hero)).saves(row)).toEqual(saves);
  });

  it('show the Breath Weapon with its DC, in German too', () => {
    expect(sheetOf(dragonborn(5)).saves(breath)).toEqual(['Breath Weapon: DC 14 DEX']);
    expect(sheetOf(dragonborn(5), [], 'de').saves(breath)).toEqual(['Odemwaffe: SG 14 GES']);
  });

  it('say that a success halves the damage', () => {
    expect(sheetOf(dragonborn(1)).rollsAt(breath)[0]).toMatchObject({
      type: 'save',
      difficulty: 13,
      onSuccess: 'half',
      entry: id('feature:dragonborn-breath-weapon'),
    });
  });

  it.each([
    ['black', 'acid'],
    ['blue', 'lightning'],
    ['brass', 'fire'],
    ['bronze', 'lightning'],
    ['copper', 'acid'],
    ['gold', 'fire'],
    ['green', 'poison'],
    ['red', 'fire'],
    ['silver', 'cold'],
    ['white', 'cold'],
  ])('give the Breath Weapon of a %s dragon %s damage', (ancestry, type) => {
    expect(sheetOf(dragonborn(1, ancestry)).damage(breath)).toEqual([`1d10 ${type}`]);
  });

  it('give the Breath Weapon no damage type without an ancestry', () => {
    expect(sheetOf(dragonborn(1)).damage(breath)).toEqual(['1d10']);
  });

  it('roll the damage and the healing of Land’s Aid apart', () => {
    const druid = armored({ classId: 'druid', level: 3, owned: ['subclass:circle-of-the-land'] });
    const { rollsAt, damage } = sheetOf(druid);
    const row = 'circle-of-the-land-lands-aid-lands-aid';

    expect(damage(row)).toEqual(['2d6 necrotic', '2d6 healing']);
    expect(rollsAt(row).map(({ label }) => label)).toEqual(['Land’s Aid', 'Land’s Aid', 'Healing']);
  });
});

describe('the damage at a saving throw', () => {
  const damageAt = ({ rollsAt }: ReturnType<typeof sheetOf>, row: string) =>
    rollsAt(row)
      .filter((roll) => roll.type === 'save')
      .map((roll) => roll.damage?.map(({ text }) => text));

  it('is the one of Divine Spark only at Divine Spark, not at Turn Undead', () => {
    const cleric = sheetOf(armored({ classId: 'cleric', level: 2, abilities: { wis: 16 } }));

    expect(damageAt(cleric, 'cleric-channel-divinity-divine-spark')).toEqual([['1d8+3 healing, necrotic or radiant']]);
    expect(damageAt(cleric, 'cleric-channel-divinity-turn-undead')).toEqual([[]]);
  });

  it('is the one of the same part, when several parts have a save', () => {
    const part = (die: number) => ({
      partOf: 'act-1',
      label: text(`Shard ${die}`),
      save: { abilities: ['dex'], dc: ['str'] },
      damage: { count: { kind: 'fixed', amount: 1 }, die: { kind: 'fixed', amount: die } },
    });
    const entry = glassArts([{}, part(6), part(8)]);

    expect(damageAt(sheetOf(withEntries({ classId: 'fighter' }, [entry]), [entry]), 'glass-arts-act-1')).toEqual([
      ['1d6'],
      ['1d8'],
    ]);
  });
});

describe('the DC against spells with several classes', () => {
  const turnUndead = 'cleric-channel-divinity-turn-undead';

  it('is the one of the Cleric, not of the first class', () => {
    const character = leveled([['wizard', 1], ['cleric', 2]]);
    const sheet = sheetOf(character);

    expect(sheet.values.spellSaveDc).toBe(11);
    expect(sheet.saves(turnUndead)).toEqual(['Turn Undead: DC 13 WIS']);
  });

  it('is the one of the Druid for Land’s Aid', () => {
    const character = leveled([['wizard', 1], ['druid', 3]], {
      choices: { [id('class:druid#subclass')]: { entries: [id('subclass:circle-of-the-land')] } },
    });

    expect(sheetOf(character).saves('circle-of-the-land-lands-aid-lands-aid')).toEqual(['Land’s Aid: DC 13 CON']);
  });

  it.each<{ name: string; character: CharacterDraft }>([
    { name: 'one class', character: armored({ classId: 'cleric', level: 2, abilities: { wis: 16 } }) },
    { name: 'a second class', character: leveled([['wizard', 1], ['cleric', 2]]) },
  ])('has the bonus for the spells of the Cleric with $name', ({ character }) => {
    const bonus = {
      kind: 'spell-bonus',
      targets: ['spellSaveDc'],
      spells: { by: 'class', class: id('class:cleric') },
      amount: 2,
    };
    const glass = { ...glassArts([]), data: { valueRules: [bonus] } };
    const wearer = { ...character, entries: [...character.entries, { id: glass.id }] };
    const savesOf = (draft: CharacterDraft, extra: Entry[]) => sheetOf(draft, extra).saves(turnUndead);

    expect(savesOf(character, [])).toEqual(['Turn Undead: DC 13 WIS']);
    expect(savesOf(wearer, [glass])).toEqual(['Turn Undead: DC 15 WIS']);
  });

  it('follows a value set by hand', () => {
    const character = armored({ classId: 'cleric', level: 2, overrides: { spellSaveDc: 19 } });

    expect(sheetOf(character).saves(turnUndead)).toEqual(['Turn Undead: DC 19 WIS']);
  });

  it('follows a value of the other class set by hand', () => {
    const character = leveled([['wizard', 1], ['cleric', 2]], { play: { overrides: { 'spellSaveDc.wis': 19 } } });

    expect(sheetOf(character).saves(turnUndead)).toEqual(['Turn Undead: DC 19 WIS']);
  });
});

describe('the saving throw of a feature of a content pack', () => {
  const fighter = (extra: Entry[], hero: Partial<Armored> = {}) =>
    sheetOf(withEntries({ classId: 'fighter', level: 5, ...hero }, extra), extra);

  it('counts the highest of several modifiers, and lets the target choose', () => {
    const entry = glassArts([{ save: { abilities: ['str', 'dex'], dc: ['int', 'cha'] } }]);

    expect(fighter([entry], { abilities: { int: 16, cha: 18 } }).saves('glass-arts-act-1')).toEqual([
      'Glass Arts: DC 15 STR or DEX',
    ]);
  });

  it('shows the ability alone against spells without spellcasting', () => {
    const entry = glassArts([{ save: { abilities: ['con'], dc: 'spellcasting' } }]);
    const sheet = fighter([entry]);

    expect(sheet.saves('glass-arts-act-1')).toEqual(['Glass Arts: CON save']);
    expect(sheet.rollsAt('glass-arts-act-1')[0]).not.toHaveProperty('difficulty');
  });

  it('counts against spells with the ability that the feat lets the character choose', () => {
    const feat: Entry = {
      id: 'demo:feat:glass-adept',
      type: 'feat',
      name: text('Glass Adept'),
      data: {
        category: 'general',
        spellcastingAbilityChoice: 'ability-score',
        actions: [{ id: 'act', text: text('Glass.'), save: { abilities: ['wis'], dc: 'spellcasting' } }],
      },
      choices: [{ id: 'ability-score', type: 'assign', targets: ['int', 'cha'], patterns: [[1]], mode: 'add' }],
    };
    const plain = armored({ classId: 'wizard', abilities: { int: 12, cha: 17 } });
    const character = {
      ...plain,
      entries: [...plain.entries, { id: feat.id }],
      choices: { [`${feat.id}#ability-score`]: { assign: { cha: 1 } } },
    };
    const sheet = sheetOf(character, [feat]);

    expect(sheet.values.spellSaveDc).toBe(11);
    expect(sheet.saves('glass-adept-act')).toEqual(['Glass Adept: DC 14 WIS']);
  });

  it('counts against spells with the ability that a feature of a caster names for itself', () => {
    const feature = glassArts([], {
      data: {
        spellcastingAbility: 'cha',
        actions: [{ id: 'act', text: text('Glass.'), save: { abilities: ['dex'], dc: 'spellcasting' } }],
      },
    });
    const subclass: Entry = {
      id: 'demo:subclass:glass',
      type: 'subclass',
      name: text('Glass'),
      data: { class: id('class:cleric') },
      grants: [{ type: 'entry', entry: feature.id }],
    };
    const character = leveled([['cleric', 5]], {
      values: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 20 },
      choices: { [id('class:cleric#subclass')]: { entries: [subclass.id] } },
    });
    const sheet = sheetOf(character, [subclass, feature]);

    expect(sheet.values.spellSaveDc).toBe(14);
    expect(sheet.saves('glass-arts-act')).toEqual(['Glass Arts: DC 16 DEX']);
  });

  it('is at the row of the action that it is a part of', () => {
    const entry = glassArts([
      {},
      { partOf: 'act-1', label: text('Shard'), save: { abilities: ['dex'], dc: ['str'] } },
    ]);
    const sheet = fighter([entry]);

    expect(sheet.saves('glass-arts-act-1')).toEqual(['Shard: DC 13 DEX']);
    expect(sheet.row('glass-arts-act-2')).toBeUndefined();
  });

  it('has an id of its own beside a roll of the entry with the same id', () => {
    const entry = glassArts([{ save: { abilities: ['dex'], dc: ['str'] } }], {
      rolls: [{ id: 'act-1-save', type: 'check', stat: 'str' }] as Roll[],
    });
    const { row, rolls } = fighter([entry]);

    expect(row('glass-arts-act-1')!.rolls).toEqual(['glass-arts-act-1-save', 'glass-arts-act-1-save-2']);
    expect(rolls.filter((roll) => roll.id === 'glass-arts-act-1-save-2').map(({ text }) => text)).toEqual(['DC 13 DEX']);
  });

  it.each([
    ['no DC', { abilities: ['dex'] }],
    ['no ability', { abilities: [], dc: ['str'] }],
    ['an unknown ability', { abilities: ['dex'], dc: ['luck'] }],
    ['an unknown success', { abilities: ['dex'], dc: ['str'], onSuccess: 'none' }],
  ])('drops an action with a save of %s', (_, save) => {
    expect(fighter([glassArts([{ save }])]).row('glass-arts-act-1')).toBeUndefined();
  });

  const glass: Entry = {
    id: 'demo:feature:glass-breath',
    type: 'feature',
    name: text('Glass Breath'),
    choices: [
      {
        id: 'glass',
        type: 'pick',
        count: 1,
        options: [{ id: 'hot', grants: [{ type: 'value', target: 'resistance.fire', amount: 1, mode: 'set' }] }],
      },
    ],
    data: {
      actions: [
        { id: 'breathe', text: text('Glass.'), damage: { count: { kind: 'fixed', amount: 2 }, typeOfChoice: 'glass' } },
        {
          id: 'strike',
          text: text('Glass.'),
          withWeapon: {
            weapons: ['dnd-2024:weapon:longsword'],
            damage: { count: { kind: 'fixed', amount: 1 }, typeOfChoice: 'glass' },
          },
        },
      ],
    },
  };

  it.each([
    ['fire', { options: ['hot'] }, '2 fire', 'fire'],
    ['no type', {}, '2', undefined],
  ])('has damage of %s by the picked option', (_, selection, expected, weaponType) => {
    const plain = withEntries({ classId: 'fighter', weapons: ['longsword'] }, [glass]);
    const character = { ...plain, choices: { [`${glass.id}#glass`]: selection } };
    const sheet = sheetOf(character, [glass]);
    const attack = sheet.rolls.find((roll) => roll.id.startsWith('glass-breath-strike-longsword'))!;

    expect(sheet.damage('glass-breath-breathe')).toEqual([expected]);
    expect(attack.damage![0]!.damageType).toBe(weaponType);
  });
});

const forcesSave = /saving throw|\bsaves?\b|spell save DC|\bDC\b[^.]*\d+\s*(?:plus|\+)/i;
const forcesSaveInGerman = /rettungswurf|\bSG\b[^.]*\d+\s*(?:plus|\+)/i;

const withoutSave: Record<string, string[]> = {
  'changes the own saving throws of the character': [
    'feature:barbarian-rage#rage',
    'feature:bard-countercharm#countercharm',
    'feature:fiend-patron-dark-ones-own-luck#dark-ones-own-luck',
    'feature:fighter-indomitable#indomitable',
    'feature:monk-disciplined-survivor#reroll-save',
    'feature:oath-of-devotion-holy-nimbus#holy-nimbus',
    'feature:sorcerer-extended-spell#extended-spell',
    'feature:warlock-contact-patron#contact-patron',
    'rule:dodge#dodge',
    'magic-item:ring-of-evasion#evade',
    'magic-item:scarab-of-protection#preservation',
    'magic-item:staff-of-charming#reflect-enchantment',
  ],
  'casts a spell from an item, and the text has its DC': [
    'magic-item:cube-of-force#cast-spell',
    'magic-item:eyes-of-charming#cast-spell',
    'magic-item:medallion-of-thoughts#cast-spell',
    'magic-item:orb-of-dragonkind#cast-spell',
    'magic-item:ring-of-animal-influence#cast-spell',
    'magic-item:ring-of-elemental-command#cast-spell',
    'magic-item:ring-of-elemental-command-air#cast-spell',
    'magic-item:ring-of-elemental-command-earth#cast-spell',
    'magic-item:ring-of-elemental-command-fire#cast-spell',
    'magic-item:ring-of-elemental-command-water#cast-spell',
    'magic-item:staff-of-charming#cast-spell',
    'magic-item:staff-of-fire#cast-spell',
    'magic-item:staff-of-frost#cast-spell',
    'magic-item:staff-of-power#cast-spell',
    'magic-item:staff-of-swarming-insects#cast-spell',
    'magic-item:staff-of-the-magi#cast-spell',
    'magic-item:staff-of-the-woodlands#cast-spell',
    'magic-item:trident-of-fish-command#cast-spell',
    'magic-item:wand-of-binding#cast-spell',
    'magic-item:wand-of-fear#cast-spell',
    'magic-item:wand-of-fireballs#cast-spell',
    'magic-item:wand-of-lightning-bolts#cast-spell',
    'magic-item:wand-of-polymorph#cast-spell',
    'magic-item:wand-of-web#cast-spell',
  ],
  'changes a saving throw or a DC that a spell or another feature already has': [
    'feature:barbarian-rage#extend',
    'feature:cleric-sear-undead#sear-undead',
    'feature:sorcerer-careful-spell#careful-spell',
    'feature:sorcerer-heightened-spell#heightened-spell',
    'feature:sorcerer-innate-sorcery#innate-sorcery',
  ],
};

type Forced = { entry: Entry; rule: ActionRule; key: string };

const collectiveOf = ({ type, data }: Entry) =>
  type === 'magic-item' ? packEntries.find((entry) => entry.id === data?.base) : undefined;
const actionsText = (entry: Entry) => JSON.stringify(actionsOf(entry).actions);
const isLikeCollective = (entry: Entry) => {
  const collective = collectiveOf(entry);
  return collective !== undefined && actionsText(entry) === actionsText(collective);
};

const forced: Forced[] = packEntries.filter((entry) => !isLikeCollective(entry)).flatMap((entry) =>
  actionsOf(entry)
    .actions.filter(
      ({ text: { en, de = '' }, condition }) =>
        forcesSave.test(`${en} ${condition?.en ?? ''}`) || forcesSaveInGerman.test(`${de} ${condition?.de ?? ''}`),
    )
    .map((rule) => ({ entry, rule, key: `${entry.id.replace('dnd-2024:', '')}#${rule.id}` })),
);

type Origin = { class?: string; subclass?: string };

function heroWith(entry: Entry, rule: ActionRule): CharacterDraft {
  const data = (entry.data ?? {}) as Origin;
  const classes = packEntries.filter(({ type }) => type === 'class');
  const ofSpell = classes.find(({ id: classId }) => entry.tags?.includes(slugOf(classId)));
  const classSlug = slugOf(data.class ?? ofSpell?.id ?? 'fighter');
  const subclass = data.subclass ? id(`subclass:${slugOf(data.subclass)}`) : undefined;
  const plain = armored({ classId: classSlug, level: 20 });
  if (entry.type === 'magic-item') {
    const [attuning] = Object.keys(entry.data?.attunementBy ?? {}).filter((key) => key.startsWith(id('class:')));
    const worn = { entry: entry.id, quantity: 1, equipped: true, states: { attuned: true } };
    return {
      ...armored({ classId: attuning ? slugOf(attuning) : 'wizard', level: 20 }),
      play: { inventory: { worn } },
    };
  }
  const species = entry.type === 'species' ? entry.id : id('species:human');
  const own = ['species', 'class', 'rule'].includes(entry.type)
    ? []
    : [{ id: entry.id, ...(entry.type === 'spell' ? { as: 'prepared' } : {}) }];
  return {
    ...plain,
    entries: [
      ...plain.entries.map((found) => (found.id === id('species:human') ? { id: species } : found)),
      ...(subclass ? [{ id: subclass }] : []),
      ...own,
    ],
    choices: rule.option ? { [`${entry.id}#${rule.option.choice}`]: { options: [rule.option.option] } } : {},
  };
}

function hasNumberedSave({ entry, rule }: Forced): boolean {
  const { rollsAt } = sheetOf(heroWith(entry, rule));
  const rows = rollsAt(actionId(entry.id, rule.partOf ?? rule.id));
  return rows.some(
    (roll) =>
      roll.type === 'save' &&
      typeof roll.difficulty === 'number' &&
      (['spell', 'magic-item'].includes(entry.type) ||
        (rule.strike === 'save' ? roll.id === unarmedRollIds.save : roll.label === (rule.label?.en ?? entry.name.en))),
  );
}

describe('an action whose text names a saving throw', () => {
  const lacking = forced.filter((found) => !hasNumberedSave(found)).map(({ key }) => key);
  const reasoned = Object.values(withoutSave).flat();

  it('shows the save with a number on its row, or is an exception with a reason', () => {
    expect(lacking.filter((key) => !reasoned.includes(key))).toEqual([]);
  });

  it('is an exception only when the search finds it without such a save', () => {
    expect(reasoned.filter((key) => !lacking.includes(key))).toEqual([]);
  });
});
