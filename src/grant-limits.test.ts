import { describe, expect, it } from 'vitest';

import type { Entry, Grant } from '@lorewyrm/plugin-api';

import { sheetOf } from './test/armored';

const id = (local: string) => `dnd-2024:${local}`;

function invented(local: string, data: Entry['data'], grants: Grant[] = []): Entry {
  return { id: id(local), type: local.split(':')[0]!, name: { en: `Glass ${local.split('-').at(-1)}` }, data, grants };
}

const more: Grant = { type: 'value', target: 'str', amount: 4 };

describe('a score that grants raise up to a maximum', () => {
  const capped = invented('feature:glass-peak', { maxScore: 25 }, [more]);
  const free = invented('feature:glass-root', {}, [{ ...more, amount: 2 }]);
  const strengthOf = (str: number, ...owned: string[]) =>
    sheetOf({ classId: 'fighter', abilities: { str }, owned }, [capped, free]).values.str;

  it.each([
    [17, 21],
    [23, 25],
    [27, 27],
  ])('goes from %i to %i', (from, to) => {
    expect(strengthOf(from, 'feature:glass-peak')).toBe(to);
  });

  it('does not depend on the order of the entries', () => {
    const owned = ['feature:glass-peak', 'feature:glass-root'];

    expect([strengthOf(22, ...owned), strengthOf(22, ...[...owned].reverse())]).toEqual([25, 25]);
  });

  it('is the maximum of Primal Champion of the SRD', () => {
    const { values } = sheetOf({ classId: 'barbarian', level: 20, abilities: { str: 23, con: 14 } });

    expect([values.str, values.con]).toEqual([25, 18]);
  });
});

describe('Resistance to Damage from Spells', () => {
  const resist: Grant = { type: 'value', target: 'resistance.spells', amount: 1, mode: 'set' };

  it('is a resistance like the others', () => {
    const ward = invented('magic-item:glass-ward', {}, [resist]);
    const { values, texts } = sheetOf({ classId: 'fighter', equipped: ['magic-item:glass-ward'] }, [ward]);

    expect(values['resistance.spells']).toBe(1);
    expect(texts.itemEffects?.en).toBe('Resistance to Damage from Spells (Glass ward)');
  });
});

describe('uses that are a sum', () => {
  const parts = [
    { kind: 'fixed', amount: 1 },
    { kind: 'value', value: 'proficiencyBonus' },
    { kind: 'sum', of: [{ kind: 'steps', steps: [{ at: 5, amount: 2 }] }] },
  ];
  const usesOf = (of: unknown, level: number) => {
    const uses = [{ resource: 'glass', max: { kind: 'sum', of }, recharge: 'long-rest' }];
    const extra = [invented('feature:glass-well', { uses })];
    const { resources } = sheetOf({ classId: 'fighter', level, owned: ['feature:glass-well'] }, extra);
    return resources.glass?.max;
  };

  it.each([
    [1, 3],
    [5, 6],
  ])('adds up its parts at level %i', (level, max) => {
    expect(usesOf(parts, level)).toBe(max);
  });

  it.each([[[]], [undefined], [[...parts, { kind: 'glass' }]]])('is unreadable with %j', (of) => {
    expect(usesOf(of, 5)).toBeUndefined();
  });
});
