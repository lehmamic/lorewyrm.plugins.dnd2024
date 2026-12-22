import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { createTestHostApi } from '@lorewyrm/plugin-api/testing';

import { packEntries } from './pack';

export function testHost(options: { extra?: Entry[]; seed?: number; locale?: string } = {}) {
  return createTestHostApi({
    entries: [...packEntries, ...(options.extra ?? [])],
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
