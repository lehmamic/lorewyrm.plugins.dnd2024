import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { verifyPluginMigrations, type CharacterSnapshot } from '@lorewyrm/plugin-api/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { writeSnapshots } from './plugin-checks.ts';

const manifest = { id: 'invented', version: '2.0.0', api: '1.16', name: { en: 'x' }, languages: ['en'], license: 'MIT' };
const bundle = { manifest, script: '', pack: { entries: [] } } as unknown as Parameters<typeof verifyPluginMigrations>[0];
const snapshot = (version: string, name: string): CharacterSnapshot => ({
  version,
  name,
  character: { systemId: 'invented', level: 1, values: {}, choices: {}, entries: [] },
});
const earlier = [snapshot('1.0.0', 'gone'), snapshot('1.1.0', 'first'), snapshot('1.1.0', 'second')];

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'snapshots-'));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const folder = () => join(directory, 'migrations', 'fixtures', '2.0.0');

function write(snapshots: CharacterSnapshot[], migrate = (character: unknown) => character, goldenFailures: string[] = []) {
  return writeSnapshots({
    directory,
    manifest,
    snapshots,
    result: verifyPluginMigrations(bundle, snapshots, {
      call: (_, input) => migrate((input as { character: unknown }).character),
    }),
    goldenFailures,
  });
}

describe('writeSnapshots', () => {
  it('writes the migrated characters of the release before', () => {
    write(earlier, (character) => ({ ...(character as object), level: 2 }));

    expect(readdirSync(folder()).sort()).toEqual(['first.json', 'second.json']);
    expect(JSON.parse(readFileSync(join(folder(), 'first.json'), 'utf8'))).toMatchObject({ level: 2 });
  });

  it('keeps an existing file', () => {
    mkdirSync(folder(), { recursive: true });
    writeFileSync(join(folder(), 'first.json'), 'kept');

    write([...earlier, snapshot('2.0.0', 'first')]);

    expect(readFileSync(join(folder(), 'first.json'), 'utf8')).toBe('kept');
    expect(readdirSync(folder()).sort()).toEqual(['first.json', 'second.json']);
  });

  it('writes nothing when one migration fails', () => {
    let calls = 0;

    expect(() =>
      write(earlier, (character) => {
        if (++calls === 3) {
          throw new Error('Broken.');
        }
        return character;
      }),
    ).toThrow('Broken.');
    expect(readdirSync(directory)).toEqual([]);
  });

  it('writes nothing when a golden case fails', () => {
    expect(() => write(earlier, undefined, ['A golden case.'])).toThrow('A golden case.');
    expect(readdirSync(directory)).toEqual([]);
  });
});
