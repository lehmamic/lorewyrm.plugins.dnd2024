import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;
const text = (en: string) => ({ en, de: `${en} (de)` });

function actionsOf(draft: CharacterDraft, extra: Entry[] = []) {
  return deriveStats(draft, testHost({ extra })).actions!;
}

function character(
  classId: string,
  owned: string[],
  { level = 1, choices = {} }: { level?: number; choices?: CharacterDraft['choices'] } = {},
): CharacterDraft {
  return fighter({ level, choices, entries: [{ id: id(`class:${classId}`) }, ...owned.map((local) => ({ id: id(local) }))] });
}

function rangesOf(draft: CharacterDraft, extra: Entry[] = []) {
  return Object.fromEntries(actionsOf(draft, extra).map((action) => [action.id, action.range?.en]));
}

const armedWith = (weapons: string[], extra: Entry[] = []) =>
  fighter({
    entries: [
      { id: id('class:fighter') },
      ...weapons.map((slug) => ({ id: id(`weapon:${slug}`), as: 'equipped' })),
      ...extra.map((entry) => ({ id: entry.id })),
    ],
  });

const casterWith = (spells: string[], extra: Entry[] = []) =>
  character('wizard', [...spells.map((slug) => `spell:${slug}`), ...extra.map((entry) => entry.id.slice(9))]);

function ruled(slug: string, ...valueRules: object[]): Entry {
  return { id: id(`feature:${slug}`), type: 'feature', name: text(slug), data: { valueRules } };
}

const fixed = (amount: number) => ({ kind: 'fixed', amount });

describe('the range of a weapon', () => {
  it.each([
    { weapon: 'mace', en: '5 ft.', de: '5 Fuß' },
    { weapon: 'glaive', en: '10 ft.', de: '10 Fuß' },
    { weapon: 'dagger', en: '5 ft. or 20/60 ft.', de: '5 Fuß oder 20/60 Fuß' },
    { weapon: 'dart', en: '20/60 ft.', de: '20/60 Fuß' },
    { weapon: 'longbow', en: '150/600 ft.', de: '150/600 Fuß' },
  ])('of a $weapon is $en', ({ weapon, en, de }) => {
    const [action] = actionsOf(armedWith([weapon]));

    expect(action!.range).toEqual({ en, de });
  });
});

describe('the range of a spell', () => {
  it.each([
    { spell: 'fire-bolt', en: '120 ft.', de: '120 Fuß' },
    { spell: 'shocking-grasp', en: 'Touch', de: 'Berührung' },
    { spell: 'produce-flame', en: 'Self', de: 'Selbst' },
    { spell: 'meteor-swarm', en: '1 mi.', de: '1 Meile' },
    { spell: 'dream', en: 'Special', de: 'Besonders' },
  ])('of $spell is $en', ({ spell, en, de }) => {
    const action = actionsOf(casterWith([spell])).find((found) => found.id === spell);

    expect(action!.range).toEqual({ en, de });
  });

  const spear = id('feature:warlock-eldritch-spear');

  it('is longer by 30 feet per Warlock level for the cantrip of Eldritch Spear only', () => {
    const draft = character('warlock', ['feature:warlock-eldritch-spear', 'spell:eldritch-blast', 'spell:poison-spray'], {
      level: 5,
      choices: { [`${spear}#cantrip`]: { entries: [id('spell:eldritch-blast')] } },
    });

    expect(rangesOf(draft)).toMatchObject({ 'eldritch-blast': '270 ft.', 'poison-spray': '30 ft.' });
  });

  it('gets the bonus of Eldritch Spear once per cantrip when it is picked twice', () => {
    const draft = character(
      'warlock',
      [
        'feature:warlock-eldritch-spear',
        'feature:warlock-eldritch-spear',
        'spell:eldritch-blast',
        'spell:poison-spray',
      ],
      {
        level: 5,
        choices: { [`${spear}#cantrip`]: { entries: [id('spell:eldritch-blast'), id('spell:poison-spray')] } },
      },
    );

    expect(rangesOf(draft)).toMatchObject({ 'eldritch-blast': '270 ft.', 'poison-spray': '180 ft.' });
  });

  it.each([
    { level: 15, fury: 'potent-spellcasting', wisp: '360 ft.' },
    { level: 14, fury: 'potent-spellcasting', wisp: '60 ft.' },
    { level: 15, fury: 'primal-strike', wisp: '60 ft.' },
  ])('of a Druid cantrip is $wisp at level $level with $fury', ({ level, fury, wisp }) => {
    const draft = character('druid', [], {
      level,
      choices: {
        [`${id('feature:druid-elemental-fury')}#elemental-fury`]: { options: [fury] },
        [`${id('class:druid')}#cantrips-1`]: { entries: [id('spell:starry-wisp'), id('spell:produce-flame')] },
      },
    });

    expect(rangesOf(draft)).toMatchObject({ 'starry-wisp': wisp, 'produce-flame': 'Self' });
  });

  const evoker = ruled('glass-lens', {
    kind: 'spell-range',
    spells: { by: 'tags', tags: ['evocation'] },
    feet: fixed(20),
    minRangeFeet: 10,
  });
  const marksman = ruled('glass-eye', {
    kind: 'spell-range',
    spells: { by: 'roll', roll: 'attack' },
    feet: fixed(100),
  });

  it.each([
    { name: 'a school', extra: [evoker], wisp: '80 ft.', ray: '30 ft.', spark: '35 ft.' },
    { name: 'an attack roll', extra: [marksman], wisp: '160 ft.', ray: '130 ft.', spark: '15 ft.' },
    { name: 'both, added up', extra: [evoker, marksman], wisp: '180 ft.', ray: '130 ft.', spark: '35 ft.' },
  ])('is longer for a rule of a content pack about $name', ({ extra, wisp, ray, spark }) => {
    const sparkSpell: Entry = {
      id: id('spell:glass-spark'),
      type: 'spell',
      name: text('Glass Spark'),
      tags: ['evocation'],
      data: { level: 0, range: '15 feet', rangeFeet: 15 },
      rolls: [
        { id: 'save', type: 'save', stat: 'dex' },
        { id: 'damage', type: 'damage', dice: '1d6' },
      ],
    };
    const draft = casterWith(['starry-wisp', 'poison-spray', 'glass-spark'], extra);

    expect(rangesOf(draft, [...extra, sparkSpell])).toMatchObject({
      'starry-wisp': wisp,
      'poison-spray': ray,
      'glass-spark': spark,
    });
  });

  it.each([
    { minRangeFeet: 30, expected: '40 ft.' },
    { minRangeFeet: 31, expected: '30 ft.' },
  ])('compares the minimum of $minRangeFeet feet with the range of the spell', ({ minRangeFeet, expected }) => {
    const rule = ruled('glass-step', {
      kind: 'spell-range',
      spells: { by: 'tags', tags: ['cantrip'] },
      feet: fixed(10),
      minRangeFeet,
    });

    expect(rangesOf(casterWith(['poison-spray'], [rule]), [rule])['poison-spray']).toBe(expected);
  });

  it('never changes without a range in feet', () => {
    const rule = ruled('glass-arm', { kind: 'spell-range', spells: { by: 'roll', roll: 'attack' }, feet: fixed(100) });

    expect(rangesOf(casterWith(['shocking-grasp'], [rule]), [rule])['shocking-grasp']).toBe('Touch');
  });

  it.each([
    { name: 'a number', range: 60, expected: '60' },
    { name: 'longer than the sheet allows', range: 'x'.repeat(301), expected: `${'x'.repeat(299)}…` },
  ])('is a text within the limit when a content pack gives $name', ({ range, expected }) => {
    const spark: Entry = {
      id: id('spell:glass-spark'),
      type: 'spell',
      name: text('Glass Spark'),
      data: { level: 0, range },
      rolls: [{ id: 'attack', type: 'attack', stat: 'spell' }],
    };
    const action = actionsOf(casterWith([], [spark]), [spark]).find((found) => found.id === 'glass-spark');

    expect(action!.range).toEqual({ en: expected, de: expected });
  });
});

describe('a longer reach', () => {
  const long = ruled('glass-limbs', {
    kind: 'reach',
    attacks: { by: 'weapons', properties: ['heavy', 'finesse'] },
    feet: fixed(5),
  });
  const onTurn = ruled('glass-lunge', {
    kind: 'reach',
    attacks: { by: 'weapons', properties: ['heavy', 'finesse'] },
    feet: fixed(10),
    during: 'own-turn',
  });
  const every = ruled('glass-stretch', { kind: 'reach', attacks: { by: 'weapons' }, feet: fixed(5) });
  const unarmed = ruled('glass-fists', { kind: 'reach', attacks: { by: 'unarmed' }, feet: fixed(5) });
  const weapons = ['mace', 'greatsword', 'dagger', 'dart'];

  it.each([
    { name: 'weapons with one of the properties', extra: [long], ranges: ['5 ft.', '10 ft.', '10 ft. or 20/60 ft.'] },
    {
      name: 'the same on your own turn',
      extra: [onTurn],
      ranges: ['5 ft.', '5 ft., 15 ft. on your turn', '5 ft., 15 ft. on your turn or 20/60 ft.'],
    },
    { name: 'every melee weapon', extra: [every], ranges: ['10 ft.', '10 ft.', '10 ft. or 20/60 ft.'] },
  ])('counts for $name', ({ extra, ranges }) => {
    expect(rangesOf(armedWith(weapons, extra), extra)).toMatchObject({
      mace: ranges[0],
      greatsword: ranges[1],
      dagger: ranges[2],
      dart: '20/60 ft.',
      'unarmed-strike-strike': '5 ft.',
    });
  });

  it('counts for the Unarmed Strike and no weapon', () => {
    expect(rangesOf(armedWith(['mace'], [unarmed]), [unarmed])).toMatchObject({
      mace: '5 ft.',
      'unarmed-strike-strike': '10 ft.',
    });
  });

  it('is written in German for your own turn', () => {
    const [greatsword] = actionsOf(armedWith(['greatsword'], [onTurn]), [onTurn]);

    expect(greatsword!.range!.de).toBe('5 Fuß, 15 Fuß in deinem Zug');
  });

  it.each([
    { level: 2, range: '5 ft.' },
    { level: 3, range: '10 ft.' },
  ])('is $range at level $level with a rule from level 3', ({ level, range }) => {
    const later = ruled('glass-growth', { kind: 'reach', attacks: { by: 'weapons' }, feet: fixed(5), from: 3 });
    const draft = { ...armedWith(['mace'], [later]), level };

    expect(rangesOf(draft, [later]).mace).toBe(range);
  });

  it.each([
    { wrong: 'attacks', rule: { kind: 'reach', attacks: { by: 'spells' }, feet: fixed(5) } },
    { wrong: 'properties', rule: { kind: 'reach', attacks: { by: 'weapons', properties: 'heavy' }, feet: fixed(5) } },
    { wrong: 'feet', rule: { kind: 'reach', attacks: { by: 'weapons' }, feet: 5 } },
    { wrong: 'moment', rule: { kind: 'reach', attacks: { by: 'weapons' }, feet: fixed(5), during: 'other-turn' } },
    { wrong: 'level', rule: { kind: 'reach', attacks: { by: 'weapons' }, feet: fixed(5), from: 'x' } },
  ])('is ignored when a rule has unreadable $wrong', ({ rule }) => {
    const broken = ruled('glass-broken', rule);

    expect(rangesOf(armedWith(['mace'], [broken]), [broken]).mace).toBe('5 ft.');
  });
});
