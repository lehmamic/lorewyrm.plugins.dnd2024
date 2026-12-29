import { describe, expect, it } from 'vitest';

import type { Entry, EntryId } from '@lorewyrm/plugin-api';
import { verifyPluginMigrations } from '@lorewyrm/plugin-api/testing';

import { loadPlugin } from '../tools/release/plugin-checks.ts';

const { bundle, compendium, snapshots, migrationOptions } = loadPlugin(`${import.meta.dirname}/..`);

const renamed: Required<Pick<Entry, 'id' | 'replaces'>>[] = [
  { id: 'dnd-2024:item:carrion-crawler-mucus', replaces: ['dnd-2024:item:crawler-mucus'] },
  { id: 'dnd-2024:item:lolths-sting', replaces: ['dnd-2024:item:spiders-sting'] },
  { id: 'dnd-2024:magic-item:apparatus-of-kwalish', replaces: ['dnd-2024:magic-item:apparatus-of-the-crab'] },
];

describe('renamed entries', () => {
  it('keep every former id', () => {
    const replacing = compendium.flatMap(({ id, replaces }) => (replaces ? [{ id, replaces }] : []));

    expect(replacing).toEqual(renamed);
  });

  it('are found by a character that stored the former ids', () => {
    const stored = snapshots.find(({ version }) => version === '1.29.0')!;
    const withItems = (ids: EntryId[]) => ({
      ...stored.character,
      entries: [...stored.character.entries, ...ids.map((id) => ({ id, as: 'carried' }))],
    });
    const former = withItems(renamed.flatMap(({ replaces }) => replaces));
    const current = withItems(renamed.flatMap(({ id, replaces }) => replaces.map(() => id)));

    const { failures, migrated } = verifyPluginMigrations(
      bundle,
      [{ ...stored, character: former }],
      migrationOptions,
    );

    expect(failures).toEqual([]);
    expect(migrated[0]!.migrated.entries).toEqual(current.entries);
  });
});
