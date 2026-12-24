import { describe, expect, it } from 'vitest';

import { cantripInvocations } from './tables';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType, playEverySubclass } from './test/play-every-subclass';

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

  it('has one subclass per class', () => {
    expect(ofType(packEntries, 'subclass').map(classOf).sort()).toEqual(
      ofType(packEntries, 'class')
        .map(({ id }) => id)
        .sort(),
    );
  });

  it('knows every invocation that needs a cantrip with a roll', () => {
    const needsRoll = packEntries.filter(
      ({ tags, data }) =>
        tags?.includes('eldritch-invocation') &&
        (data as { choiceRules?: { requiresRoll?: string }[] }).choiceRules?.some(({ requiresRoll }) => requiresRoll),
    );

    expect(needsRoll.map(({ id }) => id).sort()).toEqual([...cantripInvocations].sort());
  });
});
