import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenCase, PluginManifest } from '@lorewyrm/plugin-api';

export const root = join(import.meta.dirname, '../..');

export class Refusal extends Error {}

export function readManifest(): PluginManifest {
  return JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')) as PluginManifest;
}

export function readGoldenCaseNames(): string[] {
  const cases = JSON.parse(readFileSync(join(root, 'golden.json'), 'utf8')) as GoldenCase[];
  return cases.map(({ name }) => name);
}

export async function runCommand(command: () => void | Promise<void>): Promise<void> {
  try {
    await command();
  } catch (error) {
    console.error(error instanceof Refusal ? error.message : `Unexpected error (${errorName(error)}).`);
    process.exitCode = 1;
  }
}

function errorName(error: unknown): string {
  if (!(error instanceof Error)) {
    return typeof error;
  }
  return 'code' in error && typeof error.code === 'string' ? error.code : error.name;
}
