import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Refusal, root, runCommand } from './command.ts';
import { packageZip } from './zip.ts';

await runCommand(() => {
  const [file] = process.argv.slice(2);
  if (!file) {
    throw new Refusal('Usage: node tools/release/package-zip.ts <file>');
  }
  writeFileSync(file, packageZip(join(root, 'dist')));
});
