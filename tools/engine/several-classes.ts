import type { CharacterDraft } from '@lorewyrm/plugin-api';

import type { AutoPlay } from '../../src/test/auto-player';
import { packEntries } from '../../src/test/pack';
import { classOf, ofType } from '../../src/test/play-every-subclass';

const worn = [
  'cloak-of-protection',
  'ring-of-protection',
  'boots-of-speed',
  'staff-of-power',
  'wand-of-magic-missiles',
  'bag-of-holding',
  'winged-boots',
  'ring-of-spell-storing',
  'wand-of-fireballs',
];

// Why: these three give spells, so their attunement costs the most.
const attuned = ['staff-of-power', 'ring-of-spell-storing', 'wand-of-fireballs'];

export function wearingMagicItems(character: CharacterDraft): CharacterDraft {
  const inventory = Object.fromEntries(
    worn.map((slug) => [
      slug,
      { entry: `dnd-2024:magic-item:${slug}`, quantity: 1, equipped: true, states: { attuned: attuned.includes(slug) } },
    ]),
  );
  return { ...character, play: { ...character.play, inventory } };
}

const subclasses = ofType(packEntries, 'subclass');

function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) {
    return [[]];
  }
  return items.flatMap((item, index) => combinations(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]));
}

type Climb = Pick<AutoPlay, 'classId' | 'subclassId' | 'classAt' | 'everyScore'>;

function climb(order: readonly (typeof subclasses)[number][], shares: readonly number[]): Climb {
  const classAt: Record<number, string> = {};
  let level = 1;
  order.forEach((subclass, index) => {
    for (let taken = 0; taken < shares[index]!; taken++, level++) {
      if (level > 1) {
        classAt[level] = classOf(subclass);
      }
    }
  });
  return { classId: classOf(order[0]!), subclassId: order[0]!.id, classAt, everyScore: 13 };
}

export function everyCombination() {
  return [
    ...combinations(subclasses, 2).map((order) => climb(order, [10, 10])),
    ...combinations(subclasses, 3).map((order) => climb(order, [6, 7, 7])),
  ];
}
