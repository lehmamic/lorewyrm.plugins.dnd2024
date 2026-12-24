import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import type { CharacterDraft } from '@lorewyrm/plugin-api';
import schema from '@lorewyrm/plugin-api/schema/v1.json' with { type: 'json' };
import {
  createFakeHost,
  createTestHostApi,
  readPluginDirectory,
  verifyPluginContract,
  verifyPluginMigrations,
} from '@lorewyrm/plugin-api/testing';

import plugin from './system';
import { packEntries } from './test/pack';

const { bundle, compendium, golden, snapshots } = readPluginDirectory(`${import.meta.dirname}/..`);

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

const migrationOptions: Parameters<typeof verifyPluginMigrations>[2] = {
  compendium,
  call: (operation, input) => host.call(bundle.manifest.id, operation, input),
  schemaErrors: (definition, data) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${definition}`)!;
    return validate(data) ? [] : validate.errors!.map(({ instancePath, message }) => `${instancePath || '/'} ${message}`);
  },
};

const fighter: CharacterDraft = {
  systemId: 'dnd-2024',
  level: 3,
  values: { str: 15, dex: 14, con: 13, int: 10, wis: 10, cha: 8 },
  choices: {},
  entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:armor:scale-mail', as: 'equipped' }],
};

describe('dnd-2024', () => {
  it('passes its golden cases as a built bundle', () => {
    const failures = verifyPluginContract(bundle, golden, (_, { operation, input, seed, locale }) =>
      host.call(bundle.manifest.id, operation, input, { seed, locale }),
    );

    expect(failures).toEqual([]);
  });

  it('migrates the characters of every release', () => {
    expect(verifyPluginMigrations(bundle, snapshots, migrationOptions).failures).toEqual([]);
  });

  it('rejects a character that does not match the schema', () => {
    const [first] = snapshots;
    const broken = { ...first!, character: { ...first!.character, unknown: true } };

    expect(verifyPluginMigrations(bundle, [broken], migrationOptions).failures).toEqual([
      expect.stringContaining('does not match the schema CharacterDraft'),
    ]);
  });

  it('has snapshots of its current version, with every character of the release before', () => {
    const { version } = bundle.manifest;
    const namesOf = (release?: string) =>
      snapshots.filter((snapshot) => snapshot.version === release).map(({ name }) => name);
    const current = namesOf(version);
    const previous = namesOf(snapshots.findLast((snapshot) => snapshot.version !== version)?.version);
    const hint = 'Run: npx lorewyrm plugin release .';

    expect(current, hint).not.toEqual([]);
    expect(
      previous.filter((name) => !current.includes(name)),
      hint,
    ).toEqual([]);
  });

  it('uses only entries of the SRD in the snapshots', () => {
    const known = new Set(packEntries.map(({ id }) => id));
    const current = snapshots.filter(({ version }) => version === bundle.manifest.version);
    const used = JSON.stringify(current).match(/dnd-2024:[a-z-]+:[a-z0-9-]+/g) ?? [];

    expect(used).not.toEqual([]);
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });

  it('derives the stats from the source module', () => {
    const host = createTestHostApi({ entries: packEntries });

    const stats = plugin.deriveStats(fighter, host);

    expect(stats.values).toMatchObject({ armorClass: 16, proficiencyBonus: 2, strModifier: 2 });
    expect(stats.resources).toEqual({
      hitPoints: { max: 25, recharge: 'long-rest' },
      hitDice: { max: 3, recharge: 'long-rest' },
      'deathSaves.successes': { max: 3, recharge: 'short-rest' },
      'deathSaves.failures': { max: 3, recharge: 'short-rest' },
      secondWind: { max: 2, recharge: 'long-rest' },
      actionSurge: { max: 1, recharge: 'short-rest' },
    });
  });

  it('describes the acolyte choices as data, not as text', () => {
    const acolyte = packEntries.find((entry) => entry.id === 'dnd-2024:background:acolyte')!;

    expect(acolyte.choices?.map((choice) => choice.type)).toEqual(['assign', 'pick']);
    expect(acolyte.choices?.[0]).toMatchObject({
      targets: ['int', 'wis', 'cha'],
      patterns: [
        [2, 1],
        [1, 1, 1],
      ],
    });
  });
});
