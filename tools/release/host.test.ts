import { describe, expect, it } from 'vitest';

import type { PluginManifest } from '@lorewyrm/plugin-api';

import { Refusal } from './command.ts';
import type { HostState } from './decisions.ts';
import { waitUntilInstalled } from './host.ts';

const manifest = { id: 'dnd-2024', version: '2.3.4' } as PluginManifest;
const listed: HostState = { apiVersions: ['1.16'], plugins: [{ systemId: 'dnd-2024', version: '2.3.4' }] };
const missing: HostState = { apiVersions: ['1.16'], plugins: [] };

function wait(...answers: (HostState | Error)[]) {
  let reads = 0;
  const done = waitUntilInstalled({
    manifest,
    read: async () => {
      const answer = answers[reads++]!;
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    },
    pause: async () => {},
    tries: answers.length,
  });
  return { done, reads: () => reads };
}

describe('waitUntilInstalled', () => {
  it('asks again after a missing version and a failed request', async () => {
    const { done, reads } = wait(missing, new Refusal('Not reached.'), listed, missing);

    await done;

    expect(reads()).toBe(3);
  });

  it('gives up after the last try', async () => {
    await expect(wait(missing, missing).done).rejects.toThrow('The server does not list dnd-2024 2.3.4.');
  });
});
