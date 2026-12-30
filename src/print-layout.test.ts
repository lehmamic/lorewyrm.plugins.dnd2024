import { describe, expect, it } from 'vitest';

import type { PrintBlock, PrintField, PrintPart } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { isKnownBind, knownEntries } from './test/known';
import { pack, packEntries } from './test/pack';

const { pages } = pack.sheet!.print!;
const blocks = pages.flatMap((page) => page.blocks);
const parts = blocks.flatMap((block) => block.parts);
const fields = parts.flatMap((part) => part.fields ?? []);

const sheetFields = pack.sheet!.sections.flatMap((section) => section.fields);
const entryTypes = new Set(packEntries.map(({ type }) => type));

function isKnown(bind: string): boolean {
  const [scope, type = ''] = bind.split(':');
  return scope === 'entries' ? entryTypes.has(type) : isKnownBind(bind);
}

const printedElsewhere = [
  'texts.classLevels',
  'texts.spellcastingClasses',
  ...['int', 'wis', 'cha'].flatMap((ability) => [
    `texts.spellcastingClasses.${ability}`,
    `texts.spellcastingModifier.${ability}`,
  ]),
  'texts.backgroundScores',
  'texts.backgroundFeat',
  'texts.backgroundSkills',
  'texts.backgroundTools',
];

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
    const pools = parts.flatMap(({ pool }) => (pool ? [pool.bind, pool.position] : []));

    expect([...binds, ...pools].filter((bind) => !isKnown(bind))).toEqual([]);
  });

  it('prints every hint that the sheet shows only when it applies', () => {
    const hints = sheetFields.flatMap(({ bind, hideEmpty }) => (hideEmpty && bind?.startsWith('texts.') ? [bind] : []));
    const printed = fields.map(({ bind }) => bind);

    expect(hints).toContain('texts.inactiveFeatures');
    const isPrinted = (hint: string) => printed.includes(hint) || printed.includes(hint.replace('texts.', 'values.'));

    expect(hints.filter((hint) => !isPrinted(hint))).toEqual(printedElsewhere);
  });

  it.each([
    ['a new character', fighter()],
    [
      'a character that picked Common',
      fighter({
        entries: [{ id: 'dnd-2024:class:rogue' }],
        choices: { 'dnd-2024:feature:rogue-thieves-cant#language': { entries: ['dnd-2024:language:common'] } },
      }),
    ],
  ])('prints Common once for %s', (_, character) => {
    const printed = parts.filter(({ bind }) => bind === 'entries:language');
    const languages = deriveStats(character, testHost())
      .entries!.map(({ id }) => id)
      .filter((id) => id.startsWith('dnd-2024:language:'));

    expect(printed.map(({ prefix }) => prefix)).toEqual([undefined]);
    expect(languages.filter((id) => id === 'dnd-2024:language:common')).toEqual([languages[0]]);
  });

  it('prints every feature, species trait, and feat once with its short text', () => {
    const typesWithTexts = ['feature', 'feat'];
    const described = parts.filter(({ bind }) => typesWithTexts.some((type) => bind === `entries:${type}`));
    const printedIn = ({ id, roles }: (typeof knownEntries)[number]) =>
      described.filter(
        (part) =>
          part.bind === `entries:${id.split(':')[1]}` &&
          (!part.roles || part.roles.some((role) => roles?.includes(role))) &&
          !(part.exceptRoles && roles?.every((role) => part.exceptRoles!.includes(role))),
      );
    const owned = knownEntries.filter(({ id }) => typesWithTexts.includes(id.split(':')[1]!));

    expect(owned.map(({ roles }) => roles?.join())).toContain('species-trait');
    expect(owned.filter((entry) => printedIn(entry).length !== 1)).toEqual([]);
    expect(described.filter(({ summaries }) => !summaries)).toEqual([]);
  });

  it('prints the weapon masteries in the block of the weapons', () => {
    const withMasteries = blocks.filter(({ parts: inBlock }) =>
      inBlock.some((part) => part.fields?.some(({ bind }) => bind === 'texts.weaponMasteries')),
    );

    expect(withMasteries.map(({ parts: inBlock }) => inBlock[0]!.kind)).toEqual(['attacks']);
  });

  it('names only rolls and entries that exist', () => {
    const rolls = parts.flatMap((part) => part.rolls ?? []);
    const ofSheet = sheetFields.flatMap((field) => field.rolls ?? []);
    const ids = new Set(packEntries.map(({ id }) => id));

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
