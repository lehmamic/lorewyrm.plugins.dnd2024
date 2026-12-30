import { describe, expect, it } from 'vitest';

import type { Inventory } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType, playEverySubclass, severalClasses } from './test/play-every-subclass';

const highestLevelFile = './test/level-20-characters.snap.json';

const higherStarts = [
  { level: 3, xp: 900, gold: { base: 0, perPip: 0 }, magicItems: 1 },
  { level: 5, xp: 6500, gold: { base: 500, perPip: 25 }, magicItems: 2 },
  { level: 11, xp: 85_000, gold: { base: 5000, perPip: 250 }, magicItems: 6 },
  { level: 17, xp: 225_000, gold: { base: 20_000, perPip: 250 }, magicItems: 10 },
];

function copperOf({ platinum = 0, gold = 0, electrum = 0, silver = 0, copper = 0 }: Record<string, number>): number {
  return platinum * 1000 + gold * 100 + electrum * 50 + silver * 10 + copper;
}

describe('every class of the SRD', () => {
  playEverySubclass([]);

  it('keeps the level 20 characters the server tests calculate', async () => {
    const { playToLevel20 } = createAutoPlayer(packEntries, testHost());
    const lines = ofType(packEntries, 'subclass').map((subclass) => {
      const { draft } = playToLevel20({
        classId: classOf(subclass),
        subclassId: subclass.id,
        backgroundId: 'dnd-2024:background:sage',
        speciesId: 'dnd-2024:species:human',
      });
      return JSON.stringify(draft);
    });

    await expect(`[\n${lines.join(',\n')}\n]\n`).toMatchFileSnapshot(highestLevelFile);
  }, 30_000);

  it.each(severalClasses(packEntries))('reaches level 20 as $classId with levels in two other classes', (plan) => {
    const host = testHost();
    const { draft, issues } = createAutoPlayer(packEntries, host).playToLevel20({
      ...plan,
      backgroundId: 'dnd-2024:background:sage',
      speciesId: 'dnd-2024:species:human',
    });

    expect(issues).toEqual([]);
    expect(deriveStats(draft, host).texts!.classLevels!.en).toMatch(/^\w+ 11 \/ \w+ \d \/ \w+ \d$/);
  });

  describe.each(ofType(packEntries, 'subclass'))('started higher as $id', (subclass) => {
    const plan = {
      classId: classOf(subclass),
      subclassId: subclass.id,
      backgroundId: 'dnd-2024:background:sage',
      speciesId: 'dnd-2024:species:human',
    };

    it.each(higherStarts)(
      'reaches level $level with XP, money, and magic items',
      ({ level, xp, gold, magicItems }) => {
        const host = testHost();
        const { playToLevel } = createAutoPlayer(packEntries, host);
        const plain = playToLevel(plan, level).draft;
        const { draft, issues } = playToLevel({ ...plan, startLevel: level }, level);
        const added = Object.keys(draft.choices).filter((key) => !(key in plain.choices));
        const picked = added.flatMap((key) => draft.choices[key]!.entries ?? []);
        const same = Object.fromEntries(Object.entries(draft.choices).filter(([key]) => !added.includes(key)));
        const stats = deriveStats(draft, host);
        const held = Object.values(stats.inventory as Inventory).map((row) => 'entry' in row && row.entry);

        expect(issues).toEqual([]);
        expect({ ...draft, startLevel: undefined, choices: same }).toEqual({ ...plain, startLevel: undefined });
        expect(added.every((key) => key.startsWith('create#'))).toBe(true);
        expect(stats.values.experience).toBe(xp);
        expect(picked).toHaveLength(magicItems);
        expect(held).toEqual(expect.arrayContaining(picked));
        const roll = Number(draft.choices['create#starting-gold']?.options?.[0] ?? 0);
        expect(copperOf(stats.values) - copperOf(deriveStats(plain, host).values)).toBe(
          (gold.base + roll * gold.perPip) * 100,
        );
      },
      30_000,
    );
  });

  it.each([
    { slug: 'fighter', classSeed: 1 },
    { slug: 'rogue', classSeed: 2 },
    { slug: 'wizard', classSeed: 3, everyScore: 13 },
    { slug: 'paladin', classSeed: 4, everyScore: 13 },
  ])('reaches level 20 as $slug with a random allowed class at every level', ({ slug, ...plan }) => {
    const host = testHost();
    const subclass = ofType(packEntries, 'subclass').find((entry) => classOf(entry).endsWith(slug))!;
    const { draft, issues } = createAutoPlayer(packEntries, host).playToLevel20({
      ...plan,
      classId: classOf(subclass),
      subclassId: subclass.id,
      backgroundId: 'dnd-2024:background:sage',
      speciesId: 'dnd-2024:species:human',
    });

    expect(issues).toEqual([]);
    expect(deriveStats(draft, host).texts!.classLevels!.en).toContain(' / ');
  });

  it('has one subclass per class', () => {
    expect(ofType(packEntries, 'subclass').map(classOf).sort()).toEqual(
      ofType(packEntries, 'class')
        .map(({ id }) => id)
        .sort(),
    );
  });
});
