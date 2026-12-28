import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, Prerequisite } from '@lorewyrm/plugin-api';

import { describeOptions } from './describe-options';
import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const invocations = id('class:warlock#eldritch-invocations-1');

const warlock = (level: number, picked: string[] = []) =>
  fighter({
    level,
    entries: [{ id: id('class:warlock') }],
    choices: picked.length > 0 ? { [invocations]: { entries: picked.map((slug) => id(`feature:${slug}`)) } } : {},
  });

function reasonAgainst(slug: string, level: number, locale = 'en', picked: string[] = []): string | undefined {
  const request = { workflow: 'create', step: 'class', character: warlock(level, picked) };
  const limits = options(request, testHost({ locale })).states?.[invocations]?.limits ?? [];
  return limits.find(({ options: locked }) => locked.includes(id(`feature:${slug}`)))?.reason;
}

const missing = { has: id('feature:gone-thing') };
const tome = { has: id('feature:warlock-pact-of-the-tome') };
const blade = { has: id('feature:warlock-pact-of-the-blade') };
const atLevel = (min: number) => ({ value: 'level', min });
const score = (value: string, min = 13) => ({ value, min });

describe('the text of prerequisites', () => {
  it.each<[string, Prerequisite, string, string]>([
    ['not', { not: tome }, 'Not with Pact of the Tome.', 'Nicht mit Pakt des Buches.'],
    [
      'not beside a level and a need',
      { all: [{ not: tome }, blade, atLevel(5)] },
      'From level 5, needs Pact of the Blade, not with Pact of the Tome.',
      'Ab Stufe 5, benötigt Pakt der Klinge, nicht mit Pakt des Buches.',
    ],
    ['not of a level', { not: atLevel(5) }, 'Below level 5.', 'Unter Stufe 5.'],
    [
      'not of a need with a level',
      { not: { any: [atLevel(5), tome] } },
      'Below level 5, not with Pact of the Tome.',
      'Unter Stufe 5, nicht mit Pakt des Buches.',
    ],
    [
      'a level or a need',
      { any: [atLevel(5), tome] },
      'From level 5 or needs Pact of the Tome.',
      'Ab Stufe 5 oder benötigt Pakt des Buches.',
    ],
    ['any with only a level', { any: [atLevel(5)] }, 'From level 5.', 'Ab Stufe 5.'],
    [
      'all inside any',
      { any: [{ all: [tome, score('wis')] }, blade] },
      'Needs Pact of the Tome and Wisdom 13 or higher or Pact of the Blade.',
      'Benötigt Pakt des Buches und Weisheit 13 oder höher oder Pakt der Klinge.',
    ],
    [
      'the proficiency bonus',
      { value: 'proficiencyBonus', min: 3 },
      'Needs Proficiency Bonus 3 or higher.',
      'Benötigt Übungsbonus 3 oder höher.',
    ],
    [
      'an entry or a value that nobody knows',
      { any: [missing, score('luck')] },
      'Needs something that is not available.',
      'Benötigt etwas, das nicht verfügbar ist.',
    ],
    [
      'two scores with the same minimum',
      { any: [score('str'), score('dex')] },
      'Needs Strength or Dexterity 13 or higher.',
      'Benötigt Stärke oder Geschicklichkeit 13 oder höher.',
    ],
    [
      'two scores that are both needed',
      { all: [score('str'), score('dex')] },
      'Needs Strength and Dexterity 13 or higher.',
      'Benötigt Stärke und Geschicklichkeit 13 oder höher.',
    ],
    [
      'two scores with a minimum of their own',
      { any: [score('str'), score('dex', 15)] },
      'Needs Strength 13 or higher or Dexterity 15 or higher.',
      'Benötigt Stärke 13 oder höher oder Geschicklichkeit 15 oder höher.',
    ],
  ])('reads well for %s', (_, prerequisites, en, de) => {
    const feat: Entry = { id: id('feat:glass-step'), type: 'feat', name: { en: 'Glass Step' }, prerequisites };
    const textIn = (locale: string) =>
      describeOptions({ entries: [feat.id] }, testHost({ extra: [feat], locale }))[feat.id]!.facts![0]!.text;

    expect([textIn('en'), textIn('de')]).toEqual([en, de]);
  });

  it('names what the entries of this character are called', () => {
    const renamed: Entry = { id: blade.has, type: 'feature', name: { en: 'Pact of Glass' } };
    const reasonIn = (extra: Entry[]) => {
      const host = testHost({ extra });
      const limits = options({ workflow: 'create', step: 'class', character: warlock(9) }, host).states![invocations]!;
      return limits.limits!.find(({ options: locked }) => locked.includes(id('feature:warlock-thirsting-blade')))!.reason;
    };

    expect(reasonIn([renamed])).toBe('From level 5, needs Pact of Glass.');
    expect(reasonIn([])).toBe('From level 5, needs Pact of the Blade.');
  });
});

describe('a feat that needs a score', () => {
  const grappler = id('feat:grappler');
  const feat = id('class:fighter#feat-4');
  const bonus = id('background:soldier#ability-scores');
  const array = (assign: Record<string, number>): CharacterDraft['choices'] => ({
    'create#ability-method': { options: ['standard-array'] },
    'create#standard-array': { assign },
  });
  const weak = array({ str: 12, dex: 10, con: 14, int: 15, wis: 13, cha: 8 });
  const strong = array({ str: 13, dex: 10, con: 14, int: 15, wis: 12, cha: 8 });
  const at = (level: number, choices: CharacterDraft['choices'] = {}) =>
    fighter({
      level,
      values: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
      entries: [{ id: id('class:fighter') }, { id: id('background:soldier') }],
      choices,
    });
  const lockOf = (character: CharacterDraft) =>
    (options({ workflow: 'create', step: 'class', character }, testHost()).states?.[feat]?.limits ?? []).find(
      ({ options: locked }) => locked.includes(grappler),
    )?.reason;
  const codesOf = (character: CharacterDraft) =>
    validateStep({ workflow: 'create', step: 'class', character }, testHost())
      .filter(({ choice }) => choice === feat)
      .map(({ code }) => code);

  it.each([
    ['without a method', {}],
    ['with a method and no scores', { 'create#ability-method': { options: ['standard-array'] } }],
    ['before the bonus of the background is assigned', weak],
  ])('is not locked %s', (_, choices) => {
    expect(lockOf(at(4, choices))).toBeUndefined();
  });

  it('still states what it needs', () => {
    expect(describeOptions({ entries: [grappler] }, testHost())[grappler]!.subtitle).toContain(
      'From level 4, needs Strength or Dexterity 13 or higher.',
    );
  });

  it('is locked and refused once the scores are too low', () => {
    const picked = { [feat]: { entries: [grappler] } };
    const low = { ...weak, [bonus]: { assign: { con: 2, dex: 1 } } };

    expect(lockOf(at(4, low))).toBe('From level 4, needs Strength or Dexterity 13 or higher.');
    expect(codesOf(at(4, { ...low, ...picked }))).toEqual(['prerequisite-unmet']);
    expect(lockOf(at(4, { ...weak, [bonus]: { assign: { str: 2, dex: 1 } } }))).toBeUndefined();
    expect(codesOf(at(4, { ...strong, [bonus]: { assign: { con: 2, dex: 1 } }, ...picked }))).toEqual([]);
  });

  it.each<[string, Prerequisite, boolean]>([
    ['a level that is not reached', { all: [atLevel(5), score('str')] }, true],
    ['a score that must be low', { not: score('str', 8) }, false],
    ['a level that is reached and must not be', { not: { any: [atLevel(1), score('str')] } }, true],
    ['a proficiency bonus that is reached', { value: 'proficiencyBonus', min: 2 }, false],
    ['a proficiency bonus that is not reached', { value: 'proficiencyBonus', min: 3 }, true],
  ])('is judged without scores by %s', (_, prerequisites, isLocked) => {
    const glass: Entry = {
      id: id('feat:glass-step'),
      type: 'feat',
      name: { en: 'Glass Step' },
      tags: ['general'],
      prerequisites,
    };
    const character = at(4, { [feat]: { entries: [glass.id] } });
    const { states } = options({ workflow: 'create', step: 'class', character }, testHost({ extra: [glass] }));
    const locked = states![feat]!.limits!.flatMap(({ options: ids }) => ids);

    expect(locked.includes(glass.id)).toBe(isLocked);
  });
});

describe('a pick with prerequisites', () => {
  it.each([
    ['en', 'From level 9, needs Pact of the Tome.'],
    ['de', 'Ab Stufe 9, benötigt Pakt des Buches.'],
  ])('is locked with a reason that names them in %s', (locale, reason) => {
    expect(reasonAgainst('warlock-gift-of-the-protectors', 1, locale)).toBe(reason);
  });

  it('is open once they are met', () => {
    expect(reasonAgainst('warlock-thirsting-blade', 5)).toBe('From level 5, needs Pact of the Blade.');
    expect(reasonAgainst('warlock-thirsting-blade', 5, 'en', ['warlock-pact-of-the-blade'])).toBeUndefined();
  });

  it('is still refused when it is stored', () => {
    const character = warlock(1, ['warlock-ascendant-step']);
    const issues = validateStep({ workflow: 'create', step: 'class', character }, testHost());

    expect(issues.filter(({ choice }) => choice === invocations).map(({ code }) => code)).toContain(
      'prerequisite-unmet',
    );
  });

  it('states them on an entry that only a content pack knows', () => {
    const feat: Entry = {
      id: id('feat:glass-step'),
      type: 'feat',
      name: { en: 'Glass Step' },
      prerequisites: { all: [{ value: 'level', min: 4 }, { any: [{ value: 'str', min: 13 }, { has: id('feature:fighting-style') }] }] },
    };
    const host = testHost({ extra: [feat] });

    expect(describeOptions({ entries: [feat.id] }, host)[feat.id]).toEqual({
      subtitle: 'From level 4, needs Strength 13 or higher or Fighting Style.',
      facts: [{ label: 'Prerequisite', text: 'From level 4, needs Strength 13 or higher or Fighting Style.' }],
    });
  });
});
