import type { PluginManifest } from '@lorewyrm/plugin-api';

import { Refusal } from './command.ts';
import { isInstalled, parseHostState, type HostState } from './decisions.ts';

const production = 'https://lorewyrm.lehmamic.ch';
const timeoutMs = 20_000;

export async function readHostState(apiUrl = process.env.LOREWYRM_API_URL || production): Promise<HostState> {
  let response: Response;
  let body: string;
  try {
    response = await fetch(new URL('/api/plugin-host', apiUrl), { signal: AbortSignal.timeout(timeoutMs) });
    body = await response.text();
  } catch {
    throw new Refusal('/api/plugin-host could not be reached.');
  }
  if (!response.ok) {
    throw new Refusal(`/api/plugin-host answered ${response.status}.`);
  }
  let answer: unknown;
  try {
    answer = JSON.parse(body);
  } catch {
    throw new Refusal('The answer of /api/plugin-host is no JSON.');
  }
  return parseHostState(answer);
}

export async function waitUntilInstalled({
  manifest,
  read,
  pause,
  tries,
}: {
  manifest: PluginManifest;
  read: () => Promise<HostState>;
  pause: () => Promise<unknown>;
  tries: number;
}): Promise<void> {
  let problem = `The server does not list ${manifest.id} ${manifest.version}.`;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      if (isInstalled({ manifest, host: await read() })) {
        return;
      }
    } catch (error) {
      if (!(error instanceof Refusal)) {
        throw error;
      }
      problem = error.message;
    }
    if (attempt < tries) {
      await pause();
    }
  }
  throw new Refusal(problem);
}
