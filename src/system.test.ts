import { describe, expect, it } from 'vitest';

import type { CharacterDraft, PluginPack } from '@dm-tool/system-api';
import { createTestHostApi, readPluginDirectory, verifyPluginContract } from '@dm-tool/system-api/testing';

import pack from '../pack.json';
import plugin from './system';

const { bundle, golden } = readPluginDirectory(`${import.meta.dirname}/..`);

const fighter: CharacterDraft = {
  systemId: 'dnd-2024',
  level: 3,
  values: { str: 15, dex: 14, con: 13, int: 10, wis: 10, cha: 8 },
  choices: {},
  entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:armor:scale-mail', as: 'equipped' }],
};

describe('dnd-2024', () => {
  it('passes its golden cases as a built bundle', () => {
    expect(verifyPluginContract(bundle, golden)).toEqual([]);
  });

  it('derives the stats from the source module', () => {
    const host = createTestHostApi({ entries: (pack as PluginPack).entries });

    const stats = plugin.deriveStats(fighter, host);

    expect(stats.values).toMatchObject({ armorClass: 16, proficiencyBonus: 2, strModifier: 2 });
    expect(stats.resources).toEqual({
      hitPoints: { max: 25, recharge: 'long-rest' },
      hitDice: { max: 3, recharge: 'long-rest' },
    });
  });

  it('describes the acolyte choices as data, not as text', () => {
    const acolyte = (pack as PluginPack).entries.find((entry) => entry.id === 'dnd-2024:background:acolyte')!;

    expect(acolyte.choices?.map((choice) => choice.type)).toEqual(['assign', 'pick']);
    expect(acolyte.choices?.[0]).toMatchObject({
      targets: ['int', 'wis', 'cha'],
      patterns: [
        [2, 1],
        [1, 1, 1],
      ],
    });
  });
});
