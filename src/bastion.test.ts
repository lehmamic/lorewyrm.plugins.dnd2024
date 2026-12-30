import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type ContentPack, type Entry, holdingAnswerErrors } from '@lorewyrm/plugin-api';
import apiSchema from '@lorewyrm/plugin-api/schema/v1.json' with { type: 'json' };

import plugin from './system';
import { fighter, testHost } from './test/characters';
import { pack } from './test/pack';

const { entries } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-bastions/pack.json'), 'utf8'),
) as ContentPack;

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(apiSchema, 'api');
const isAnswer = ajv.getSchema('api#/$defs/HoldingAnswer')!;

const rulesId = 'dnd-2024:bastion-rules:tide-bastion';
const idsOfType = (type: string) => entries.filter((entry) => entry.type === type).map(({ id }) => id);
const facilities = idsOfType('bastion-facility');
const facility = (slug: string) => `dnd-2024:bastion-facility:${slug}`;

type Request = { character?: CharacterDraft; extra?: Entry[]; rules?: string[]; locale?: string; ids?: string[] };

function answer({ character = fighter({ level: 3 }), extra = [], rules = [rulesId], locale, ids }: Request = {}) {
  const host = testHost({ extra: [...extra, ...entries.filter((entry) => !extra.some(({ id }) => id === entry.id))], locale });
  const found = plugin.holding!({ character, facilities: ids ?? [...facilities, ...extra.map(({ id }) => id)], rules }, host);
  expect(holdingAnswerErrors(pack.holding, found)).toEqual([]);
  isAnswer(found);
  expect(isAnswer.errors ?? []).toEqual([]);
  return found;
}

const terms = (request?: Request) => answer(request).holding!;
const termsOf = (slug: string, request?: Request) => terms(request).facilities[facility(slug)]!;
const atLevel = (level: number) => fighter({ level });

function changed(id: string, data: object): Entry {
  const found = entries.find((entry) => entry.id === id)!;
  return { ...found, data: { ...found.data, ...data } };
}

const gp = (amount: number) => ({ amount, currency: 'gold' });
const sp = (amount: number) => ({ amount, currency: 'silver' });
const nook = { id: 'nook', name: { en: 'Nook', de: 'Nische' } };
const hall = { id: 'hall', name: { en: 'Hall', de: 'Halle' } };
const deck = { id: 'deck', name: { en: 'Deck', de: 'Deck' } };

describe('the bastion', () => {
  it('is not there without rules', () => {
    expect(answer({ rules: [] })).toEqual({});
  });

  it('is not there below the level of the rules', () => {
    expect(answer({ character: atLevel(2) })).toEqual({});
  });

  it('has the turns, events, and note of the rules', () => {
    const { turnDays, events, note } = terms();

    expect([turnDays, events, note]).toEqual([
      10,
      ['dnd-2024:table:tide-omens'],
      'A bastion of tide and lanterns, invented for tests.',
    ]);
  });

  it('follows the first of several rules entries', () => {
    const other = { ...changed(rulesId, { turnDays: 99 }), id: 'dnd-2024:bastion-rules:other' };

    expect(answer({ extra: [other], rules: [other.id, rulesId], ids: [] }).holding!.turnDays).toBe(99);
    expect(answer({ extra: [other], rules: [rulesId, other.id], ids: [] }).holding!.turnDays).toBe(10);
  });

  it.each([
    [3, 1],
    [7, 1],
    [8, 3],
    [12, 7],
    [20, 7],
  ])('allows at level %i as many beacon rooms as the highest reached count: %i', (level, max) => {
    expect(terms({ character: atLevel(level) }).limits).toEqual([{ id: 'beacon', label: 'Beacon rooms', max }]);
  });

  it('allows none below the first count', () => {
    const { kinds } = entries.find(({ id }) => id === rulesId)!.data as { kinds: object[] };
    const later = changed(rulesId, { kinds: [{ ...kinds[0], counts: [{ level: 8, max: 4 }] }] });

    expect(terms({ extra: [later], ids: [] }).limits).toEqual([{ id: 'beacon', label: 'Beacon rooms', max: 0 }]);
  });

  it('counts a facility for the limit of its kind only if the kind has counts', () => {
    expect(termsOf('lantern-gallery').limit).toBe('beacon');
    expect(termsOf('tide-berth')).not.toHaveProperty('limit');
  });

  it('takes the copies of the facility before those of its kind', () => {
    expect(termsOf('tide-berth').copies).toBe(4);
    expect(termsOf('drift-store').copies).toBe(3);
    expect(termsOf('lantern-gallery')).not.toHaveProperty('copies');
  });

  it('leaves out a facility of a kind that the rules do not have, and one that is not there', () => {
    const { facilities: offered } = terms({ ids: [...facilities, facility('nowhere')] });

    expect(Object.keys(offered)).toEqual(facilities.filter((id) => id !== facility('sunken-vault')));
  });
});

describe('the sizes of a facility', () => {
  it('are those that fit into its squares, with the prices of the rules', () => {
    expect(termsOf('lantern-gallery').sizes).toEqual([
      { ...nook, cost: gp(30), days: 8 },
      { ...hall, cost: gp(110), days: 25, enlarge: { cost: gp(90), days: 15 } },
    ]);
  });

  it('are all of the kind without squares, and the smallest has the price of the facility', () => {
    expect(termsOf('glass-kiln').sizes).toEqual([
      { ...nook, cost: gp(55), days: 12 },
      { ...hall, cost: gp(110), days: 25, enlarge: { cost: gp(90), days: 15 } },
      { ...deck, cost: gp(320), days: 60, enlarge: { cost: gp(240), days: 35 } },
    ]);
  });

  it('are those that the facility names, in the order of the rules, with its own prices', () => {
    expect(termsOf('signal-loft').sizes).toEqual([
      { ...nook, cost: gp(45), days: 8 },
      { ...deck, cost: gp(300), days: 40, enlarge: { cost: gp(100), days: 9 } },
    ]);
  });

  it('cannot be enlarged by the price of the rules when a size is skipped', () => {
    expect(termsOf('drift-store').sizes).toEqual([
      { ...nook, cost: gp(0), days: 0 },
      { ...deck, cost: gp(14), days: 12 },
    ]);
  });

  it('take nothing for what a price or an enlargement leaves out', () => {
    expect(termsOf('tide-berth').sizes).toEqual([
      { ...nook, cost: gp(0), days: 0 },
      { ...hall, cost: sp(6), days: 4, enlarge: { cost: sp(5), days: 0 } },
    ]);
    expect(termsOf('chart-nook').sizes[2]!.enlarge).toEqual({ cost: gp(0), days: 6 });
  });

  it('leave the facility out when none is left', () => {
    const small = changed(facility('lantern-gallery'), { squares: 2 });
    const unknown = changed(facility('signal-loft'), { sizes: [{ id: 'spire' }] });

    expect(Object.keys(terms({ extra: [small, unknown], ids: [small.id, unknown.id] }).facilities)).toEqual([]);
  });
});

describe('the orders of a facility', () => {
  const polish = {
    id: 'polish-glass',
    name: { en: 'Polish Glass', de: 'Glas polieren' },
    days: 10,
    yields: [{ money: '3d4', times: 3, currency: 'gold' }],
  };

  it('are those of the rules for its activities, in their order, a turn long without days', () => {
    expect(termsOf('lantern-gallery', { character: atLevel(8) }).orders).toEqual([
      {
        id: 'light-lanterns',
        name: { en: 'Light Lanterns', de: 'Laternen entzünden' },
        days: 30,
        cost: gp(4),
        yields: [{ entry: 'dnd-2024:item:glass-lamp', count: '1d4' }],
        requirements: [{ text: 'From level 8.', met: true }],
      },
      polish,
    ]);
    expect(termsOf('glass-kiln').orders).toEqual([polish]);
  });

  it('ask for the level of the order', () => {
    expect(termsOf('lantern-gallery').orders![0]!.requirements).toEqual([{ text: 'From level 8.', met: false }]);
  });

  it('are the own ones of an activity, completed by the order of the rules', () => {
    expect(termsOf('chart-nook').orders).toEqual([
      {
        id: 'chart-tides',
        name: { en: 'Chart the Narrows', de: 'Die Engen vermessen' },
        description: 'Note down when the water rises.',
        days: 5,
        cost: sp(7),
        yields: [{ text: { en: 'A new tide chart.', de: 'Eine neue Gezeitenkarte.' } }],
      },
      {
        ...polish,
        id: 'polish-lens',
        name: { en: 'Polish a Lens', de: 'Eine Linse polieren' },
        cost: { amount: 9, currency: 'copper' },
        sizes: ['hall', 'deck'],
      },
      {
        id: 'ring-bell',
        name: { en: 'Ring the Bell', de: 'Die Glocke läuten' },
        description: 'The fishers come home.',
        days: 10,
        yields: [{ money: 2, currency: 'silver' }],
        requirements: [{ text: 'From level 12.', met: false }],
      },
    ]);
  });

  it('keep the first of an id', () => {
    const twice = changed(facility('tide-berth'), {
      orders: [
        { id: 'row', name: { en: 'Row out' }, days: 2 },
        { id: 'row', name: { en: 'Row back' }, days: 3 },
      ],
    });

    expect(termsOf('tide-berth', { extra: [twice], ids: [twice.id] }).orders).toEqual([
      { id: 'row', name: { en: 'Row out' }, days: 2 },
    ]);
  });
});

describe('the requirements of a facility', () => {
  it('ask for the level of the character', () => {
    expect(termsOf('glass-kiln').requirements).toEqual([{ text: 'From level 8.', met: false }]);
    expect(termsOf('glass-kiln', { character: atLevel(8) }).requirements).toEqual([
      { text: 'From level 8.', met: true },
    ]);
  });

  it('list every prerequisite on its own, and the note that the sheet cannot check', () => {
    expect(termsOf('warden-post').requirements).toEqual([
      { text: 'From level 3.', met: true },
      { text: 'Needs Wisdom 13 or higher.', met: false },
      { text: 'Needs Alert.', met: false },
      { text: 'Prerequisite: a lantern that was lit at sea. The sheet does not check it.', met: true },
    ]);
  });

  it('are met by the scores and entries of the character', () => {
    const character = fighter({
      level: 3,
      values: { str: 15, dex: 14, con: 13, int: 8, wis: 13, cha: 12 },
      entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:feat:alert' }],
    });

    expect(termsOf('warden-post', { character }).requirements!.map(({ met }) => met)).toEqual([true, true, true, true]);
  });

  it('are in the language of the reader', () => {
    const german = terms({ locale: 'de' });

    expect([german.note, german.limits![0]!.label]).toEqual([
      'Eine Bastion aus Gezeiten und Laternen, für Tests erfunden.',
      'Leuchträume',
    ]);
    expect(german.facilities[facility('warden-post')]!.requirements!.map(({ text }) => text)).toEqual([
      'Ab Stufe 3.',
      'Benötigt Weisheit 13 oder höher.',
      'Benötigt Wachsam.',
      'Voraussetzung: eine auf See entzündete Laterne. Der Bogen prüft sie nicht.',
    ]);
    expect(german.facilities[facility('chart-nook')]!.orders![0]!.description).toBe('Halte fest, wann das Wasser steigt.');
  });
});

it('charges only in currencies that are values of a character', () => {
  expect(pack.holding!.currencies.filter(({ key }) => !(key in pack.values!))).toEqual([]);
});
