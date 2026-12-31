import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const id = (local: string) => `dnd-2024:${local}`;

function spell(slug: string, school: string, range: string, rangeFeet?: number): Entry {
  return {
    id: `demo:spell:${slug}`,
    type: 'spell',
    name: { en: slug },
    tags: [school],
    data: { level: 1, range, ...(rangeFeet === undefined ? {} : { rangeFeet }) },
    rolls: [{ id: 'attack', type: 'attack', stat: 'spellAttack' }],
  };
}

const spells = [
  spell('glass-mirage', 'illusion', '30 feet', 30),
  spell('glass-shimmer', 'illusion', '10 feet', 10),
  spell('glass-flicker', 'illusion', '5 feet', 5),
  spell('glass-veil', 'illusion', 'Touch'),
  spell('glass-mask', 'illusion', 'Self'),
  spell('glass-spark', 'evocation', '30 feet', 30),
];
const gifted = spell('glass-gift', 'illusion', '30 feet', 30);

function subclass(anyClass: unknown): Entry[] {
  const rule = {
    kind: 'spell-range',
    spells: { by: 'tags', tags: ['illusion'], ...(anyClass === undefined ? {} : { anyClass }) },
    feet: { kind: 'fixed', amount: 60 },
    minRangeFeet: 10,
  };
  return [
    {
      id: 'demo:subclass:glass-school',
      type: 'subclass',
      name: { en: 'Glass School' },
      data: { class: id('class:wizard') },
      progression: {
        track: 'level',
        max: 20,
        steps: [{ at: 3, grants: [{ type: 'entry', entry: 'demo:feature:glass-reach' }] }],
      },
    },
    { id: 'demo:feature:glass-reach', type: 'feature', name: { en: 'Glass Reach' }, data: { valueRules: [rule] } },
  ];
}

const feat: Entry = {
  id: 'demo:feat:glass-token',
  type: 'feat',
  name: { en: 'Glass Token' },
  grants: [{ type: 'entry', entry: gifted.id, as: 'always-prepared' }],
};

function rangesOf(anyClass: unknown) {
  const extra = [...spells, gifted, feat, ...subclass(anyClass)];
  const plain = leveled(
    [
      ['wizard', 3],
      ['bard', 1],
    ],
    {
      choices: {
        [id('class:wizard#subclass')]: { entries: ['demo:subclass:glass-school'] },
        [id('class:wizard#prepared-spells-1')]: { entries: [spells[0]!.id] },
        [id('class:bard#prepared-spells-1')]: { entries: [...spells.slice(1), gifted].map((entry) => entry.id) },
      },
    },
  );
  const character = { ...plain, entries: [...plain.entries, { id: feat.id }] };
  const { actions } = deriveStats(character, testHost({ extra }));
  const listed = actions!.filter(({ entry }) => entry?.startsWith('demo:spell:'));
  return Object.fromEntries(listed.map((action) => [action.id, action.range?.en]));
}

describe('a longer range for the spells of any class', () => {
  it('reaches the spells of another class and of a feat', () => {
    expect(rangesOf(true)).toEqual({
      'glass-mirage': '90 ft.',
      'glass-shimmer': '70 ft.',
      'glass-flicker': '5 ft.',
      'glass-veil': 'Touch',
      'glass-mask': 'Self',
      'glass-spark': '30 ft.',
      'glass-gift': '90 ft.',
    });
  });

  it.each([undefined, false])('stays with the class of the rule when anyClass is %s', (anyClass) => {
    expect(rangesOf(anyClass)).toMatchObject({
      'glass-mirage': '90 ft.',
      'glass-shimmer': '10 ft.',
      'glass-gift': '30 ft.',
    });
  });

  it('ignores a rule with an anyClass that it cannot read', () => {
    expect(rangesOf('yes')).toMatchObject({ 'glass-mirage': '30 ft.', 'glass-shimmer': '10 ft.' });
  });
});
