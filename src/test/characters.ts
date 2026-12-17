import type { CharacterDraft, Entry, PluginPack } from '@dm-tool/system-api';
import { createTestHostApi } from '@dm-tool/system-api/testing';

import pack from '../../pack.json';

export function testHost(options: { extra?: Entry[]; seed?: number; locale?: string } = {}) {
  return createTestHostApi({
    entries: [...(pack as PluginPack).entries, ...(options.extra ?? [])],
    seed: options.seed,
    locale: options.locale,
  });
}

export function fighter(overrides: Partial<CharacterDraft> = {}): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12 },
    choices: {},
    entries: [{ id: 'dnd-2024:class:fighter' }],
    ...overrides,
  };
}

export function wizard(overrides: Partial<CharacterDraft> = {}): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 8, dex: 12, con: 13, int: 17, wis: 15, cha: 10 },
    choices: {},
    entries: [{ id: 'dnd-2024:class:wizard' }],
    ...overrides,
  };
}
