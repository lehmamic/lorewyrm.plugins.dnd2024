import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const ward: Entry = {
  id: 'dnd-2024:feature:glass-ward',
  type: 'feature',
  name: { en: 'Glass ward' },
  progression: {
    track: 'level',
    steps: [{ at: 5, grants: [{ type: 'value', target: 'immunity.fire', amount: 1, mode: 'set' }] }],
  },
};

const defense = /^(resistance|immunity|conditionImmunity)\./;

function defensesOf(character: Armored) {
  const { values } = deriveStats(armored(character), testHost({ extra: [ward] }));
  return Object.keys(values).filter((key) => defense.test(key) && values[key]! > 0);
}

describe('defenses', () => {
  it.each<{ name: string; character: Armored; level: number; key: string }>([
    {
      name: 'a damage resistance of Elemental Affinity',
      character: {
        classId: 'sorcerer',
        owned: ['subclass:draconic-sorcery'],
        choices: { 'dnd-2024:feature:draconic-sorcery-elemental-affinity#elemental-affinity': { options: ['cold'] } },
      },
      level: 6,
      key: 'resistance.cold',
    },
    {
      name: 'the immunity of Nature’s Ward',
      character: { classId: 'druid', owned: ['subclass:circle-of-the-land'] },
      level: 10,
      key: 'conditionImmunity.poisoned',
    },
    {
      name: 'the immunity of Aura of Courage',
      character: { classId: 'paladin' },
      level: 10,
      key: 'conditionImmunity.frightened',
    },
    {
      name: 'the immunity of Aura of Devotion',
      character: { classId: 'paladin', owned: ['subclass:oath-of-devotion'] },
      level: 7,
      key: 'conditionImmunity.charmed',
    },
    {
      name: 'a damage immunity of a feature',
      character: { classId: 'fighter', owned: ['feature:glass-ward'] },
      level: 5,
      key: 'immunity.fire',
    },
  ])('has $name from level $level', ({ character, level, key }) => {
    expect(defensesOf({ ...character, level: level - 1 })).not.toContain(key);
    expect(defensesOf({ ...character, level })).toContain(key);
  });

  it('does not show what only applies for a time, such as Rage', () => {
    expect(defensesOf({ classId: 'barbarian', level: 20 })).toEqual([]);
  });
});
