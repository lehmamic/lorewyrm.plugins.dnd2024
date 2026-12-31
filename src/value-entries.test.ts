import { describe, expect, it } from 'vitest';

import { pack, packEntries } from './test/pack';

const onlyInAChapter = 'The SRD explains coins only in a chapter, no entry has the text.';

const reasonsWithoutEntry: Partial<Record<string, string>> = {
  level: 'The SRD explains levels only in a chapter, no entry has the text.',
  platinum: onlyInAChapter,
  gold: onlyInAChapter,
  electrum: onlyInAChapter,
  silver: onlyInAChapter,
  copper: onlyInAChapter,
  channelDivinity: 'It belongs to the Cleric or to the Paladin, and a value names one entry.',
};

function reasonFor(key: string): string | undefined {
  return key.startsWith('charges.')
    ? 'It belongs to an item, whose action shows it together with the rule and the entry.'
    : reasonsWithoutEntry[key];
}

const values = Object.entries(pack.values ?? {});
const entryIds = new Set(packEntries.map(({ id }) => id));
const locales = ['en', 'de'] as const;

function entriesCalled(word: string, locale: (typeof locales)[number]): string[] {
  return packEntries
    .filter(({ name, wordForms }) => name[locale] === word || wordForms?.[locale]?.includes(word))
    .map(({ id }) => id);
}

describe('the rule of every value of the sheet', () => {
  it('is an entry of the SRD pack, or there is a reason why there is none', () => {
    const unexplained = values.filter(([key, { entry }]) => (entry === undefined) === !reasonFor(key));

    expect(unexplained.map(([key]) => key)).toEqual([]);
    expect(values.flatMap(([, { entry }]) => (entry && !entryIds.has(entry) ? entry : []))).toEqual([]);
  });

  it('has no reason for a value that is gone', () => {
    const keys = new Set(values.map(([key]) => key));

    expect(Object.keys(reasonsWithoutEntry).filter((key) => !keys.has(key))).toEqual([]);
  });

  it.each(locales)('is the entry that the label of the value names in %s', (locale) => {
    const elsewhere = values.flatMap(([key, { label, entry }]) => {
      const named = entriesCalled(label[locale]!, locale);
      return entry && named.length > 0 && !named.includes(entry) ? [`${key}: ${entry}, not ${named.join(' or ')}`] : [];
    });

    expect(elsewhere).toEqual([]);
  });
});
