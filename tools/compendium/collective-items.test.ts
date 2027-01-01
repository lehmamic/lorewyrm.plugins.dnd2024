import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { collectiveItemTable, magicItemIds } from './collective-items.ts';
import { magicKinds } from './magic-kinds.ts';
import { magicVariants } from './magic-variants.ts';

const folder = join(import.meta.dirname, '../../srd/entries');
const maintained = readdirSync(folder)
  .sort()
  .flatMap((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as Entry[]);
const known = magicKinds(maintained);
const all = [...known, ...magicVariants(known)];

it('keeps src/collective-items.json like the SRD entries, written with vitest run collective-items -u', async () => {
  await expect(collectiveItemTable(all)).toMatchFileSnapshot(
    '../../src/collective-items.json',
  );
});

it('keeps src/magic-item-ids.json like the SRD entries, written with vitest run collective-items -u', async () => {
  await expect(magicItemIds(all)).toMatchFileSnapshot('../../src/magic-item-ids.json');
});
