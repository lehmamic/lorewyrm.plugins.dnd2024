import { readManifest, root, runCommand } from './command.ts';
import { requireReleaseVersion } from './decisions.ts';
import { loadPlugin, writeSnapshots } from './plugin-checks.ts';

await runCommand(() => {
  const manifest = readManifest();
  requireReleaseVersion(manifest);
  const { snapshots, checkMigrations, goldenFailures } = loadPlugin(root);
  console.log(
    writeSnapshots({
      directory: root,
      manifest,
      snapshots,
      result: checkMigrations(snapshots),
      goldenFailures: goldenFailures(),
    }),
  );
});
