import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';

const monsters = packEntries.filter(({ type }) => type === 'monster');
const monster = (slug: string) => monsters.find(({ id }) => id === `dnd-2024:monster:${slug}`)!;

const describeIn = (rolls: Roll[], locale = 'en') => describeRolls({ rolls }, testHost({ locale }));
const rollsOf = (slug: string, locale?: string) => describeIn(monster(slug).rolls!, locale);

const glassBite = (data: Roll['data']): Roll => ({ id: 'bite', type: 'attack', stat: 'attack', bonus: 4, data });

const whenLit = { en: 'If the lamp is lit', de: 'Wenn die Lampe brennt' };

describe('damage of a type that is chosen later', () => {
  const damage = (types?: string[]): Roll => ({
    id: 'glow',
    type: 'damage',
    dice: '3d6',
    ...(types ? { data: { types } } : {}),
  });

  it.each([
    ['en', '3d6 cold, fire or radiant'],
    ['de', '3d6 Kälte, Feuer oder Gleißend'],
  ])('shows its dice and every type in %s', (locale, text) => {
    expect(describeIn([damage(['cold', 'fire', 'radiant'])], locale)).toEqual([
      { id: 'glow', type: 'damage', dice: '3d6', modifier: 0, damageType: text.slice(4), text },
    ]);
  });

  it('shows its dice alone when no type is known', () => {
    expect(describeIn([damage()])).toEqual([{ id: 'glow', type: 'damage', dice: '3d6', modifier: 0, text: '3d6' }]);
  });

  it('stands at the claw and the breath of the half-dragon', () => {
    const types = 'acid, cold, fire, lightning or poison';
    const [claw, breath, damageOfBreath, ...rest] = rollsOf('half-dragon');

    expect(claw!.damage!.map(({ text }) => text)).toEqual(['1d4+4 slashing', `2d6 ${types}`]);
    expect(breath).toMatchObject({ type: 'save', difficulty: 14, onSuccess: 'half' });
    expect(damageOfBreath).toMatchObject({ type: 'damage', text: `8d6 ${types}` });
    expect(rest).toEqual([]);
  });

  it('stands at the breath of the draconic spirit, whose DC is that of the caster', () => {
    expect(rollsOf('draconic-spirit', 'de')).toMatchObject([
      { type: 'damage', label: 'Odemwaffe', text: '2d6 Säure, Kälte, Feuer, Blitz oder Gift' },
    ]);
  });
});

describe('Advantage under a condition', () => {
  it.each([
    ['en', { tone: 'favorable', label: 'Advantage under a condition', short: 'A?', reason: whenLit.en }],
    ['de', { tone: 'favorable', label: 'Vorteil unter einer Bedingung', short: 'V?', reason: whenLit.de }],
  ])('stands at the attack in %s and does not change its dice', (locale, circumstance) => {
    const [attack] = describeIn([glassBite({ conditionalAdvantage: whenLit })], locale);

    expect(attack).toMatchObject({ dice: '1d20+4', text: '1d20+4', circumstance });
  });

  it.each([['if the lamp is lit'], [{ de: 'Wenn die Lampe brennt' }], [undefined]])('ignores %j', (conditionalAdvantage) => {
    expect(describeIn([glassBite({ conditionalAdvantage })])[0]).not.toHaveProperty('circumstance');
  });

  it.each([
    ['en', /\*\*\*(.+?)\.\*\*\* \*[\w ]*Attack Roll:\* \+\d+ \(with Advantage ([^)]+)\)/g],
    ['de', /\*\*\*(.+?):\*\*\* \*[\w- ]*angriffswurf:\* \+\d+ \((?:im Vorteil, )?([^)]+?)(?: im Vorteil)?\)/g],
  ])('stands at every attack of the SRD whose text names one in %s', (locale, pattern) => {
    const plain = (text: string) => text.replaceAll('\u00a0', ' ');
    const inText = ({ id, description }: Entry) =>
      [...plain(description![locale]!).matchAll(pattern)].map(([, name, condition]) => [id, name, condition!.toLowerCase()]);
    const atRoll = ({ id, rolls = [] }: Entry) =>
      describeIn(rolls, locale).flatMap(({ label, circumstance }) =>
        circumstance ? [[id, label, circumstance.reason.toLowerCase()]] : [],
      );

    const named = monsters.flatMap(inText);

    expect(named).toHaveLength(9);
    expect(monsters.flatMap(atRoll)).toEqual(named);
  });
});
