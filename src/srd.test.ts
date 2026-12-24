import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import names from '../srd/names.json';
import untranslated from '../srd/untranslated.json';
import { pack, packEntries } from './test/pack';

const generated = packEntries.filter((entry) => entry.type !== 'rule');
const ofType = (type: string) => generated.filter((entry) => entry.type === type);
const normalize = (name: string) => name.toLowerCase().replaceAll('’', "'");
const english = (entry: Entry) => normalize((entry.name as { en: string }).en);

const lists: [type: string, list: string[]][] = [
  ['class', names.classes],
  ['subclass', names.subclasses],
  ['species', names.species],
  ['background', names.backgrounds],
  ['feat', names.feats],
  ['spell', names.spells],
  ['weapon', names.weapons],
  ['armor', names.armor],
  ['tool', names.tools],
  ['item', names.items],
  ['language', names.languages],
  ['skill', names.skills],
  ['magic-item', names.magicItems],
];

// Why: 'Ammunition' is a heading above the kinds of ammunition, and Magic Initiate is one entry per spell list.
const notAnEntry: Record<string, string[]> = {
  item: ['Ammunition'],
  feat: ['Magic Initiate'],
};
const missingFromPack: Record<string, string[]> = {
  'magic-item': [
    'Apparatus of the Crab',
    'Armor of Resistance',
    'Crystal Ball',
    'Crystal Ball of Mind Reading',
    'Crystal Ball of Telepathy',
    'Crystal Ball of True Seeing',
  ],
};
const splitEntries: Record<string, string[]> = {
  feat: ['Magic Initiate (Cleric)', 'Magic Initiate (Druid)', 'Magic Initiate (Wizard)'],
};

describe('the SRD 5.2.1 in the plugin', () => {
  it.each(lists)('has exactly the entries of type %s that the SRD lists', (type, list) => {
    const withoutEntry = [...(notAnEntry[type] ?? []), ...(missingFromPack[type] ?? [])];
    const expected = [...list.filter((name) => !withoutEntry.includes(name)), ...(splitEntries[type] ?? [])];

    expect(ofType(type).map(english).sort()).toEqual(expected.map(normalize).sort());
  });

  it('has every class feature of the SRD', () => {
    const isPointer = /\/(\w+ Subclass|Ability Score Improvement|Epic Boon)$/;
    const featureNames = new Set(ofType('feature').map(english));

    const missing = names.features
      .filter((row) => !isPointer.test(row))
      .filter((row) => !featureNames.has(normalize(row.split('/').slice(2).join('/'))));

    expect(missing).toEqual([]);
  });

  it('has no feature that the SRD does not list', () => {
    const listed = new Set(names.features.map((row) => normalize(row.split('/').slice(2).join('/'))));

    expect(
      ofType('feature')
        .filter((entry) => !listed.has(english(entry)))
        .map((entry) => entry.id),
    ).toEqual([]);
  });

  it('holds only types that are checked here', () => {
    const checked = [...lists.map(([type]) => type), 'feature', 'proficiency', 'monster'];

    expect([...new Set(generated.map((entry) => entry.type))].filter((type) => !checked.includes(type))).toEqual([]);
    expect(ofType('monster').filter((entry) => !entry.tags?.includes('beast'))).toEqual([]);
  });

  it('has a German text for everything except the listed magic items', () => {
    const missing = generated
      .filter(({ name, description }) => {
        const texts = [name, ...(description ? [description] : [])] as { en?: string; de?: string }[];
        return texts.some(({ en, de }) => !en || !de);
      })
      .map((entry) => entry.id);

    expect(missing.sort()).toEqual([...untranslated].sort());
    expect(missing.every((id) => id.startsWith('dnd-2024:magic-item:'))).toBe(true);
  });

  it('carries nothing of the books', () => {
    const fromBook = generated.filter((entry) => entry.sources || entry.variants || entry.image);

    expect(fromBook).toEqual([]);
  });

  it('refers only to entries it has', () => {
    const ids = new Set(packEntries.map((entry) => entry.id));
    const strings = JSON.stringify(pack).matchAll(/"([a-z0-9-]+:[^\s"#]+)/g);
    const referred = [...new Set([...strings].map((match) => match[1]!))].filter((id) => !id.startsWith('entries:'));

    expect(referred.filter((id) => !ids.has(id))).toEqual([]);
  });
});
