import { setTimeout } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { readManifest, Refusal, runCommand } from './command.ts';
import { checkCompatibility, requireReleaseVersion } from './decisions.ts';
import { readHostState, waitUntilInstalled } from './host.ts';

await runCommand(async () => {
  const { values } = parseArgs({ options: { installed: { type: 'boolean', default: false } } });
  const manifest = readManifest();
  requireReleaseVersion(manifest);
  if (values.installed) {
    await waitUntilInstalled({ manifest, read: () => readHostState(), pause: () => setTimeout(5_000), tries: 5 });
    console.log(`The server lists ${manifest.id} ${manifest.version}.`);
    return;
  }
  const host = await readHostState();
  const verdict = checkCompatibility({ manifest, host });
  if (verdict.kind === 'refused') {
    throw new Refusal(verdict.reason);
  }
  console.log(`The server accepts ${manifest.id} ${manifest.version} with the plugin API ${manifest.api}.`);
});
