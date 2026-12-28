import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import table from '../armor-rules.json';
import { armorRulesOf } from './armor-rules';
import { sheetOf } from './test/armored';
import { packEntries } from './test/pack';

const entryOf = (id: string) => packEntries.find((entry) => entry.id === id)!;
const unarmoredDefense = 'dnd-2024:feature:monk-unarmored-defense';

const rulesWithoutEffect: Record<string, string> = {
  'dnd-2024:feature:cleric-divine-order': 'grants training',
  'dnd-2024:feature:druid-primal-order': 'grants training',
  'dnd-2024:feature:cleric-spellcasting': 'names the spell Shield of Faith',
  'dnd-2024:feature:wizard-spellcasting': 'names the spell Mage Armor',
  'dnd-2024:feature:warlock-armor-of-shadows': 'names the spell Mage Armor',
  'dnd-2024:feature:fiend-patron-fiend-spells': 'names a spell with a shield',
  'dnd-2024:feature:oath-of-devotion-oath-of-devotion-spells': 'names the spell Shield of Faith',
};

const scales: Entry = {
  id: 'dnd-2024:feature:test-scales',
  type: 'feature',
  name: { en: 'Glass Scales', de: 'Glasschuppen' },
  data: {
    armorRules: [
      { kind: 'armor-class', base: 12, abilities: ['con'], while: { armor: ['none', 'light'] } },
      { kind: 'bonus', target: 'speed.walk', amount: 5, while: { shield: false } },
    ],
  },
};

const wardedBlade: Entry = {
  id: 'dnd-2024:weapon:warded-blade',
  type: 'weapon',
  name: { en: 'Warded Blade' },
  data: {
    category: 'martial',
    armorRules: [
      { kind: 'armor-class', base: 15, abilities: [], while: {} },
      { kind: 'bonus', target: 'speed.walk', amount: 5, while: { shield: false } },
      { kind: 'feature', while: { shield: true } },
      {
        kind: 'weapon-style',
        weapons: [{ category: 'simple', range: 'melee' }],
        ability: 'dex',
        die: 'proficiencyBonus',
        while: {},
      },
    ],
  },
};

const worn = (wear: string[], extra: Entry = scales) =>
  sheetOf({ classId: 'fighter', owned: [extra.id.replace('dnd-2024:', '')], wear }, [extra]);

describe('armor rules', () => {
  it('are in the entries of the SRD as in armor-rules.json', () => {
    const inEntries = packEntries.filter(({ type }) => type !== 'magic-item').flatMap(({ id, data }) => {
      const rules = (data as { armorRules?: unknown } | undefined)?.armorRules;
      return rules ? [[id, rules]] : [];
    });

    expect(Object.fromEntries(inEntries)).toEqual(table);
  });

  it('are read completely', () => {
    const lost = Object.entries(table).filter(([id, rules]) => armorRulesOf(entryOf(id)).length !== rules.length);

    expect(lost).toEqual([]);
  });

  it('cover every feature and feat of the SRD that speaks of armor or a shield', () => {
    const speaking = packEntries
      .filter(({ type }) => type === 'feature' || type === 'feat')
      .filter(({ description }) => /\b(un)?armor(ed)?\b|\bshields?\b/i.test((description as { en?: string })?.en ?? ''))
      .map(({ id }) => id);

    expect(speaking.sort()).toEqual([...Object.keys(table), ...Object.keys(rulesWithoutEffect)].sort());
  });

  it('work for a feature of a content pack without code', () => {
    expect(worn([])).toMatchObject({ armorClass: 14, speed: 35 });
    expect(worn(['leather', 'shield'])).toMatchObject({ armorClass: 14 + 2, speed: 30 });
    expect(worn(['chain-mail']).armorClass).toBe(16);
    expect(worn(['chain-mail']).texts.inactiveFeatures?.de).toBe(
      'Glasschuppen (nur ohne mittelschwere oder schwere Rüstung)',
    );
  });

  it('of an item count only while it is equipped', () => {
    const carried = sheetOf({ classId: 'fighter', weapons: ['club'], owned: ['weapon:warded-blade'] }, [wardedBlade]);
    const equipped = sheetOf({ classId: 'fighter', weapons: ['club', 'warded-blade'] }, [wardedBlade]);

    expect(carried).toMatchObject({ armorClass: 13, speed: 30 });
    expect(carried.roll('club-attack').modifier).toBe(2 + 2);
    expect(carried.texts.inactiveItems).toBeUndefined();
    expect(equipped).toMatchObject({ armorClass: 15, speed: 35 });
    expect(equipped.roll('club-attack').modifier).toBe(3 + 2);
    expect(equipped.texts.inactiveItems?.en).toBe('Warded Blade (only with a shield)');
  });

  it('take the best formula and never add two', () => {
    const sheet = sheetOf({ classId: 'barbarian', owned: ['feature:test-scales'] }, [scales]);

    expect(sheet.armorClass).toBe(10 + 3 + 2);
  });

  it('fall back to the table for an entry of a pack without them', () => {
    const fromPack: Entry = { ...entryOf(unarmoredDefense), data: { class: 'monk', level: 1 } };

    expect(sheetOf({ classId: 'monk' }, [fromPack]).armorClass).toBe(15);
    expect(sheetOf({ classId: 'monk', wear: ['shield'] }, [fromPack]).armorClass).toBe(13);
  });

  it('switch off the unconditional speed of a pack entry without them', () => {
    const fromPack: Entry = {
      ...entryOf('dnd-2024:feature:barbarian-fast-movement'),
      data: { class: 'barbarian', level: 5 },
    };

    expect(sheetOf({ classId: 'barbarian', level: 5, wear: ['chain-mail'] }, [fromPack]).speed).toBe(30);
  });

  it.each([
    { name: 'without unarmed takes it from the table', slug: 'monk-martial-arts', unarmed: undefined, damage: '1d6+3' },
    { name: 'with unarmed false wins', slug: 'monk-martial-arts', unarmed: false, damage: '3' },
    { name: 'of an unknown entry stays without it', slug: 'glass-arts', unarmed: undefined, damage: '3' },
    { name: 'of an unknown entry can have it', slug: 'glass-arts', unarmed: true, damage: '1d6+3' },
  ])('for the weapons of a pack $name', ({ slug, unarmed, damage }) => {
    const style = {
      kind: 'weapon-style',
      weapons: [{ category: 'simple', range: 'melee' }],
      ability: 'dex',
      die: 'martialArtsDie',
      while: { armor: ['none'], shield: false },
      ...(unarmed === undefined ? {} : { unarmed }),
    };
    const martialArts = entryOf('dnd-2024:feature:monk-martial-arts');
    const silenced: Entry = { ...martialArts, data: { ...martialArts.data, armorRules: [] } };
    const fromPack: Entry = { ...martialArts, id: `dnd-2024:feature:${slug}`, data: { armorRules: [style] } };

    const { roll } = sheetOf({ classId: 'monk', owned: [`feature:${slug}`] }, [silenced, fromPack]);

    expect(roll('unarmed-strike').damage![0]!.text).toBe(`${damage} bludgeoning`);
  });

  it('let an entry with an empty list win over the table', () => {
    const emptied: Entry = { ...entryOf(unarmoredDefense), data: { armorRules: [] } };

    expect(sheetOf({ classId: 'monk' }, [emptied]).armorClass).toBe(13);
  });

  it.each([
    { kind: 'aura', while: {} },
    { kind: 'armor-class', base: 20, abilities: [], while: { weather: 'rain' } },
    { kind: 'armor-class', base: 20, abilities: [], while: { armor: ['mithral'] } },
    { kind: 'armor-class', base: 20, abilities: ['luck'], while: {} },
    { kind: 'bonus', target: 'str', amount: 2, while: {} },
    'not a rule',
  ])('skip what they do not understand: %j', (rule) => {
    expect(armorRulesOf({ ...scales, data: { armorRules: [rule] } })).toEqual([]);
  });

  it('keep the reason within the limit of the schema with very long names', () => {
    const long: Entry = { ...entryOf('dnd-2024:armor:padded'), name: { en: '𝔸'.repeat(800) } };

    const { roll } = sheetOf({ classId: 'wizard', wear: ['padded'] }, [long]);

    const reason = roll('skill-stealth').circumstance!.reason;
    expect(reason.length).toBeLessThanOrEqual(1000);
    expect(reason).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
