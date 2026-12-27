import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Inventory, InventoryItem } from '@lorewyrm/plugin-api';

import { requirementOf } from './attunement';
import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { compendium } from './test/compendium';

const id = (local: string) => `dnd-2024:${local}`;

function entry(local: string, rest: Partial<Entry> = {}): Entry {
  return { id: id(local), type: local.split(':')[0]!, name: { en: local }, ...rest };
}

const grant = (local: string, as?: string) => ({ type: 'entry' as const, entry: id(local), ...(as ? { as } : {}) });

const attunable = (local: string, attunementBy?: unknown, rest: Partial<Entry> = {}) =>
  entry(local, { ...rest, data: { attunement: true, ...(attunementBy === undefined ? {} : { attunementBy }) } });

const keys = (...locals: string[]) => Object.fromEntries(locals.map((local) => [local, true]));

const forAnyone = attunable('magic-item:test-charm');
const forMages = attunable('magic-item:test-orb', keys(id('class:scribe-mage'), id('class:test-squire')));
const forCasters = attunable('magic-item:test-wand', keys('spellcaster'));
const forStoutOrBelted = attunable(
  'magic-item:test-hammer',
  keys(id('species:test-stout'), id('magic-item:test-belt')),
);
const belt = attunable('magic-item:test-belt', undefined, { name: { en: 'Test Belt', de: 'Probegürtel' } });
const casterStaff = attunable('magic-item:test-staff', keys('spellcaster'), {
  grants: [grant('spell:test-spark', 'always-prepared')],
});
const bookOfTraining = entry('magic-item:test-tome', { grants: [grant('feat:test-initiate')] });
const byText = attunable('magic-item:test-idol', 'a creature the game master chooses');
const byEmptyObject = attunable('magic-item:test-mask', {});
const byStranger = attunable('magic-item:test-coin', keys('dnd-2024:alignment:quiet-wanderer'));
const stale = entry('magic-item:test-bauble', { data: {} });

const extra: Entry[] = [
  forAnyone,
  forMages,
  forCasters,
  forStoutOrBelted,
  belt,
  casterStaff,
  bookOfTraining,
  byText,
  byEmptyObject,
  byStranger,
  stale,
  entry('spell:test-spark'),
  entry('species:test-stout', { name: { en: 'Stout', de: 'Stämmig' } }),
  entry('feat:test-initiate', { grants: [grant('spell:test-spark', 'cantrip')] }),
  entry('feature:test-gift', { grants: [grant('spell:test-spark', 'at-will')] }),
  entry('subclass:test-weaver', { data: { spellcastingAbility: 'int' } }),
  entry('class:test-squire', {
    data: { hitDie: 10, savingThrows: ['str', 'con'] },
    progression: { track: 'level', steps: [{ at: 3, grants: [grant('subclass:test-weaver')] }] },
  }),
  entry('class:test-collector', {
    data: { hitDie: 6, savingThrows: ['int', 'wis'] },
    grants: [grant('spell:test-spark', 'spellbook')],
  }),
];
const host = testHost({ extra: [...compendium, ...extra] });

const row = (of: Entry, rest: Partial<Extract<InventoryItem, { entry: string }>> = {}) => ({
  entry: of.id,
  quantity: 1,
  ...rest,
});

const attuned = { states: { attuned: true } };

type Character = { classId?: string; level?: number; with?: Entry[] };

function character(inventory: Inventory, { classId = 'guard', level = 1, with: owned = [] }: Character = {}) {
  return fighter({
    level,
    entries: [{ id: id(`class:${classId}`) }, ...owned.map((found) => ({ id: found.id }))],
    play: { inventory },
  });
}

const derive = (draft: CharacterDraft) => deriveStats(draft, host);

function lockOf(of: Entry, who: Character = {}, others: Inventory = {}) {
  const found = derive(character({ ...others, held: row(of) }, who)).inventory!.held!;
  return 'entry' in found ? found.stateLocks?.attuned : undefined;
}

describe('the requirement of an entry', () => {
  it('is none without attunement, anyone without keys, and otherwise the keys', () => {
    expect(requirementOf(stale)).toEqual({ kind: 'none' });
    expect(requirementOf(null)).toEqual({ kind: 'none' });
    expect(requirementOf(entry('item:plain'))).toEqual({ kind: 'none' });
    expect(requirementOf(forAnyone)).toEqual({ kind: 'anyone' });
    expect(requirementOf(byText)).toEqual({ kind: 'anyone' });
    expect(requirementOf(byEmptyObject)).toEqual({ kind: 'anyone' });
    expect(requirementOf(forCasters)).toEqual({ kind: 'some', keys: ['spellcaster'] });
  });
});

describe('the attuned state', () => {
  it('is offered for exactly the items whose entry requires attunement', () => {
    const inventory: Inventory = {
      charm: row(forAnyone, { quantity: 3 }),
      worn: row(forAnyone, attuned),
      idol: row(byText),
      bauble: row(stale, { states: { attuned: true }, stateLocks: { attuned: { en: 'old' } } }),
      gone: { entry: id('magic-item:not-in-this-book'), quantity: 1, ...attuned },
      map: { name: 'Old map', quantity: 1 },
    };

    expect(derive(character(inventory)).inventory).toEqual({
      charm: { ...row(forAnyone, { quantity: 3 }), equipped: false, states: { attuned: false } },
      worn: { ...row(forAnyone), equipped: false, states: { attuned: true } },
      idol: { ...row(byText), equipped: false, states: { attuned: false } },
      bauble: { ...row(stale), equipped: false },
      gone: { entry: id('magic-item:not-in-this-book'), quantity: 1 },
      map: { name: 'Old map', quantity: 1 },
    });
  });

  it('drops a stored lock of a character that qualifies now', () => {
    const inventory = { orb: row(forMages, { stateLocks: { attuned: { en: 'old' } } }) };

    expect(derive(character(inventory, { classId: 'scribe-mage' })).inventory!.orb).not.toHaveProperty('stateLocks');
  });

  it('changes no other stats', () => {
    const stats = (states: boolean) =>
      derive(
        character({ ring: row(forAnyone, { equipped: true, states: { attuned: states } }) }, { classId: 'scribe-mage' }),
      );
    const { inventory: _on, ...on } = stats(true);
    const { inventory: _off, ...off } = stats(false);

    expect(on).toEqual(off);
  });

  it('gives three places to every character', () => {
    for (const level of [1, 20]) {
      expect(derive(character({}, { level })).resources!.attunement).toEqual({ max: 3 });
    }
  });
});

describe('the lock of a prerequisite', () => {
  it('asks for one of the classes', () => {
    expect(lockOf(forMages, { classId: 'scribe-mage' })).toBeUndefined();
    expect(lockOf(forMages)).toEqual({
      en: 'Attunement only by: class:scribe-mage or class:test-squire.',
      de: 'Einstimmung nur durch: class:scribe-mage oder class:test-squire.',
    });
  });

  it('stays on an item that is attuned', () => {
    const { inventory } = derive(character({ orb: row(forMages, attuned) }));

    expect(inventory!.orb).toMatchObject({ states: { attuned: true }, stateLocks: { attuned: expect.anything() } });
  });

  it.each([
    ['a class that casts', { classId: 'scribe-mage' }],
    ['a feat with a cantrip', { with: [entry('feat:test-initiate')] }],
    ['a trait with a spell', { with: [entry('feature:test-gift')] }],
    ['a subclass that casts', { classId: 'test-squire', level: 3 }],
  ])('counts %s as a spellcaster', (_, who) => {
    expect(lockOf(forCasters, who)).toBeUndefined();
  });

  it.each([
    ['no spell at all', {}],
    ['a subclass that is still to come', { classId: 'test-squire', level: 2 }],
    ['a spell that is only in a spellbook', { classId: 'test-collector' }],
    ['a feat that only an item gives', { with: [bookOfTraining] }],
  ])('does not count %s', (_, who) => {
    expect(lockOf(forCasters, who)).toEqual({
      en: 'Attunement only by: spellcaster.',
      de: 'Einstimmung nur durch: Zauberwirker.',
    });
  });

  it('does not count the spell of an item, also not of the attuned item itself', () => {
    const draft = fighter({
      entries: [{ id: id('class:guard') }, { id: casterStaff.id, as: 'equipped' }],
      play: { inventory: { staff: row(casterStaff, { equipped: true, ...attuned }) } },
    });
    const { entries, inventory } = derive(draft);

    expect(entries!.map((found) => found.id)).toContain(id('spell:test-spark'));
    expect(inventory!.staff).toHaveProperty(['stateLocks', 'attuned']);
  });

  it('counts a feat that an item and the character give', () => {
    const draft = fighter({
      entries: [{ id: id('class:guard') }, { id: bookOfTraining.id }, { id: id('feat:test-initiate') }],
      play: { inventory: { wand: row(forCasters), tome: row(bookOfTraining) } },
    });

    expect(derive(draft).inventory!.wand).not.toHaveProperty('stateLocks');
  });

  it('does not count the spell of an item that left the inventory', () => {
    const draft = fighter({
      entries: [{ id: id('class:guard') }, { id: bookOfTraining.id }],
      play: { inventory: { wand: row(forCasters) } },
    });

    expect(derive(draft).inventory!.wand).toHaveProperty(['stateLocks', 'attuned']);
  });

  it('asks for the species or another item that is attuned', () => {
    expect(lockOf(forStoutOrBelted, { with: [entry('species:test-stout')] })).toBeUndefined();
    expect(lockOf(forStoutOrBelted, {}, { belt: row(belt, attuned) })).toBeUndefined();
    expect(lockOf(forStoutOrBelted, {}, { belt: row(belt) })).toBeDefined();
    expect(lockOf(forStoutOrBelted)).toEqual({
      en: 'Attunement only by: Stout or a creature attuned to “Test Belt”.',
      de: 'Einstimmung nur durch: Stämmig oder ein Wesen, das auf „Probegürtel“ eingestimmt ist.',
    });
  });

  it('does not take an item as its own prerequisite', () => {
    const selfish = attunable('magic-item:test-belt', keys(id('magic-item:test-belt')));
    const own = testHost({ extra: [...compendium, selfish] });
    const inventory = { one: row(selfish, attuned), two: row(selfish, attuned) };

    expect(deriveStats(character(inventory), own).inventory!.one).toHaveProperty(['stateLocks', 'attuned']);
  });

  it('names a key without an entry by its last part', () => {
    expect(lockOf(byStranger)).toEqual({
      en: 'Attunement only by: Quiet Wanderer.',
      de: 'Einstimmung nur durch: Quiet Wanderer.',
    });
  });

  it('keeps the reason within the limit of an explanation', () => {
    const many = attunable('magic-item:test-list', keys(...Array.from({ length: 200 }, (_, n) => id(`class:n${n}`))));
    const own = testHost({ extra: [...compendium, many] });
    const found = deriveStats(character({ list: row(many) }), own).inventory!.list!;

    expect('entry' in found && found.stateLocks!.attuned!.en).toHaveLength(1000);
  });
});
