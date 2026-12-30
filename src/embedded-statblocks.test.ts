import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';
import { createTestHostApi } from '@lorewyrm/plugin-api/testing';

import plugin from './system';
import { packEntries } from './test/pack';

const locales = ['en', 'de'] as const;
type Locale = (typeof locales)[number];

const folder = join(import.meta.dirname, '../srd/entries');
const maintained = readdirSync(folder)
  .sort()
  .flatMap((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as Entry[]);
const monstersOf = (entries: readonly Entry[]) => entries.filter(({ type }) => type === 'monster');

const signsOfStatblock = [
  /^\|\s*(?:Str|Stä)\s*\|/gm,
  /^\*\*(?:AC|RK):?\*\*/gm,
  /^\*\*(?:HP|TP):?\*\*/gm,
  /^\*\*(?:CR|HG):?\*\*/gm,
];

const statblocksIn = (text: string) =>
  Math.max(...signsOfStatblock.map((sign) => (text.match(sign) ?? []).length));

const printedIn = (text: string, locale: Locale, monsters: readonly Entry[]) =>
  monsters.filter(({ name, description }) => text.includes(`**${name[locale]}**\n\n${description?.[locale]}`));

function withoutMonster(entries: readonly Entry[]): string[] {
  const monsters = monstersOf(entries);
  return entries
    .filter(({ type }) => type !== 'monster')
    .flatMap(({ id, description }) =>
      locales
        .filter((locale) => {
          const text = description?.[locale] ?? '';
          const count = statblocksIn(text);
          return count > 0 && printedIn(text, locale, monsters).length !== count;
        })
        .map((locale) => `${id} ${locale}`),
    );
}

const owners = maintained.filter(
  ({ type, description }) => type !== 'monster' && statblocksIn(description?.en ?? '') > 0,
);

describe('the stat blocks in the text of other entries', () => {
  it('are all monsters of their own, with the same text', () => {
    expect(withoutMonster(maintained)).toEqual([]);
  });

  it('are missed when one of them has no monster', () => {
    const fly = 'dnd-2024:monster:giant-fly';

    expect(withoutMonster(maintained.filter(({ id }) => id !== fly))).toEqual([
      'dnd-2024:magic-item:figurine-of-wondrous-power en',
      'dnd-2024:magic-item:figurine-of-wondrous-power de',
    ]);
  });

  it('are those of four spells and two magic items', () => {
    const found = owners.map(({ id, description }) => [
      id.split(':').at(-1),
      printedIn(description!.en!, 'en', monstersOf(maintained)).map((monster) => monster.id.split(':').at(-1)),
    ]);

    expect(Object.fromEntries(found)).toEqual({
      'animate-objects': ['animated-object'],
      'deck-of-many-things': ['avatar-of-death'],
      'figurine-of-wondrous-power': ['giant-fly'],
      'find-steed': ['otherworldly-steed'],
      'giant-insect': ['giant-insect'],
      'summon-dragon': ['draconic-spirit'],
    });
  });

  it.each(locales)('are linked in the built entry, before the stat block (%s)', (locale) => {
    const missing = owners.flatMap(({ id }) => {
      const text = packEntries.find((entry) => entry.id === id)!.description![locale]!;
      return printedIn(text, locale, monstersOf(packEntries)).flatMap((monster) => {
        const intro = text.slice(0, text.indexOf(monster.description![locale]!));
        return intro.includes(`](entry:${monster.id})`) ? [] : [`${id} ${monster.id}`];
      });
    });

    expect(missing).toEqual([]);
  });
});

describe('a stat block with values in words', () => {
  const view = (slug: string, locale: Locale) => {
    const host = createTestHostApi({ entries: packEntries, locale });
    const { name, description, data } = packEntries.find(({ id }) => id === `dnd-2024:monster:${slug}`)!;
    const statblock = plugin.readStatblock!({ name: name[locale]!, description: description![locale]!, data }, host);
    return { statblock, ...plugin.describeStatblock!({ data: statblock }, host) };
  };
  const factsOf = (slug: string, locale: Locale) =>
    Object.fromEntries(
      view(slug, locale).facts.map(({ label, value }) => [label, String(value).replaceAll('\u00a0', ' ')]),
    );

  it.each([
    ['animated-object', '15', '10 (Medium or smaller), 20 (Large), 40 (Huge)'],
    ['avatar-of-death', '20', 'Half the HP maximum of its summoner'],
    ['draconic-spirit', '14 + the spell’s level', '50 + 10 for each spell level above 5'],
    ['giant-insect', '11 + the spell’s level', '30 + 10 for each spell level above 4'],
    [
      'otherworldly-steed',
      '10 + 1 per spell level',
      '5 + 10 per spell level (the steed has a number of Hit Dice [d10s] equal to the spell’s level)',
    ],
  ])('shows them as facts: %s', (slug, ac, hp) => {
    expect(factsOf(slug, 'en')).toMatchObject({ AC: ac, HP: hp, CR: 'None (0 XP)' });
  });

  it('shows them in German', () => {
    expect(factsOf('giant-insect', 'de')).toMatchObject({
      RK: '11 + Zaubergrad',
      TP: '30 + 10 für jeden Zaubergrad ab dem 4.',
      HG: '− (0 EP)',
    });
    expect(view('giant-insect', 'de').sections[0]!.text).toMatch(/^\*\*ÜB\*\* entspricht deinem Übungsbonus\n\n/);
  });

  it('takes only words as text, and a number of the data first', () => {
    const host = createTestHostApi({ entries: packEntries });
    const read = (values: string, data: Entry['data']) =>
      plugin.readStatblock!({ name: 'Moss Spirit', description: `Small Plant, Neutral\n\n${values}`, data }, host);

    expect(read('**AC** 12\n\n**HP** 9 (2d6 + 2)', {})).not.toHaveProperty('acText');
    expect(read('**AC** 12 plus moss', { ac: 14 })).toMatchObject({ ac: 14 });
    expect(read('**AC** 12 plus moss', { ac: 14 })).not.toHaveProperty('acText');
    expect(read('**AC** 12 plus moss', {})).toMatchObject({ acText: '12 plus moss' });
    expect(read('**CR** None (XP 0; PB equals that of its host (see above))', { xp: 0 })).toMatchObject({
      cr: 'none',
      traits: '**PB** equals that of its host (see above)',
    });
  });

  it('shows the text also where the copy has a number', () => {
    const data = { ...view('giant-insect', 'en').statblock, ac: 10 };
    const { facts } = plugin.describeStatblock!({ data }, createTestHostApi({ entries: packEntries }));

    expect(facts).toContainEqual({ label: 'AC', value: '11 + the spell’s level' });
  });

  it('has 0 XP, no number of Hit Points and the text of the Proficiency Bonus', () => {
    const { statblock, values, summary, sections } = view('avatar-of-death', 'en');

    expect(summary).toBe('CR None · 0 XP');
    expect(values).toEqual({ initiative: 3, proficiencyBonus: 2, xp: 0 });
    expect(sections[0]!.text).toMatch(/^\*\*PB\*\* equals its summoner’s\n\n/);
    expect(statblock).not.toHaveProperty('acText');
  });

  it('shows a rated creature without XP as such, and a copy of it is worth nothing', () => {
    expect(view('giant-fly', 'en').summary).toBe('CR 0 · 0 XP');
    expect(factsOf('giant-fly', 'en')).toMatchObject({ CR: '0 (0 XP; PB +2)' });
    expect(factsOf('giant-fly', 'de')).toMatchObject({ HG: '0 (0 EP; ÜB +2)' });
    expect(factsOf('seahorse', 'en')).toMatchObject({ CR: '0 (0 XP; PB +2)' });
    expect(factsOf('rat', 'en')).toMatchObject({ CR: '0 (10 XP; PB +2)' });

    const host = createTestHostApi({ entries: packEntries });
    const copies = ['giant-fly', 'giant-insect'].map((slug) => ({ data: view(slug, 'en').statblock }));
    expect(plugin.difficulty!({ party: [{ level: 3 }], opponents: copies }, host).value).toBe(0);
  });

  it('shows the XP of the text for every creature with a challenge rating of 0', () => {
    const shown = packEntries
      .filter(({ type, data }) => type === 'monster' && data?.['cr'] === 0)
      .map(({ id, description }) => ({
        id,
        printed: Number(/\*\*CR\*\* 0 \(XP (\d+)/.exec(description!.en!)![1]),
        shown: view(id.split(':').at(-1)!, 'en').values.xp,
      }));

    expect(new Set(shown.map(({ printed }) => printed))).toEqual(new Set([0, 10]));
    expect(shown.filter((creature) => creature.printed !== creature.shown)).toEqual([]);
  });

  it.each(owners.map(({ id }) => id))('adds nothing to the difficulty of an encounter: %s', (owner) => {
    const host = createTestHostApi({ entries: packEntries });
    const text = maintained.find(({ id }) => id === owner)!.description!.en!;
    const [monster] = printedIn(text, 'en', monstersOf(maintained));
    const party = [{ level: 3 }, { level: 3 }];
    const wolf = { entry: 'dnd-2024:monster:wolf' };
    const alone = plugin.difficulty!({ party, opponents: [wolf] }, host);

    expect(alone.value).toBe(50);
    expect(plugin.difficulty!({ party, opponents: [wolf, { entry: monster!.id, quantity: 3 }] }, host)).toMatchObject({
      rating: alone.rating,
      value: 50,
    });
  });
});
