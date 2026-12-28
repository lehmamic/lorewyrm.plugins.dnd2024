import type { CharacterDraft, Entry, HostApiV1 } from '@lorewyrm/plugin-api';
import { createTestHostApi } from '@lorewyrm/plugin-api/testing';

import { packEntries } from './pack';

const entryId = /^[a-z0-9-]+(:[a-z0-9-]+){2}$/;

const packHost = createTestHostApi({ entries: packEntries });

export function testHost(options: { extra?: Entry[]; seed?: number; locale?: string } = {}): HostApiV1 {
  const host = createTestHostApi({
    entries: options.extra,
    seed: options.seed,
    locale: options.locale,
  });
  return {
    ...host,
    entries: {
      get: (id) => {
        if (!entryId.test(id)) {
          throw new Error(`The plugin asked for "${id}", which is no entry id.`);
        }
        return host.entries.get(id) ?? packHost.entries.get(id);
      },
    },
  };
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
