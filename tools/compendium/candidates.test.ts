import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { candidateTable } from './candidates.ts';

const folder = join(import.meta.dirname, '../../srd/entries');
const entries = readdirSync(folder)
  .sort()
  .flatMap((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as Entry[]);

// Why: the host finds an entry only by its id, so the plugin carries the ids that a lock can name.
it('keeps src/candidates.json like the SRD entries, written with vitest run candidates -u', async () => {
  await expect(candidateTable(entries)).toMatchFileSnapshot('../../src/candidates.json');
});
