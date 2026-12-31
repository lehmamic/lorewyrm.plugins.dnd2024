import { describe, expect, it } from 'vitest';

import { chapters } from '../tools/compendium/book-files';
import { classLevels } from '../tools/compendium/class-levels';
import { tablesOf } from './test/book-tables';
import { packEntries } from './test/pack';

const book = { en: chapters('en'), de: chapters('de') };
const locales = ['en', 'de'] as const;

function tableWith(locale: 'en' | 'de', column: string) {
  const texts = book[locale].flatMap(({ sections }) => sections.flatMap(({ blocks }) => blocks));
  return texts
    .flatMap((block) => (block.kind === 'markdown' ? tablesOf(locale, block.text) : []))
    .find(({ head }) => head.includes(column))!;
}

describe('the animals that can be bought', () => {
  const mounts = packEntries.filter(({ type, data }) => type === 'monster' && data?.carryingCapacity !== undefined);

  it.each([
    ['en', 'Carrying Capacity', 1],
    ['de', 'Traglast', 0.5],
  ] as const)('have the price and the carrying capacity of the table of the book in "%s"', (locale, column, perPound) => {
    const amount = (text: string) =>
      Number(locale === 'en' ? text.replace(/[^\d.]|\.$/g, '') : text.replace(/[^\d,]/g, '').replace(',', '.'));
    const rows = tableWith(locale, column).body.map(([name = '', capacity = '', cost = '']) => [
      name.split(', ').reverse().join(' '),
      amount(capacity),
      cost.replace(/\D/g, ''),
    ]);
    const found = mounts.map(({ name, data }) => {
      const { carryingCapacity, cost } = data as { carryingCapacity: number; cost: { amount: number; currency: string } };
      expect(cost.currency).toBe('gp');
      return [name[locale], carryingCapacity * perPound, String(cost.amount)];
    });

    expect(rows).toHaveLength(8);
    expect(found.sort()).toEqual(rows.sort());
  });
});

describe('the table of a class', () => {
  const classes = packEntries.filter(({ type }) => type === 'class');

  it('is there for every class', () => {
    expect([...classLevels(book).keys()].sort()).toEqual(classes.map(({ id }) => id.split(':')[2]).sort());
  });

  it.each([
    ['bard', 9, 'Expertise'],
    ['rogue', 6, 'Expertise'],
    ['sorcerer', 10, 'Metamagic'],
    ['sorcerer', 17, 'Metamagic'],
    ['fighter', 13, 'Indomitable (two uses)'],
    ['fighter', 17, 'Action Surge (two uses)'],
    ['warlock', 17, 'Mystic Arcanum (level 9 spell)'],
  ])('of the %s names at level %i the feature that comes again: %s', (slug, level, name) => {
    const { description } = classes.find(({ id }) => id.endsWith(`:${slug}`))!;
    const row = description!.en!.split('\n').find((line) => line.startsWith(`| ${level} |`))!;

    expect(row).toContain(`[${name}](entry:dnd-2024:feature:${slug}-`);
  });

  it.each(locales)('has the subclass, the improvements and the Epic Boon of every class in "%s"', (locale) => {
    const [subclass, improvement, boon] = { en: ['Subclass', 'Ability Score Improvement', 'Epic Boon'], de: ['Unterklasse', 'Attributswerterhöhung', 'Epische Gabe'] }[locale] as [string, string, string];
    for (const { description } of classes) {
      const rows = new Map(description![locale]!.split('\n').map((line) => [/^\| (\d+) \|/.exec(line)?.[1], line]));

      expect(rows.get('3')).toContain(subclass);
      for (const level of ['4', '8', '12', '16']) expect(rows.get(level)).toContain(improvement);
      expect(rows.get('19')).toContain(boon);
    }
  });
});
