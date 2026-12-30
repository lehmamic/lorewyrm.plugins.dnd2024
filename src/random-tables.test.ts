import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ContentPack, Entry, RollTable } from '@lorewyrm/plugin-api';
import { rollTableErrors, unknownRollTableEntries } from '@lorewyrm/plugin-api';

import { type Row, tablesOf } from './test/book-tables';

const srdPack = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'dist/compendium/dnd-2024-srd/pack.json'), 'utf8'),
) as ContentPack;
const entries = srdPack.entries;
const known = new Set<string>(entries.map(({ id }) => id));
const byId = new Map<string, Entry>(entries.map((entry) => [entry.id, entry]));
const tables = entries.filter(({ type }) => type === 'table');

type Locale = 'en' | 'de';
const locales = ['en', 'de'] as const;

const tableId = (slug: string) => `dnd-2024:table:${slug}`;
const link = /\[([^\]]*)\]\(entry:(dnd-2024:table:[a-z0-9-]+)\)/g;
const anyLink = /\[([^\]]*)\]\([^)]*\)/g;
const plain = (cell: string) => cell.replace(anyLink, '$1').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
const totalsOf = (cell: string) => {
  const [min = 0, max = min] = cell.split('–').map((total) => (total === '00' ? 100 : Number(total)));
  return { min, max };
};
const rangeOf = (when: RollTable['rows'][number]['when']) =>
  typeof when === 'number' ? { min: when, max: when } : when;
const isRange = (cell: string) => /^\d+(–\d+)?$/.test(plain(cell));

const bookTexts = (locale: Locale) =>
  (srdPack.books ?? []).flatMap(({ chapters }) =>
    chapters.flatMap(({ sections }) => sections.map(({ text }) => text[locale] ?? '')),
  );
const textsOf = (locale: Locale) => [
  ...bookTexts(locale),
  ...entries.flatMap(({ description }) => description?.[locale] ?? []),
];

type Printed = { id: string; rows: { total: { min: number; max: number }; outcome: string }[] };

const isStandardLanguages = (head: Row) => /^(Language|Sprache)$/.test(plain(head[1] ?? ''));
const hasDie = (cell: string) => /^1[dW]\d+( \(.+\))?$/.test(plain(cell));
const linkedId = (cell: string) => [...cell.matchAll(link)][0]?.[2] ?? '';

function printedOf(locale: Locale): { printed: Printed[]; unlinked: string[] } {
  const printed = new Map<string, Printed>();
  const unlinked: string[] = [];
  const add = (cell: string, rows: Printed['rows']) => {
    const id = linkedId(cell);
    if (!id) unlinked.push(plain(cell));
    else printed.set(id, { id, rows });
  };
  for (const { head, body } of textsOf(locale).flatMap((text) => tablesOf('', text))) {
    if (/^(Familiarity|Vertrautheit)$/.test(plain(head[0] ?? ''))) {
      for (const [familiarity = '', ...cells] of body) {
        if (cells.filter(isRange).length < 2) continue;
        const rows = cells.flatMap((cell, column) =>
          isRange(cell) ? [{ total: totalsOf(cell), outcome: plain(head[column + 1]!) }] : [],
        );
        add(familiarity, rows);
      }
      continue;
    }
    if (!hasDie(head[0] ?? '') || isStandardLanguages(head)) continue;
    const dice = head.flatMap((cell, column) => (hasDie(cell) ? [column] : []));
    const width = dice[1] ?? head.length;
    const isHalved = width > 1 && plain(head[1]!) === plain(head[width + 1] ?? '');
    const columns = isHalved ? [0] : dice;
    for (const column of columns) {
      const outcomeAt = dice[column + 1] === column + 1 ? dice.length : column + 1;
      const isNamedBead = /^(Bead|Perle)$/.test(plain(head[outcomeAt] ?? ''));
      const outcomeOf = (row: Row, offset: number) =>
        (isNamedBead ? [outcomeAt, outcomeAt + 1] : [outcomeAt]).map((at) => plain(row[at + offset]!)).join(': ');
      const rows = (isHalved ? [0, width] : [0]).flatMap((offset) =>
        body
          .filter((row) => isRange(row[column + offset] ?? ''))
          .map((row) => ({
            total: totalsOf(plain(row[column + offset]!)),
            outcome: outcomeOf(row, offset),
          })),
      );
      add(head[column]!, rows);
    }
  }
  return { printed: [...printed.values()], unlinked };
}

const book = { en: printedOf('en'), de: printedOf('de') };

const namesDifferently: Readonly<Record<string, string>> = {
  'Riding Horse with a Riding Saddle': 'Riding Horse + Riding Saddle',
  '4 Potions of Healing': '4 Potion of Healing',
  '2 Mastiffs': '2 Mastiff',
  'Portable Ram': 'Ram, Portable',
  'Veteran Warrior': 'Warrior Veteran',
  Veteranenkrieger: 'Kriegerveteran',
  Halblingisch: 'Halbling',
  Orkisch: 'Ork',
  'Reitpferd mit Sattel': 'Reitpferd + Reitsattel',
  '2 Doggen': '2 Dogge',
  '4 Heiltränke': '4 Heiltrank',
  'Tragbarer Rammbock': 'Rammbock (tragbar)',
};

const variantOf = (name: string) => /\((.+)\)$/.exec(name)?.[1] ?? name;

function outcomesOf(id: string, locale: Locale) {
  return byId.get(id)!.rollTable!.rows.map(({ when, results }) => ({
    total: rangeOf(when),
    outcome: results
      .map((result) => {
        if ('text' in result) return plain(result.text[locale] ?? '');
        if (!('entry' in result)) return '';
        const name = byId.get(result.entry)!.name[locale]!;
        return result.count ? `${result.count} ${name}` : name;
      })
      .join(' + '),
    isEntry: results.every((result) => 'entry' in result),
  }));
}

const matches = (printed: string, { outcome, isEntry }: { outcome: string; isEntry: boolean }) => {
  if (!isEntry) return printed === outcome;
  const expected = namesDifferently[printed] ?? printed;
  return [outcome, variantOf(outcome)].some((name) => name.toLowerCase() === expected.toLowerCase());
};

const sizeOf = ({ min, max }: { min: number; max: number }) => max - min + 1;
const weighted = (rows: readonly { total: { min: number; max: number }; outcome: string }[]) =>
  rows.map(({ total, outcome }) => `${outcome}: ${sizeOf(total)}`).sort();

const misprintedInGerman = tableId('deck-of-many-things-13-cards');
const sortedInGerman = new Set(
  [
    'ammunition-of-slaying',
    'armor-of-resistance',
    'candle-of-invocation',
    'deck-of-illusions',
    'deck-of-many-things-22-cards',
    'manual-of-golems',
    'necklace-of-prayer-beads',
    'potion-of-resistance',
    'quaals-feather-token',
    'reincarnate',
    'ring-of-resistance',
  ].map(tableId),
);
const placed = (rows: readonly { total: { min: number; max: number }; outcome: string }[]) =>
  rows.map(({ total, outcome }) => `${total.min}–${total.max}: ${outcome}`).sort();

describe('the random tables of the SRD', () => {
  it('cover their dice exactly once and lead only to what there is', () => {
    expect(tables).toHaveLength(36);
    expect(rollTableErrors(entries)).toEqual([]);
    expect(unknownRollTableEntries(entries, known)).toEqual([]);
  });

  const glass = (rows: RollTable['rows']): Entry => ({
    id: tableId('glass'),
    type: 'table',
    name: { en: 'Glass' },
    rollTable: { dice: '1d4', rows },
  });
  const shard = [{ text: { en: 'A shard' } }];

  it.each([
    ['a gap', [{ when: 1, results: shard }, { when: { min: 3, max: 4 }, results: shard }]],
    ['an overlap', [{ when: { min: 1, max: 3 }, results: shard }, { when: { min: 3, max: 4 }, results: shard }]],
  ])('would report %s', (_, rows) => {
    expect(rollTableErrors([glass(rows)])).not.toEqual([]);
  });

  it('would report an unknown entry', () => {
    const lost = glass([{ when: { min: 1, max: 4 }, results: [{ entry: 'dnd-2024:item:glass' }] }]);

    expect(unknownRollTableEntries([lost], known)).toEqual([{ table: lost.id, entry: 'dnd-2024:item:glass' }]);
  });

  it.each(locales)('have a name and rows without Markdown in %s', (locale) => {
    const texts = tables.flatMap(({ rollTable }) =>
      rollTable!.rows.flatMap(({ results }) => results.flatMap((result) => ('text' in result ? [result.text[locale]] : []))),
    );

    expect(tables.filter(({ name }) => !name[locale]).map(({ id }) => id)).toEqual([]);
    expect(texts.filter((text) => !text || /[*_`|]|\]\(/.test(text))).toEqual([]);
  });

  it('are the entries of the type table', () => {
    expect(entries.filter(({ rollTable }) => rollTable).map(({ id }) => id)).toEqual(tables.map(({ id }) => id));
  });

  it.each(locales)('are every printed table that is rolled, linked at its die, in %s', (locale) => {
    expect(book[locale].unlinked).toEqual([]);
    expect(book[locale].printed.map(({ id }) => id).sort()).toEqual(tables.map(({ id }) => id).sort());
  });

  it.each(locales)('are all linked in the book in %s', (locale) => {
    const linked = new Set(bookTexts(locale).flatMap((text) => [...text.matchAll(link)].map(([, , id]) => id)));

    expect(tables.filter(({ id }) => !linked.has(id)).map(({ id }) => id)).toEqual([]);
  });

  it('hold the rows as the English SRD prints them', () => {
    const differing = book.en.printed.flatMap(({ id, rows }) => {
      const outcomes = outcomesOf(id, 'en').sort((a, b) => a.total.min - b.total.min);
      const printed = [...rows].sort((a, b) => a.total.min - b.total.min);
      if (printed.length !== outcomes.length) return [`${id}: ${printed.length} rows are printed`];
      return printed.flatMap(({ total, outcome }, index) => {
        const row = outcomes[index]!;
        const same = total.min === row.total.min && total.max === row.total.max && matches(outcome, row);
        return same ? [] : [`${id}: ${total.min}–${total.max} ${outcome}`];
      });
    });

    expect(differing).toEqual([]);
  });

  it('hold the rows of the German SRD, at the same totals unless it sorts them in German', () => {
    const differing = book.de.printed.flatMap(({ id, rows }) => {
      const outcomes = outcomesOf(id, 'de');
      const printed = rows.map(({ total, outcome }) => {
        const row = outcomes.find((candidate) => matches(outcome, candidate));
        return { total, outcome: row?.outcome ?? outcome };
      });
      const compared = (all: typeof printed) => {
        if (id === misprintedInGerman) return all.map(({ outcome }) => outcome).sort();
        return sortedInGerman.has(id) ? weighted(all) : placed(all);
      };
      const [expected, actual] = [compared(printed), compared(outcomes)];
      return JSON.stringify(expected) === JSON.stringify(actual) ? [] : [{ id, expected, actual }];
    });

    expect(differing).toEqual([]);
  });

  it('name the item or spell whose text links them', () => {
    const owned = tables.map(({ id, data }) => [id, (data?.['magicItem'] ?? data?.['spell']) as string | undefined]);
    const linking = tables.map(({ id }) => {
      const owner = entries.find(
        (entry) => !entry.unlisted && locales.every((locale) => entry.description?.[locale]?.includes(`](entry:${id})`)),
      );
      return [id, owner?.id];
    });

    expect(owned).toEqual(linking);
  });
});
