import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, InventoryItem } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { packEntries } from './test/pack';

const item = (slug: string) => `dnd-2024:item:${slug}`;
const packs = packEntries.filter(({ id }) => id.endsWith('-pack'));

const numbers = {
  en: {},
  de: { zwei: 2, drei: 3, vier: 4, fünf: 5, sieben: 7, acht: 8, neun: 9, zehn: 10 },
} as Record<'en' | 'de', Record<string, number>>;

const wordings: Record<'en' | 'de', Record<string, string>> = {
  en: {
    'Hooded Lantern': 'Lantern, Hooded',
    'Bullseye Lantern': 'Lantern, Bullseye',
    'Fine Clothes': 'Clothes, Fine',
    'Map or Scroll Cases': 'Case, Map or Scroll',
  },
  de: {
    'Karten- oder Schriftrollenbehälter': 'Behälter (Karte oder Schriftrolle)',
    'feine Kleidung': 'Kleidung, fein',
    Tagesrationen: 'Rationen',
  },
};

function stem(name: string): string {
  return name
    .toLowerCase()
    .split(' ')
    .map((word) => word.replace(/[ens]+(?=\)?$)/, ''))
    .join(' ');
}

function entryNamed(name: string, locale: 'en' | 'de'): string {
  const wanted = stem(wordings[locale][name] ?? name);
  const found = packEntries.filter(({ id, name }) => id.startsWith('dnd-2024:item:') && stem(name[locale]!) === wanted);
  expect(found, `${locale}: ${name}`).toHaveLength(1);
  return found[0]!.id;
}

function listInBook(pack: Entry, locale: 'en' | 'de') {
  const chapter = readFileSync(`${import.meta.dirname}/../srd/book/${locale}/07-equipment.md`, 'utf8');
  const heading = chapter.split('\n').findIndex((line) => line.startsWith(`#### ${pack.name[locale]} (`));
  const list = chapter.split('\n')[heading + 2]!.split(': ')[1]!.replace(/\.$/, '');
  return list.split(locale === 'en' ? /,\s(?:and\s)?|\sand\s/ : /,\s|\sund\s/).map((part) => {
    const [first, ...rest] = part.split(/\s/);
    const count = numbers[locale][first!] ?? (/^\d+$/.test(first!) ? Number(first) : undefined);
    const words = (count ? rest.join(' ') : part).replace(/^(flasks of|days of|sheets of|Flaschen|Bögen) /, '');
    return { entry: entryNamed(words, locale), quantity: count ?? 1 };
  });
}

const byEntry = (parts: { entry: string; quantity: number }[]) =>
  parts.toSorted((a, b) => a.entry.localeCompare(b.entry));

describe('the equipment packs of the SRD', () => {
  it.each(['en', 'de'] as const)('hold what the book in %s lists', (locale) => {
    expect(packs).toHaveLength(7);
    for (const pack of packs) {
      expect(byEntry(pack.contents!), pack.id).toEqual(byEntry(listInBook(pack, locale)));
    }
  });
});

describe('the starting inventory', () => {
  const kit: Entry = {
    id: item('test-kit'),
    type: 'item',
    name: { en: 'Test Kit' },
    contents: [
      { entry: item('rope'), quantity: 1 },
      { entry: item('torch'), quantity: 10 },
    ],
  };
  const issue: Entry = {
    id: 'dnd-2024:feature:test-issue',
    type: 'feature',
    name: { en: 'Test Issue' },
    grants: [
      { type: 'entry', entry: item('test-kit') },
      { type: 'entry', entry: item('bell') },
      { type: 'entry', entry: item('torch'), quantity: 2 },
    ],
  };
  const owned = (...entries: CharacterDraft['entries']) => fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, ...entries] });
  const rows = (draft: CharacterDraft, extra: Entry[]) =>
    Object.values(deriveStats(draft, testHost({ extra })).inventory!).map((row) => {
      const { entry, quantity } = row as Extract<InventoryItem, { entry: string }>;
      return [entry.split(':')[2], quantity];
    });

  it('holds the parts of a pack instead of the pack, added to what the character has anyway', () => {
    expect(rows(owned({ id: issue.id }), [kit, issue])).toEqual([
      ['rope', 1],
      ['torch', 12],
      ['bell', 1],
    ]);
  });

  it('multiplies the parts by the number of packs', () => {
    expect(rows(owned({ id: kit.id, quantity: 2 }), [kit])).toEqual([
      ['rope', 2],
      ['torch', 20],
    ]);
  });

  it('unpacks one level only', () => {
    const crate: Entry = { ...kit, id: item('test-crate'), contents: [{ entry: kit.id, quantity: 3 }] };

    expect(rows(owned({ id: crate.id }), [kit, crate])).toEqual([['test-kit', 3]]);
  });

  it('keeps a pack with a part that is unknown', () => {
    const broken: Entry = { ...kit, contents: [...kit.contents!, { entry: item('test-missing'), quantity: 1 }] };

    expect(rows(owned({ id: broken.id }), [broken])).toEqual([['test-kit', 1]]);
  });

  it('asks for every part of a pack at once, because the server loads missing entries in rounds', () => {
    const broken: Entry = { ...kit, contents: [{ entry: item('test-missing'), quantity: 1 }, ...kit.contents!] };
    const host = testHost({ extra: [broken] });
    const asked = new Set<string>();
    const entries: typeof host.entries = {
      get: (id) => {
        asked.add(id);
        return host.entries.get(id);
      },
    };

    deriveStats(owned({ id: broken.id }), { ...host, entries });

    expect([...asked]).toEqual(expect.arrayContaining(broken.contents!.map((part) => part.entry)));
  });

  it('gives the fighter the parts of the Dungeoneer’s Pack', () => {
    const draft = fighter({ choices: { 'dnd-2024:class:fighter#equipment': { options: ['b'] } } });
    const found = rows(draft, []);

    expect(found).toContainEqual(['torch', 10]);
    expect(found).toContainEqual(['rations', 10]);
    expect(found.map(([slug]) => slug)).not.toContain('dungeoneers-pack');
  });

  it('leaves a stored inventory as it is', () => {
    const inventory = { held: { entry: item('dungeoneers-pack'), quantity: 1 } };
    const draft = fighter({ play: { inventory } });

    expect(deriveStats(draft, testHost()).inventory).toEqual(inventory);
  });
});

describe('the weapon properties of the SRD', () => {
  it.each(['en', 'de'] as const)('have an entry with a text in %s for every weapon', (locale) => {
    const used = new Set(
      packEntries
        .filter(({ type }) => type === 'weapon')
        .flatMap(({ data }) => (data as { properties?: string[] }).properties ?? []),
    );
    const missing = [...used, 'range'].filter((property) => {
      const entry = packEntries.find(({ id }) => id === `dnd-2024:rule:weapon-property-${property}`);
      return !entry?.name[locale] || !entry.description?.[locale];
    });

    expect(used.size).toBe(9);
    expect(missing).toEqual([]);
  });
});
