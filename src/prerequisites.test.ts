import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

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
