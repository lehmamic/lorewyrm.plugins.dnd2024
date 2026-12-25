import { verifyPluginMigrations } from '@lorewyrm/plugin-api/testing';

import { readManifest, root, runCommand } from './command.ts';
import { requireReleaseVersion } from './decisions.ts';
import { loadPlugin, writeSnapshots } from './plugin-checks.ts';

await runCommand(() => {
  const manifest = readManifest();
  requireReleaseVersion(manifest);
  const { bundle, snapshots, migrationOptions, goldenFailures } = loadPlugin(root);
  console.log(
    writeSnapshots({
      directory: root,
      manifest,
      snapshots,
      result: verifyPluginMigrations(bundle, snapshots, migrationOptions),
      goldenFailures: goldenFailures(),
    }),
  );
});
