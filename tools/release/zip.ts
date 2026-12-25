import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { zipSync } from 'fflate';

function filesBelow(directory: string, prefix = ''): string[] {
  return readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}${entry.name}`;
    return entry.isDirectory() ? filesBelow(directory, `${path}/`) : [path];
  });
}

export function packageZip(directory: string): Uint8Array {
  const files = filesBelow(directory)
    .sort()
    .map((path) => [path, new Uint8Array(readFileSync(join(directory, path)))] as const);
  return zipSync(Object.fromEntries(files), { mtime: new Date(2000, 0, 1, 12) });
}
