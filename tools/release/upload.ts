import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { readGoldenCaseNames, readManifest, Refusal, root, runCommand } from './command.ts';
import { reportUpload, requireReleaseVersion } from './decisions.ts';

const cli = join(root, 'node_modules/@lorewyrm/cli/lib/main.js');

await runCommand(() => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false } },
  });
  const [zip, ...rest] = positionals;
  if (!zip || rest.length > 0 || !existsSync(zip)) {
    throw new Refusal('Usage: node tools/release/upload.ts <zip> [--dry-run]');
  }
  const manifest = readManifest();
  requireReleaseVersion(manifest);
  const isDryRun = values['dry-run'];
  const flags = isDryRun ? ['--dry-run'] : [];
  const { error, status, stdout, stderr } = spawnSync(
    process.execPath,
    [cli, 'upload', resolve(zip), '--target', 'production', ...flags],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (error) {
    throw new Refusal('The CLI could not be run to its end.');
  }
  const report = reportUpload({
    output: `${stdout}\n${stderr}`,
    manifest,
    goldenCases: readGoldenCaseNames(),
    isDryRun,
  });
  for (const line of report.lines) {
    console.log(line);
  }
  if (report.hidden > 0) {
    console.log(
      `${report.hidden} lines hidden. To see them, run locally: npx lorewyrm upload . --target production --dry-run`,
    );
  }
  console.log(`lorewyrm ended with exit code ${status}.`);
  if (status !== 0 || !report.isComplete) {
    throw new Refusal(
      `The ${isDryRun ? 'dry run' : 'upload'} of ${manifest.id} ${manifest.version} did not succeed.`,
    );
  }
});
