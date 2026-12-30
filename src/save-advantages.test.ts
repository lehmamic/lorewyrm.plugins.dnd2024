import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;

function invented(local: string, on: unknown, rest: object = {}, more: Partial<Entry> = {}): Entry {
  return {
    id: id(local),
    type: local.split(':')[0]!,
    name: { en: `Glass ${local.split('-').at(-1)}` },
    data: { valueRules: [{ kind: 'save-advantage', on, ...rest }] },
    ...more,
  };
}

const textsOf = (character: Partial<Armored>, extra: Entry[] = []) =>
  sheetOf({ classId: 'fighter', ...character }, extra).texts.saveAdvantages;

describe('advantage on saving throws that no roll shows', () => {
  const several = [
    invented('feature:glass-shield', ['death', 'poisoned', 'spells']),
    invented('feature:glass-ward', ['concentration', 'charmed', 'poisoned']),
  ];
  const owned = ['feature:glass-shield', 'feature:glass-ward'];

  it.each([owned, [...owned].reverse()])('is named once each, in a fixed order, for %s and %s', (...entries) => {
    expect(textsOf({ owned: entries }, several)).toEqual({
      en: 'against Charmed, Poisoned, spells; for Concentration; Death Saving Throws',
      de: 'gegen Bezaubert, Vergiftet, Zauber; für Konzentration; Todesrettungswürfe',
    });
  });

  it('names spells only once when it covers all magical effects', () => {
    const extra = [invented('feature:glass-ward', ['spells', 'magic'])];

    expect(textsOf({ owned: ['feature:glass-ward'] }, extra)).toEqual({
      en: 'against spells and other magical effects',
      de: 'gegen Zauber und andere magische Effekte',
    });
  });

  it('changes no roll', () => {
    const extra = [invented('feature:glass-ward', ['spells', 'death', 'concentration'])];

    expect(sheetOf({ classId: 'fighter', owned: ['feature:glass-ward'] }, extra).rolls).toEqual(
      sheetOf({ classId: 'fighter' }).rolls,
    );
  });

  it('holds from its level on and only with its option', () => {
    const choices = [{ id: 'gift', type: 'pick' as const, count: 1, options: [{ id: 'glass' }, { id: 'sand' }] }];
    const rule = { from: 5, option: { choice: 'gift', option: 'glass' } };
    const extra = [invented('feature:glass-ward', ['death'], rule, { choices })];
    const picked = (option: string) => ({ [id('feature:glass-ward#gift')]: { options: [option] } });
    const owned = ['feature:glass-ward'];

    expect(textsOf({ owned, level: 5, choices: picked('glass') }, extra)?.en).toBe('Death Saving Throws');
    expect(textsOf({ owned, level: 4, choices: picked('glass') }, extra)).toBeUndefined();
    expect(textsOf({ owned, level: 5, choices: picked('sand') }, extra)).toBeUndefined();
  });

  it.each([['glass'], [[]], [['poisoned', 'sleepy']]])('is not read with %j', (on) => {
    const extra = [invented('feature:glass-ward', on)];

    expect(textsOf({ owned: ['feature:glass-ward'] }, extra)).toBeUndefined();
  });

  it('of an item counts while it is equipped and is named with the item', () => {
    const cloak = invented('magic-item:glass-cloak', ['spells']);
    const worn = sheetOf({ classId: 'fighter', equipped: ['magic-item:glass-cloak'] }, [cloak]).texts;
    const carried = sheetOf({ classId: 'fighter', owned: ['magic-item:glass-cloak'] }, [cloak]).texts;

    expect(worn.saveAdvantages?.en).toBe('against spells');
    expect(worn.itemEffects).toEqual({
      en: 'Advantage on Saving Throws: against spells (Glass cloak)',
      de: 'Vorteil auf Rettungswürfe: gegen Zauber (Glass cloak)',
    });
    expect([carried.saveAdvantages, carried.itemEffects]).toEqual([undefined, undefined]);
  });

  it.each<[string, Partial<Armored>, string]>([
    ['Dwarf', { owned: ['feature:dwarf-dwarven-resilience'] }, 'against Poisoned'],
    ['Elf', { owned: ['feature:elf-fey-ancestry'] }, 'against Charmed'],
    ['Halfling', { owned: ['feature:halfling-brave'] }, 'against Frightened'],
    ['Warlock invocation', { owned: ['feature:warlock-eldritch-mind'] }, 'for Concentration'],
    ['Champion of level 18', { level: 18, owned: ['subclass:champion'] }, 'Death Saving Throws'],
  ])('is given by the %s', (_, character, text) => {
    expect(textsOf(character)?.en).toBe(text);
  });

  it.each([
    ['belt-of-dwarvenkind', 'fighter', 'against Poisoned'],
    ['mantle-of-spell-resistance', 'fighter', 'against spells'],
    ['necklace-of-adaptation', 'fighter', 'against Poisoned'],
    ['periapt-of-health', 'fighter', 'against Poisoned'],
    ['ring-of-spell-turning', 'fighter', 'against spells'],
    ['robe-of-the-archmagi', 'wizard', 'against spells and other magical effects'],
    ['scarab-of-protection', 'fighter', 'against spells'],
    ['spellguard-shield', 'fighter', 'against spells and other magical effects'],
    ['staff-of-the-magi', 'wizard', 'against spells'],
    ['holy-avenger-longsword', 'paladin', 'against spells and other magical effects'],
  ])('is given by the %s that a %s attuned', (slug, classId, text) => {
    const character = armored({ classId });
    const item = { entry: id(`magic-item:${slug}`), quantity: 1, equipped: true, states: { attuned: true } };
    const draft = { ...character, play: { inventory: { item } } };

    expect(deriveStats(draft, testHost()).texts!.saveAdvantages?.en).toBe(text);
  });
});
