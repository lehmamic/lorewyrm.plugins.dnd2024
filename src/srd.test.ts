import { describe, expect, it } from 'vitest';

import { pack, packEntries } from './test/pack';

describe('the entries of the pack', () => {
  it('have unique ids', () => {
    const ids = packEntries.map((entry) => entry.id);

    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('are the only ones the pack refers to', () => {
    const ids = new Set(packEntries.map((entry) => entry.id));
    const current = packEntries.map(({ replaces: _, ...entry }) => entry);
    const strings = JSON.stringify([pack, current]).matchAll(/"([a-z0-9-]+:[a-z0-9-]+:[^\s"#:]+)(?=["#])/g);
    const referred = [...new Set([...strings].map((match) => match[1]!))];

    expect(referred.filter((id) => !ids.has(id))).toEqual([]);
  });
});
