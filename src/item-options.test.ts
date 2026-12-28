import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { describeOptions } from './describe-options';
import { testHost } from './test/characters';

const subtitleOf = (id: string, locale: string, extra: Entry[] = []) =>
  describeOptions({ entries: [id] }, testHost({ locale, extra }))[id]?.subtitle;

describe('the line of an item in the equipment list', () => {
  it.each([
    ['armor:leather', 'AC 11 + Dex modifier', 'RK 11 + GES-Modifikator'],
    [
      'armor:half-plate',
      'AC 15 + Dex modifier (max 2) · Disadvantage on Stealth',
      'RK 15 + GES-Modifikator (max. 2) · Nachteil bei Heimlichkeit',
    ],
    ['armor:plate', 'AC 18 · Str 15 · Disadvantage on Stealth', 'RK 18 · Stä. 15 · Nachteil bei Heimlichkeit'],
    ['armor:shield', 'AC +2', 'RK +2'],
    ['weapon:longsword', '1d8 slashing · Versatile (1d10), Sap', '1W8 Hieb · Vielseitig (1W10), Auslaugen'],
    [
      'weapon:blowgun',
      '1 piercing · Ammunition (25/100 ft.), Loading, Vex',
      '1 Stich · Geschosse (25/100 Fuß), Laden, Plagen',
    ],
  ])('of %s', (slug, en, de) => {
    expect(subtitleOf(`dnd-2024:${slug}`, 'en')).toBe(en);
    expect(subtitleOf(`dnd-2024:${slug}`, 'de')).toBe(de);
  });

  it('is left out for an armor without data', () => {
    const id = 'dnd-2024:armor:glass';

    expect(subtitleOf(id, 'en', [{ id, type: 'armor', name: { en: 'Glass Armor' } }])).toBeUndefined();
  });
});
