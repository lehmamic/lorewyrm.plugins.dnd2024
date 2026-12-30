import { describe, expect, it } from 'vitest';

import { deriveStats } from './stats';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType, playEverySubclass, severalClasses } from './test/play-every-subclass';

const highestLevelFile = './test/level-20-characters.snap.json';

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
