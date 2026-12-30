import { describe, expect, it } from 'vitest';

import type { PluginManifest } from '@lorewyrm/plugin-api';

import { checkCompatibility, isInstalled, parseHostState, reportUpload, type HostState } from './decisions.ts';

const manifest: PluginManifest = {
  id: 'dnd-2024',
  version: '2.3.4',
  api: '1.16',
  name: { en: 'Invented' },
  languages: ['en'],
  license: 'MIT',
};

const hostWith = (apiVersions: string[], installed: string[] = []): HostState => ({
  apiVersions,
  plugins: installed.map((version) => ({ systemId: 'dnd-2024', version })),
});

describe('checkCompatibility', () => {
  const check = (host: HostState, changes: Partial<PluginManifest> = {}) =>
    checkCompatibility({ manifest: { ...manifest, ...changes }, host });

  it('accepts a host with the same or a higher minor of the same major', () => {
    expect(check(hostWith(['1.16']))).toEqual({ kind: 'ok' });
    expect(check(hostWith(['1.17']))).toEqual({ kind: 'ok' });
    expect(check(hostWith(['2.0', '1.16']))).toEqual({ kind: 'ok' });
  });

  it('refuses a host that is too old or has another major, and names both versions', () => {
    for (const api of ['1.15', '2.16']) {
      expect(check(hostWith([api]))).toEqual({
        kind: 'refused',
        reason: `dnd-2024 2.3.4 needs the plugin API 1.16, the server has ${api}.`,
      });
    }
  });

  it('compares minors as numbers', () => {
    expect(check(hostWith(['1.10']), { api: '1.9' })).toEqual({ kind: 'ok' });
    expect(check(hostWith(['1.9']), { api: '1.10' })).toMatchObject({ kind: 'refused' });
  });

  it('refuses a higher installed version, compared as numbers', () => {
    expect(check(hostWith(['1.16'], ['2.3.3', '2.10.0', '2.4.0']))).toEqual({
      kind: 'refused',
      reason: 'dnd-2024 2.10.0 is installed, which is higher than 2.3.4 of the manifest. Raise the version.',
    });
  });

  it('accepts the same installed version, and ignores prereleases and other systems', () => {
    const host = hostWith(['1.16'], ['2.3.4', '9.0.0-dev.1']);

    expect(check({ ...host, plugins: [...host.plugins, { systemId: 'invented', version: '9.0.0' }] })).toEqual({
      kind: 'ok',
    });
  });

  it('refuses a manifest version that is not x.y.z', () => {
    expect(check(hostWith(['1.16']), { version: '2.3.4-dev.1' })).toEqual({
      kind: 'refused',
      reason: 'dnd-2024 2.3.4-dev.1 is no release version (x.y.z).',
    });
  });
});

describe('parseHostState', () => {
  it('reads the API versions and the plugins', () => {
    const host = parseHostState({ ...hostWith(['1.17'], ['2.3.4']), buildId: 'invented' });

    expect(isInstalled({ manifest, host })).toBe(true);
    expect(isInstalled({ manifest: { ...manifest, version: '2.3.5' }, host })).toBe(false);
  });

  it('refuses another shape without quoting it', () => {
    for (const answer of [null, 'Secret', { apiVersions: [1], plugins: [] }, { apiVersions: [], plugins: [{}] }]) {
      expect(() => parseHostState(answer)).toThrow(/^The answer of \/api\/plugin-host has an unexpected shape\.$/);
    }
  });
});

describe('reportUpload', () => {
  const guid = '01234567-89ab-cdef-0123-456789abcdef';
  const checking = 'Checking 1.2 MB on https://example.test …';
  const plugin = 'plugin dnd-2024 2.3.4: imported (7 golden cases passed)';
  const pack =
    '- content pack dnd-2024-srd 2.3.4: imported (10 added, 0 changed, 0 unchanged, 0 removed; book sections: 0 changed, 0 removed)';
  const trial = (failedCharacters = 0, failedStatblocks = 0) => [
    'Trial migration of what the server stores:',
    `  Characters: 3 ok, ${failedCharacters} failed, 1 waiting for a book`,
    `  Stat blocks: 2 ok, ${failedStatblocks} failed`,
  ];
  const done = 'Dry run: nothing was written.';
  const goldenCases = ['invented roll', 'invented roll: with a bonus (+2)', 'invented refusal'];
  const report = (lines: string[], isDryRun = true) =>
    reportUpload({ output: `${lines.join('\n')}\n`, manifest, goldenCases, isDryRun });

  it('shows a complete dry run without the address', () => {
    expect(report([checking, plugin, pack, ...trial(), done])).toEqual({
      lines: ['Checking 1.2 MB', plugin, pack, ...trial(), done],
      hidden: 0,
      isComplete: true,
    });
  });

  it('accepts a real upload and an unchanged one', () => {
    expect(report([plugin, pack], false).isComplete).toBe(true);
    const unchanged = [plugin, pack].map((line) => line.replace('imported', 'unchanged'));
    expect(report(unchanged, false).isComplete).toBe(true);
    expect(report([...unchanged, done]).isComplete).toBe(true);
  });

  it('tells a dry run from an upload', () => {
    expect(report([plugin, pack, ...trial()]).isComplete).toBe(false);
    expect(report([plugin, pack, ...trial(), done], false).isComplete).toBe(false);
  });

  it('needs the trial migration in a dry run', () => {
    expect(report([plugin, pack, done]).isComplete).toBe(false);
  });

  it('shows a failed migration without its message, and fails', () => {
    const failed = `  - Failed character ${guid} (state version 2.0.0): Secret Name is missing`;
    const result = report([plugin, pack, ...trial(1), failed, done]);

    expect(result.isComplete).toBe(false);
    expect(result.lines).toContain(`  - Failed character ${guid} (state version 2.0.0)`);
    expect(result.lines.join('\n')).not.toContain('Secret');
    expect(report([plugin, pack, ...trial(0, 1), done]).isComplete).toBe(false);
  });

  it('hides a failure of another shape, and fails', () => {
    const result = report([plugin, pack, ...trial(), '  - Failed character Secret Name', done]);

    expect(result).toMatchObject({ hidden: 1, isComplete: false });
    expect(result.lines.join('\n')).not.toContain('Secret');
  });

  it('shows only the status of a rejection', () => {
    const result = report([
      checking,
      'The upload failed (422). The entry Secret Name is invalid.',
      '- secret-entry-id: Secret Name',
      'plugin Secret Name 2.3.4: imported (1 golden cases passed)',
    ]);

    expect(result).toEqual({ lines: ['Checking 1.2 MB', 'The upload failed (422).'], hidden: 2, isComplete: false });
  });

  it('names a failed golden case without its values, and fails', () => {
    const result = report([
      'The upload failed (422). Secret detail.',
      '- golden.json: invented roll: expected {"total":"Secret',
      'Secret continuation"}, got {"total":"Secret"}',
      '- golden.json: invented roll: with a bonus (+2): expected {"total":3}, got the error Secret',
      '- golden.json: invented refusal: expected the error Secret, got {"total":4}',
    ]);

    expect(result).toEqual({
      lines: [
        'The upload failed (422).',
        '- golden.json: invented roll',
        '- golden.json: invented roll: with a bonus (+2)',
        '- golden.json: invented refusal',
      ],
      hidden: 1,
      isComplete: false,
    });
  });

  it('hides golden lines of an unknown case, and other problems of the files', () => {
    const result = report([
      '- golden.json: Secret case: expected 1, got 2',
      '- golden.json: invented roll Secret: expected 1, got 2',
      '- golden.json: invented roll: Secret',
      '- golden.json: /0/seed must be integer (Secret)',
      '- system.js: Secret reason',
      '  - golden.json: invented roll: expected 1, got 2',
    ]);

    expect(result).toEqual({ lines: [], hidden: 6, isComplete: false });
  });

  it.each([
    ['The account has no realm role secret-role or secret-admin in https://secret.test/realm.', 'The account of the sign-in has no upload role.'],
    ['The connection to Keycloak at https://secret.test/realm failed (secret problem).', 'The connection to the sign-in server failed.'],
    ['The connection to https://secret.test failed (secret problem). Secret hint.', 'The connection to the server failed.'],
    [
      'LOREWYRM_PUBLISHER_SECRET is not set, and nobody can sign in with a browser in CI.',
      'LOREWYRM_PUBLISHER_SECRET is not set.',
    ],
  ])('names the cause of "%s" in a fixed text, and fails', (line, text) => {
    expect(report([line])).toEqual({ lines: [text], hidden: 0, isComplete: false });
  });

  it('hides warnings, rule conflicts, and extended ids', () => {
    const result = report([
      plugin,
      pack,
      '  Extends 1 entry of other packs: secret-entry-id',
      '  Warning: other rules than another book in 1 entry:',
      '  - Secret Name (secret-entry-id): a replaces b',
      '    a: https://example.test/secret',
      ...trial(),
      'Warning: Secret Name',
      done,
    ]);

    expect(result).toMatchObject({ hidden: 5, isComplete: true });
    expect(result.lines.join('\n').toLowerCase()).not.toContain('secret');
  });

  it('prints no line that only starts like a known one', () => {
    const result = report([`${plugin} Secret`, `${pack} Secret`, `${done} Secret`, '  Stat blocks: 2 ok, 0 failed Secret']);

    expect(result).toEqual({ lines: [], hidden: 4, isComplete: false });
  });

  it('needs the plugin and the SRD pack in the released version', () => {
    const results = [
      [plugin.replace('2.3.4', '2.3.3'), pack],
      [plugin, pack.replace('2.3.4', '2.3.3')],
      [plugin, pack.replace('dnd-2024-srd', 'invented-pack')],
      [plugin],
      [''],
    ].map((lines) => report(lines, false).isComplete);

    expect(results).toEqual([false, false, false, false, false]);
  });
});
