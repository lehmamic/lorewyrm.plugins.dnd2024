import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { strFromU8, unzipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';

import { packageZip } from './zip.ts';

const directory = mkdtempSync(join(tmpdir(), 'package-zip-'));
const files = { 'b.json': '{}', 'a/z.txt': 'z', 'a/B.txt': 'B' };

mkdirSync(join(directory, 'a'));
for (const [path, content] of Object.entries(files)) {
  writeFileSync(join(directory, path), content);
}

const timeZone = process.env.TZ;

afterAll(() => {
  if (timeZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = timeZone;
  }
  rmSync(directory, { recursive: true, force: true });
});

describe('packageZip', () => {
  it('holds exactly the files of the folder, sorted by path', () => {
    const unzipped = Object.entries(unzipSync(packageZip(directory)));

    expect(unzipped.map(([path, bytes]) => [path, strFromU8(bytes)])).toEqual([
      ['a/B.txt', 'B'],
      ['a/z.txt', 'z'],
      ['b.json', '{}'],
    ]);
  });

  it('gives the same bytes whatever the file times and the time zone', () => {
    process.env.TZ = 'Pacific/Kiritimati';
    const first = packageZip(directory);
    process.env.TZ = 'America/Los_Angeles';
    utimesSync(join(directory, 'b.json'), new Date(0), new Date(0));

    expect(packageZip(directory)).toEqual(first);
  });
});
