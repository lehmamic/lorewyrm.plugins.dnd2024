import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { readManifest, Refusal, root, runCommand } from './command.ts';
import { releasedSchema } from './data-schema.ts';

await runCommand(() => {
  const [file] = process.argv.slice(2);
  if (!file) {
    throw new Refusal('Usage: node tools/release/write-data-schema.ts <file>');
  }
  const schema = JSON.parse(readFileSync(join(root, 'schema/data.schema.json'), 'utf8')) as object;
  writeFileSync(file, `${JSON.stringify(releasedSchema(schema, readManifest()), null, 2)}\n`);
});
