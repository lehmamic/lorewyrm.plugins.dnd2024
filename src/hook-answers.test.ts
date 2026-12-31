import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack, Entry } from '@lorewyrm/plugin-api';

import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { checkedPlugin as plugin } from './test/checked-plugin';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';

const packsFolder = join(import.meta.dirname, '../fixtures/content-packs');
const bookEntries = readdirSync(packsFolder).flatMap(
  (name) => (JSON.parse(readFileSync(join(packsFolder, name, 'pack.json'), 'utf8')) as ContentPack).entries,
);

const startLevels = Array.from({ length: 20 }, (_, index) => index + 1);

const shelves = [
  { name: 'the SRD', extra: [] },
  { name: 'the SRD and further content packs', extra: bookEntries },
];

describe.each(shelves)('the answers of the hooks with $name', ({ extra }) => {
  const host = testHost({ extra });
  const entries: Entry[] = [...new Map([...packEntries, ...extra].map((entry) => [entry.id, entry])).values()];
  const subclasses = ofType(entries, 'subclass');
  const backgrounds = ofType(entries, 'background');
  const species = ofType(entries, 'species');
  const { playToLevel } = createAutoPlayer(entries, host);

  it.each(startLevels)(
    'fit the schema of the API for a character who starts at level %i',
    (startLevel) => {
      const subclass = subclasses[(startLevel * 7) % subclasses.length]!;
      const { draft, issues } = playToLevel(
        {
          classId: classOf(subclass),
          subclassId: subclass.id,
          backgroundId: backgrounds[startLevel % backgrounds.length]!.id,
          speciesId: species[startLevel % species.length]!.id,
          ...(startLevel > 1 ? { startLevel } : {}),
        },
        startLevel,
      );

      expect(issues).toEqual([]);
      expect(plugin.validateChoices!(draft, host)).toEqual([]);
      plugin.deriveStats(draft, host);
      plugin.describeRolls!({ character: draft }, host);
      plugin.migrate!(draft, '1.0.0', host);
      plugin.describeOptions!({ entries: entries.map(({ id }) => id) }, host);
    },
    60_000,
  );
});
