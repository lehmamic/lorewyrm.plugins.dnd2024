import type { PluginManifest } from '@lorewyrm/plugin-api';

import { Refusal } from './command.ts';

export type Version = readonly [major: number, minor: number, patch: number];

export type HostState = {
  apiVersions: readonly string[];
  plugins: readonly { systemId: string; version: string }[];
};

export type Verdict = { kind: 'ok' } | { kind: 'refused'; reason: string };

export type UploadReport = { lines: readonly string[]; hidden: number; isComplete: boolean };

export function parseVersion(text: string): Version | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function requireReleaseVersion({ id, version }: PluginManifest): Version {
  const parsed = parseVersion(version);
  if (!parsed) {
    throw new Refusal(`${id} ${version} is no release version (x.y.z).`);
  }
  return parsed;
}

function compareVersions(left: Version, right: Version): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function parseApiVersion(text: string): { major: number; minor: number } | null {
  const match = /^(\d+)\.(\d+)$/.exec(text);
  return match ? { major: Number(match[1]), minor: Number(match[2]) } : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isHostPlugin(value: unknown): value is HostState['plugins'][number] {
  return isRecord(value) && isString(value.systemId) && isString(value.version);
}

export function parseHostState(answer: unknown): HostState {
  if (isRecord(answer)) {
    const { apiVersions, plugins } = answer;
    if (Array.isArray(apiVersions) && apiVersions.every(isString) && Array.isArray(plugins) && plugins.every(isHostPlugin)) {
      return { apiVersions, plugins };
    }
  }
  throw new Refusal('The answer of /api/plugin-host has an unexpected shape.');
}

export function checkCompatibility({ manifest, host }: { manifest: PluginManifest; host: HostState }): Verdict {
  const version = parseVersion(manifest.version);
  if (!version) {
    return { kind: 'refused', reason: `${manifest.id} ${manifest.version} is no release version (x.y.z).` };
  }
  const needed = parseApiVersion(manifest.api);
  const offered = host.apiVersions.map(parseApiVersion).filter((api) => api !== null);
  const isAccepted = offered.some(
    (api) => needed !== null && api.major === needed.major && api.minor >= needed.minor,
  );
  if (!isAccepted) {
    const found = offered.map(({ major, minor }) => `${major}.${minor}`).join(', ') || 'none';
    return {
      kind: 'refused',
      reason: `${manifest.id} ${manifest.version} needs the plugin API ${manifest.api}, the server has ${found}.`,
    };
  }
  const [highest] = host.plugins
    .filter((plugin) => plugin.systemId === manifest.id)
    .map((plugin) => parseVersion(plugin.version))
    .filter((installed) => installed !== null)
    .sort((left, right) => compareVersions(right, left));
  if (highest && compareVersions(highest, version) > 0) {
    return {
      kind: 'refused',
      reason: `${manifest.id} ${highest.join('.')} is installed, which is higher than ${manifest.version} of the manifest. Raise the version.`,
    };
  }
  return { kind: 'ok' };
}

export function isInstalled({ manifest, host }: { manifest: PluginManifest; host: HostState }): boolean {
  return host.plugins.some((plugin) => plugin.systemId === manifest.id && plugin.version === manifest.version);
}

type PackageStatus = 'imported' | 'updated' | 'unchanged';

type Fact =
  | { kind: 'package'; id: string; version: string; status: PackageStatus }
  | { kind: 'trial'; subject: 'characters' | 'statblocks'; failed: number }
  | { kind: 'dry-run' }
  | { kind: 'other' };

type ReportLine = { text: string; fact: Fact };

const other: Fact = { kind: 'other' };
const versionForm = String.raw`(\d+\.\d+\.\d+)`;
const statusForm = '(imported|updated|unchanged)';
const guidForm = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';

function reportLineParser(
  { id }: PluginManifest,
  goldenCases: readonly string[],
): (line: string) => ReportLine | null {
  const longestFirst = [...goldenCases].sort((left, right) => right.length - left.length);
  const packId = `${id}-srd`;
  const forms: readonly [RegExp, (groups: string[]) => ReportLine][] = [
    [
      /^(Checking|Uploading) (\d+\.\d) MB on \S+ …$/,
      ([action, size]) => ({ text: `${action} ${size} MB`, fact: other }),
    ],
    [
      new RegExp(`^plugin ${id} ${versionForm}: ${statusForm} \\((\\d+) golden cases passed\\)$`),
      ([version, status, cases]) => ({
        text: `plugin ${id} ${version}: ${status} (${cases} golden cases passed)`,
        fact: { kind: 'package', id, version: version!, status: status as PackageStatus },
      }),
    ],
    [
      new RegExp(
        `^- content pack ${packId} ${versionForm}: ${statusForm} \\((\\d+) added, (\\d+) changed, (\\d+) unchanged, (\\d+) removed(?:; book sections: (\\d+) changed, (\\d+) removed)?\\)$`,
      ),
      ([version, status, added, changed, unchanged, removed, sectionsChanged, sectionsRemoved]) => {
        const sections = sectionsChanged ? `; book sections: ${sectionsChanged} changed, ${sectionsRemoved} removed` : '';
        return {
          text: `- content pack ${packId} ${version}: ${status} (${added} added, ${changed} changed, ${unchanged} unchanged, ${removed} removed${sections})`,
          fact: { kind: 'package', id: packId, version: version!, status: status as PackageStatus },
        };
      },
    ],
    [
      /^Trial migration of what the server stores:$/,
      () => ({ text: 'Trial migration of what the server stores:', fact: other }),
    ],
    [
      /^  Characters: (\d+) ok, (\d+) failed, (\d+) waiting for a book$/,
      ([ok, failed, waiting]) => ({
        text: `  Characters: ${ok} ok, ${failed} failed, ${waiting} waiting for a book`,
        fact: { kind: 'trial', subject: 'characters', failed: Number(failed) },
      }),
    ],
    [
      /^  Stat blocks: (\d+) ok, (\d+) failed$/,
      ([ok, failed]) => ({
        text: `  Stat blocks: ${ok} ok, ${failed} failed`,
        fact: { kind: 'trial', subject: 'statblocks', failed: Number(failed) },
      }),
    ],
    [
      new RegExp(`^  - Failed (character|stat block) ${guidForm} \\(state version (\\d+(?:\\.\\d+){0,2})\\):(?: .*)?$`),
      ([kind, guid, stateVersion]) => ({ text: `  - Failed ${kind} ${guid} (state version ${stateVersion})`, fact: other }),
    ],
    [/^Dry run: nothing was written\.$/, () => ({ text: 'Dry run: nothing was written.', fact: { kind: 'dry-run' } })],
    [
      /^(?:The upload failed|The gateway stopped waiting) \((\d{3})\)/,
      ([status]) => ({ text: `The upload failed (${status}).`, fact: other }),
    ],
    [
      /^(?:The server did not accept the sign-in|Only accounts with the realm role .*) \((401|403)\)\.$/,
      ([status]) => ({ text: `The upload failed (${status}).`, fact: other }),
    ],
    [
      /^Keycloak (?:rejected the token request|is not reachable at \S+) \((\d{3})\)\.$/,
      ([status]) => ({ text: `The sign-in failed (${status}).`, fact: other }),
    ],
    [
      /^The account has no realm role .+ in \S+\.$/,
      () => ({ text: 'The account of the sign-in has no upload role.', fact: other }),
    ],
    [
      /^The connection to Keycloak at \S+ failed \(.*\)\.$/,
      () => ({ text: 'The connection to the sign-in server failed.', fact: other }),
    ],
    [
      /^The connection to \S+ failed \(.*\)\.(?: .*)?$/,
      () => ({ text: 'The connection to the server failed.', fact: other }),
    ],
    [
      /^LOREWYRM_PUBLISHER_SECRET is not set, and nobody can sign in with a browser in CI\.$/,
      () => ({ text: 'LOREWYRM_PUBLISHER_SECRET is not set.', fact: other }),
    ],
  ];
  return (line) => {
    const failedCase = longestFirst.find((name) => line.startsWith(`- golden.json: ${name}: expected `));
    if (failedCase !== undefined) {
      return { text: `- golden.json: ${failedCase}`, fact: other };
    }
    for (const [form, rebuild] of forms) {
      const match = form.exec(line);
      if (match) {
        return rebuild(match.slice(1));
      }
    }
    return null;
  };
}

export function reportUpload({
  output,
  manifest,
  goldenCases,
  isDryRun,
}: {
  output: string;
  manifest: PluginManifest;
  goldenCases: readonly string[];
  isDryRun: boolean;
}): UploadReport {
  const written = output.split(/\r?\n/).filter((line) => line.trim() !== '');
  const known = written.map(reportLineParser(manifest, goldenCases)).filter((line) => line !== null);
  const facts = known.map(({ fact }) => fact);
  const released = (id: string) =>
    facts.find((fact) => fact.kind === 'package' && fact.id === id && fact.version === manifest.version);
  const plugin = released(manifest.id);
  const trials = facts.filter((fact) => fact.kind === 'trial');
  const hasTrial = ['characters', 'statblocks'].every((subject) => trials.some((trial) => trial.subject === subject));
  const isUnchanged = plugin?.kind === 'package' && plugin.status === 'unchanged';
  const hasFailure = trials.some((trial) => trial.failed > 0) || written.some((line) => /^\s*- Failed /.test(line));
  return {
    lines: known.map(({ text }) => text),
    hidden: written.length - known.length,
    isComplete:
      plugin !== undefined &&
      released(`${manifest.id}-srd`) !== undefined &&
      facts.some((fact) => fact.kind === 'dry-run') === isDryRun &&
      (!isDryRun || isUnchanged || hasTrial) &&
      !hasFailure,
  };
}
