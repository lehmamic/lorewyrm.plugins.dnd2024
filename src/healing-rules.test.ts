import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const id = (local: string) => (local.startsWith('demo:') ? local : `dnd-2024:${local}`);
const lifeDomain = { 'dnd-2024:class:cleric#subclass': { entries: ['dnd-2024:subclass:life-domain'] } };

const equippedOf = (extra: Entry[]) =>
  extra.filter(({ type }) => type !== 'spell').map((entry) => ({ id: entry.id, as: 'equipped' }));

type Blocks = Parameters<typeof leveled>[0];
type Sheet = {
  given?: Record<string, string>;
  extra?: Entry[];
  locale?: string;
  subclass?: boolean;
  choices?: CharacterDraft['choices'];
};

function sheetOf(blocks: Blocks, { given = {}, extra = [], locale, subclass = true, choices }: Sheet = {}) {
  const plain = leveled(blocks, { choices: { ...(subclass ? lifeDomain : {}), ...choices } });
  const added = [
    ...Object.entries(given).map(([local, as]) => ({ id: id(local), as })),
    ...equippedOf(extra),
  ];
  const character = { ...plain, entries: [...plain.entries, ...added] };
  const host = testHost({ extra, locale });
  const rolls = describeRolls({ character }, host);
  const shown = (spell: string) =>
    rolls
      .filter(({ entry, type }) => entry === id(spell.includes(':') ? spell : `spell:${spell}`) && type === 'damage')
      .map(({ label, text, alternative }) => `${alternative ? 'or ' : ''}${label}: ${text}`);
  return { rolls, shown, actions: deriveStats(character, host).actions! };
}

const spell = (slug: string) => ({ [`spell:${slug}`]: 'prepared' });

function healingSpell(slug: string, { level = 1, concentration = false, role = 'prepared' } = {}): Entry[] {
  const own: Entry = {
    id: `demo:spell:${slug}`,
    type: 'spell',
    name: { en: 'Glass Salve' },
    data: { level, concentration },
    rolls: [{ id: 'healing', type: 'damage', dice: '1d4', damageType: 'healing' }],
  };
  const giver: Entry = {
    id: `demo:magic-item:${slug}-jar`,
    type: 'magic-item',
    name: { en: 'Glass Jar' },
    grants: [{ type: 'entry', entry: own.id, as: role }],
  };
  return [own, giver];
}

function rules(valueRules: unknown[]): Entry {
  return { id: 'demo:magic-item:glass-charm', type: 'magic-item', name: { en: 'Glass Charm' }, data: { valueRules } };
}

describe('Disciple of Life', () => {
  it('adds 2 and the spell level to the healing of a spell with a slot', () => {
    expect(sheetOf([['cleric', 3]]).shown('cure-wounds')).toEqual(['Cure Wounds: 2d8+6 healing']);
  });

  it('adds to every healing spell of the SRD', () => {
    const healing: Record<string, string[]> = {
      'cure-wounds': ['Cure Wounds: 2d8+6 healing'],
      'healing-word': ['Healing Word: 2d4+6 healing'],
      'prayer-of-healing': ['Prayer of Healing: 2d8+4 healing'],
      'mass-healing-word': ['Mass Healing Word: 2d4+8 healing'],
      'mass-cure-wounds': ['Mass Cure Wounds: 5d8+10 healing'],
      heal: ['Heal: 78 healing'],
      regenerate: ['Regenerate: 4d8+24 healing'],
    };
    const given = Object.assign({}, ...Object.keys(healing).map(spell));
    const { shown } = sheetOf([['cleric', 16]], { given });

    expect(Object.fromEntries(Object.keys(healing).map((slug) => [slug, shown(slug)]))).toEqual(healing);
  });

  it('is not there before level 3 or in another domain', () => {
    const given = spell('cure-wounds');

    expect(sheetOf([['cleric', 2]], { given }).shown('cure-wounds')).toEqual(['Cure Wounds: 2d8+3 healing']);
    expect(sheetOf([['cleric', 3]], { given, subclass: false }).shown('cure-wounds')).toEqual([
      'Cure Wounds: 2d8+3 healing',
    ]);
  });

  it('does not change damage', () => {
    const { rolls } = sheetOf([['cleric', 3]], { given: spell('guiding-bolt') });
    const bolt = rolls.find(({ entry }) => entry === id('spell:guiding-bolt'))!;

    expect(bolt.damage![0]!.text).toBe('4d6 radiant');
  });

  it('counts for the spells of another class', () => {
    const { shown } = sheetOf(
      [
        ['cleric', 3],
        ['bard', 1],
      ],
      { choices: { 'dnd-2024:class:bard#prepared-spells-1': { entries: ['dnd-2024:spell:healing-word'] } } },
    );

    expect(shown('healing-word')).toEqual(['Healing Word: 2d4+6 healing']);
  });

  it('counts the level of the pact slot for a spell without a higher-level effect', () => {
    const blocks: Blocks = [
      ['cleric', 3],
      ['warlock', 3],
    ];
    const extra = [healingSpell('salve')[0]!];
    const choices = { 'dnd-2024:class:warlock#prepared-spells-1': { entries: ['demo:spell:salve'] } };

    expect(sheetOf(blocks, { extra, choices }).shown('demo:spell:salve')).toEqual([
      'Level 1: 1d4+3 healing',
      'or Level 2: 1d4+4 healing',
    ]);
  });

  it('counts the level of the pact slot with the dice of it', () => {
    expect(
      sheetOf([
        ['cleric', 3],
        ['warlock', 3],
      ]).shown('cure-wounds'),
    ).toEqual(['Level 1: 2d8+6 healing', 'or Level 2: 4d8+7 healing']);
  });

  it('gives a second way for a spell that can also be cast without a slot', () => {
    const feat: Entry = {
      id: 'demo:feat:glass-gift',
      type: 'feat',
      name: { en: 'Glass Gift', de: 'Glasgabe' },
      grants: [{ type: 'entry', entry: id('spell:cure-wounds'), as: 'always-prepared' }],
    };
    const { rolls, shown } = sheetOf([['cleric', 3]], { extra: [feat] });
    const ids = rolls.filter(({ entry }) => entry === id('spell:cure-wounds')).map((roll) => roll.id);

    expect(shown('cure-wounds')).toEqual([
      'Cure Wounds: 2d8+3 healing',
      'or Cure Wounds (Disciple of Life): 2d8+6 healing',
    ]);
    expect(new Set(ids).size).toBe(2);
    expect(sheetOf([['cleric', 3]], { extra: [feat], locale: 'de' }).shown('cure-wounds')[1]).toContain(
      '(Jünger des Lebens)',
    );
  });

  it('gives a second way for a spell that can heal on a later turn', () => {
    const { shown } = sheetOf([['cleric', 13]], { given: spell('conjure-celestial') });

    expect(shown('conjure-celestial')).toEqual(
      expect.arrayContaining(['Conjure Celestial: 4d12+3 healing', 'or Conjure Celestial (Disciple of Life): 4d12+12 healing']),
    );
    expect(shown('conjure-celestial').filter((line) => line.includes('radiant'))).toHaveLength(1);
  });

  it('lists the second way at the action of the spell', () => {
    const { rolls, actions } = sheetOf([['cleric', 13]], { given: spell('conjure-celestial') });
    const listed = actions.find(({ entry }) => entry === id('spell:conjure-celestial'))!.rolls!;

    expect(listed.map((rollId) => rolls.find((roll) => roll.id === rollId)!.text)).toContain('4d12+12 healing');
  });

  it.each([
    ['cantrip', { level: 0 }],
    ['spell of an item', {}],
    ['spell at will', { role: 'at-will' }],
  ])('does not change a %s', (_, given) => {
    const { shown } = sheetOf([['cleric', 3]], { extra: healingSpell('salve', given) });

    expect(shown('demo:spell:salve')).toEqual(['Glass Salve: 1d4 healing']);
  });

  it('does not change a spell for which the character has no slot', () => {
    const feat: Entry = {
      id: 'demo:feat:glass-gift',
      type: 'feat',
      name: { en: 'Glass Gift' },
      grants: [{ type: 'entry', entry: id('spell:regenerate'), as: 'always-prepared' }],
    };

    expect(sheetOf([['cleric', 3]], { extra: [feat] }).shown('regenerate')).toEqual(['Regenerate: 4d8+15 healing']);
  });

  it('ignores a rule that it cannot read', () => {
    const extra = [rules([{ kind: 'slot-healing', plus: '2' }, { kind: 'slot-healing' }])];

    expect(sheetOf([['cleric', 2]], { extra, given: spell('cure-wounds') }).shown('cure-wounds')).toEqual([
      'Cure Wounds: 2d8+3 healing',
    ]);
  });
});

describe('Supreme Healing', () => {
  it('counts every healing die of a spell as its maximum', () => {
    const given = { ...spell('regenerate'), ...spell('heal') };
    const { shown, rolls } = sheetOf([['cleric', 17]], { given });
    const cure = rolls.find(({ entry }) => entry === id('spell:cure-wounds'))!;

    expect(shown('cure-wounds')).toEqual(['Cure Wounds: 22 healing']);
    expect(cure).toMatchObject({ dice: '1d1+21', modifier: 21 });
    expect(shown('regenerate')).toEqual(['Regenerate: 56 healing']);
    expect(shown('heal')).toEqual(['Heal: 78 healing']);
  });

  it('is not there before level 17', () => {
    expect(sheetOf([['cleric', 16]]).shown('cure-wounds')).toEqual(['Cure Wounds: 2d8+6 healing']);
  });

  it('counts for spells without a slot and leaves damage rolled', () => {
    const extra = [rules([{ kind: 'healing-maximum' }]), ...healingSpell('salve')];
    const { shown, rolls } = sheetOf([['cleric', 3]], { extra, subclass: false, given: spell('guiding-bolt') });

    expect(shown('demo:spell:salve')).toEqual(['Glass Salve: 4 healing']);
    expect(rolls.find(({ entry }) => entry === id('spell:guiding-bolt'))!.damage![0]!.text).toBe('4d6 radiant');
  });

  it('does not double the dice of healing with a critical hit', () => {
    const extra = [rules([{ kind: 'healing-maximum' }]), ...healingSpell('salve')];
    const host = testHost({ extra });
    const plain = leveled([['cleric', 3]]);
    const character = { ...plain, entries: [...plain.entries, ...equippedOf(extra)] };
    const rolls = describeRolls({ character, options: { critical: true } }, host);

    expect(rolls.find(({ entry }) => entry === 'demo:spell:salve')!.text).toBe('4 healing');
  });

  const sparks = (level: number, subclass = true) => {
    const { rolls, actions } = sheetOf([['cleric', level]], { subclass });
    const action = actions.find((found) => found.id === 'cleric-channel-divinity-divine-spark')!;
    const listed = action.rolls!.map((rollId) => rolls.find((roll) => roll.id === rollId)!);
    const save = listed.find((roll) => roll.type === 'save')!;
    const textsOf = (found: typeof listed) =>
      found.map(({ text, alternative }) => `${alternative ? 'or ' : ''}${text}`);
    return { listed: textsOf(listed.filter((roll) => roll.type === 'damage')), save: textsOf(save.damage ?? []) };
  };

  it('splits Divine Spark into the flat healing and the rolled damage', () => {
    expect(sparks(17)).toEqual({
      listed: ['3d8+3 necrotic or radiant', 'or 27 healing'],
      save: ['3d8+3 necrotic or radiant'],
    });
  });

  it('leaves Divine Spark as it is without the feature', () => {
    const whole = '3d8+3 healing, necrotic or radiant';

    expect(sparks(16)).toEqual({ listed: [whole], save: [whole] });
    expect(sparks(17, false)).toEqual({ listed: [whole], save: [whole] });
  });

  const wellspring = (resource: string): Entry => ({
    id: 'demo:magic-item:glass-wellspring',
    type: 'magic-item',
    name: { en: 'Glass Wellspring' },
    data: {
      actions: [
        {
          id: 'pour',
          label: { en: 'Pour' },
          text: { en: 'A creature regains Hit Points.' },
          resource,
          damage: { count: { kind: 'fixed', amount: 2 }, die: { kind: 'fixed', amount: 6 }, types: ['healing'] },
        },
      ],
      uses: [{ resource, max: { kind: 'fixed', amount: 1 }, recharge: 'long-rest' }],
    },
  });

  it.each([
    ['channelDivinity', '12 healing'],
    ['channelDivinity.paladin', '12 healing'],
    ['glassCharge', '2d6 healing'],
  ])('gives an action that spends %s %s', (resource, text) => {
    const extra = [rules([{ kind: 'healing-maximum', resources: ['channelDivinity'] }]), wellspring(resource)];
    const { rolls } = sheetOf([['cleric', 3]], { extra, subclass: false });

    expect(rolls.find(({ entry }) => entry === 'demo:magic-item:glass-wellspring')!.text).toBe(text);
  });

  it('ignores a rule that it cannot read', () => {
    const extra = [rules([{ kind: 'healing-maximum', resources: 'channelDivinity' }])];

    expect(sheetOf([['cleric', 3]], { extra, subclass: false, given: spell('cure-wounds') }).shown('cure-wounds')).toEqual([
      'Cure Wounds: 2d8+3 healing',
    ]);
  });

  it('cannot change a single roll, which does not name its spell', () => {
    const roll = { id: 'healing', type: 'damage', dice: '2d8', damageType: 'healing' } as Roll;
    const result = resolveRoll({ roll, character: leveled([['cleric', 17]], { choices: lifeDomain }) }, testHost());

    expect(result.dice).toHaveLength(2);
  });
});
