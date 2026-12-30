import type { CharacterDraft, Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from '../describe';
import { resolveRoll } from '../rolls';
import { deriveStats } from '../stats';
import { testHost } from './characters';

const id = (local: string) => `dnd-2024:${local}`;

export type Armored = {
  classId: string;
  level?: number;
  abilities?: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>;
  wear?: string[];
  weapons?: string[];
  owned?: string[];
  equipped?: string[];
  choices?: CharacterDraft['choices'];
  overrides?: Record<string, number>;
};

export function armored({
  classId,
  level = 1,
  abilities,
  wear = [],
  weapons = [],
  owned = [],
  equipped = [],
  choices = {},
  overrides,
}: Armored): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level,
    values: { str: 14, dex: 16, con: 14, int: 12, wis: 14, cha: 10, ...abilities },
    choices,
    entries: [
      { id: id(`class:${classId}`) },
      { id: id('species:human') },
      ...owned.map((local) => ({ id: id(local) })),
      ...wear.map((slug) => ({ id: id(`armor:${slug}`), as: 'equipped' })),
      ...weapons.map((slug) => ({ id: id(`weapon:${slug}`), as: 'equipped' })),
      ...equipped.map((local) => ({ id: id(local), as: 'equipped' })),
    ],
    ...(overrides ? { play: { overrides } } : {}),
  };
}

export function sheetOf(character: Armored, extra: Entry[] = []) {
  const host = testHost({ extra });
  const draft = armored(character);
  const stats = deriveStats(draft, host);
  const rolls = describeRolls({ character: draft }, host);
  const roll = (rollId: string) => rolls.find((candidate) => candidate.id === rollId)!;
  return {
    values: stats.values,
    texts: stats.texts!,
    resources: stats.resources!,
    armorClass: stats.values.armorClass,
    speed: stats.values['speed.walk'],
    hitPoints: stats.resources!.hitPoints!.max,
    rolls,
    roll,
  };
}

export function resolved(character: Armored, roll: Roll, options?: Record<string, string>) {
  return resolveRoll({ roll, character: armored(character), ...(options ? { options } : {}) }, testHost());
}
