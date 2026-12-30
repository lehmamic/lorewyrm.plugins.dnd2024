import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';

import type { PluginOperation, StepOptions, StepRequest } from '@lorewyrm/plugin-api';
import schema from '@lorewyrm/plugin-api/schema/v1.json' with { type: 'json' };
import {
  createFakeHost,
  readPluginDirectory,
  verifyPluginContract,
  verifyPluginMigrations,
  type CharacterSnapshot,
  type MigrationResult,
} from '@lorewyrm/plugin-api/testing';

import { Refusal } from './command.ts';
import { offeredLists } from './offered-lists.ts';

export function loadPlugin(directory: string) {
  const plugin = readPluginDirectory(directory);
  const { bundle, compendium, golden } = plugin;
  const host = createFakeHost({ entries: compendium });
  host.load(bundle);

  const ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictRequired: false,
    allowUnionTypes: true,
    validateFormats: false,
  });
  ajv.addSchema(schema);

  const call = (operation: PluginOperation, input: unknown) => host.call(bundle.manifest.id, operation, input);
  const withOffered = offeredLists({
    pack: bundle.pack,
    entries: compendium,
    options: (request) => call('options', request) as StepOptions,
  });
  const withoutLists = { ...bundle, manifest: { ...bundle.manifest, offeredEntries: false } };
  const migrationOptions: Parameters<typeof verifyPluginMigrations>[2] = {
    compendium,
    call: (operation, input) => call(operation, operation === 'validateStep' ? withOffered(input as StepRequest) : input),
    schemaErrors: (definition, data) => {
      const validate = ajv.getSchema(`${schema.$id}#/$defs/${definition}`)!;
      return validate(data)
        ? []
        : validate.errors!.map(({ instancePath, message }) => `${instancePath || '/'} ${message}`);
    },
  };

  const checkMigrations = (stored: CharacterSnapshot[]) =>
    verifyPluginMigrations(withoutLists, stored, migrationOptions);

  const goldenFailures = () =>
    verifyPluginContract(bundle, golden, (_, { operation, input, seed, locale }) =>
      host.call(bundle.manifest.id, operation, input, { seed, locale }),
    );

  return { ...plugin, checkMigrations, goldenFailures };
}

export function writeSnapshots({
  directory,
  manifest: { id, version },
  snapshots,
  result: { failures, migrated },
  goldenFailures,
}: {
  directory: string;
  manifest: { id: string; version: string };
  snapshots: readonly CharacterSnapshot[];
  result: MigrationResult;
  goldenFailures: readonly string[];
}): string {
  const problems = [...goldenFailures, ...failures];
  if (problems.length > 0) {
    throw new Refusal(`${id} ${version} failed:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  }
  const folder = join(directory, 'migrations', 'fixtures', version);
  if (snapshots.length === 0) {
    throw new Refusal(`${id} ${version} has no character snapshots. Put at least one finished character into ${folder}.`);
  }
  const existing = new Set(snapshots.filter((snapshot) => snapshot.version === version).map(({ name }) => name));
  const earlier = migrated.filter((snapshot) => snapshot.version !== version);
  const previous = earlier.at(-1)?.version;
  const missing = earlier.filter((snapshot) => snapshot.version === previous && !existing.has(snapshot.name));
  if (missing.length === 0) {
    return `${id} ${version}: all ${existing.size} snapshots are in ${folder} already`;
  }
  mkdirSync(folder, { recursive: true });
  for (const { name, migrated: character } of missing) {
    writeFileSync(join(folder, `${name}.json`), `${JSON.stringify(character, null, 2)}\n`, { flag: 'wx' });
  }
  return `${id} ${version}: ${missing.length} snapshots written to ${folder}`;
}
