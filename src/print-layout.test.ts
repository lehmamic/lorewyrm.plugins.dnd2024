import { describe, expect, it } from 'vitest';

import type { PrintBlock, PrintField, PrintPart } from '@lorewyrm/plugin-api';
import { readPluginDirectory } from '@lorewyrm/plugin-api/testing';

import { deriveStats } from './stats';
import { armored } from './test/armored';
import { testHost, wizard } from './test/characters';

const { bundle } = readPluginDirectory(`${import.meta.dirname}/..`);
const { pack } = bundle;
const { pages } = pack.sheet!.print!;
const blocks = pages.flatMap((page) => page.blocks);
const parts = blocks.flatMap((block) => block.parts);
const fields = parts.flatMap((part) => part.fields ?? []);

const host = testHost();
const stats = deriveStats(
  wizard({
    values: { str: 8, dex: 12, con: 13, int: 17, wis: 15, cha: 10, experience: 0, heroicInspiration: 1 },
    choices: { 'dnd-2024:species:human#size': { options: ['small'] } },
    entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:species:human' }, { id: 'dnd-2024:background:sage' }],
  }),
  host,
);

const armoredStats = deriveStats(armored({ classId: 'monk', abilities: { str: 8 }, wear: ['plate'] }), host);

const playValues = ['level', 'experience', 'heroicInspiration', 'copper', 'silver', 'electrum', 'gold', 'platinum'];
const pactValues = ['resources.pactSlots', 'values.pactSlotLevel'];

const sheetFields = pack.sheet!.sections.flatMap((section) => section.fields);
const entryTypes = new Set(pack.entries.map(({ type }) => type));

function isKnown(bind: string): boolean {
  const [, scope, key = ''] = /^([a-zA-Z]+)[.:](.+)$/.exec(bind) ?? [undefined, bind];
  switch (scope) {
    case 'name':
      return true;
    case 'values':
      return key in stats.values || playValues.includes(key);
    case 'texts':
      return key in stats.texts! || key in armoredStats.texts!;
    case 'resources':
      return /^spellSlots\.level[1-9]$/.test(key) || key in stats.resources!;
    case 'entries':
      return entryTypes.has(key);
    case 'data':
      return sheetFields.some((field) => field.bind === bind);
    default:
      return false;
  }
}

const overlaps = (one: PrintBlock, other: PrintBlock) =>
  one.x < other.x + other.width &&
  other.x < one.x + one.width &&
  one.y < other.y + other.height &&
  other.y < one.y + one.height;

describe('the print layout', () => {
  it('has the two pages of the original sheet', () => {
    expect(pages.map(({ width, height }) => [width, height])).toEqual([
      [603, 774],
      [603, 774],
    ]);
  });

  it('binds only to values the plugin or the character has', () => {
    const binds = [...parts, ...fields].flatMap(({ bind }: PrintPart | PrintField) => bind ?? []);

    expect(binds.filter((bind) => !isKnown(bind) && !pactValues.includes(bind))).toEqual([]);
  });

  it('prints every hint that the sheet shows only when it applies', () => {
    const hints = sheetFields.flatMap(({ bind, hideEmpty }) => (hideEmpty && bind?.startsWith('texts.') ? [bind] : []));
    const printed = fields.map(({ bind }) => bind);

    expect(hints).toContain('texts.inactiveFeatures');
    expect(hints.filter((hint) => !printed.includes(hint))).toEqual([]);
  });

  it('names only rolls and entries that exist', () => {
    const rolls = parts.flatMap((part) => part.rolls ?? []);
    const ofSheet = sheetFields.flatMap((field) => field.rolls ?? []);
    const ids = new Set(pack.entries.map(({ id }) => id));

    expect([...rolls].sort()).toEqual([...ofSheet].sort());
    expect(fields.flatMap(({ entry }) => entry ?? []).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('has no overlapping blocks, except the level that the original puts over the name', () => {
    const pairs = pages.flatMap((page) =>
      page.blocks.flatMap((block, index) =>
        page.blocks
          .slice(index + 1)
          .filter((other) => overlaps(block, other))
          .map((other) => `${block.id} and ${other.id}`),
      ),
    );

    expect(pairs).toEqual(['identity and level']);
  });

  it('is labelled in English and German', () => {
    const labels = [...blocks, ...parts, ...fields].flatMap(({ label }) => (label ? [label] : []));

    expect(labels.filter(({ en, de }) => !en || !de)).toEqual([]);
  });
});
