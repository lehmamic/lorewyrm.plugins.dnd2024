import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type ContentPack, type Entry, hazardAnswerErrors, type HazardRequest, type Roll } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import plugin from './system';
import { testHost } from './test/characters';
import { pack, packEntries } from './test/pack';

type Locale = 'en' | 'de';
type Asked = Partial<Pick<HazardRequest, 'party' | 'level'>> & { locale?: Locale };

const samplePack = JSON.parse(
  readFileSync(join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-equipment/pack.json'), 'utf8'),
) as ContentPack;

const locales = ['en', 'de'] as const;
const partyOf = (...levels: number[]) => levels.map((level) => ({ level }));

function entryOf(local: string): Entry {
  return [...packEntries, ...samplePack.entries].find(({ id }) => id === `dnd-2024:${local}`)!;
}

function ask(entry: Entry, { locale = 'en', party = partyOf(1), level }: Asked = {}) {
  const host = testHost({ locale });
  const { id, type, name, description, data, rolls } = entry;
  const request: HazardRequest = {
    entry: id,
    type,
    name: host.localize(name),
    description: description && host.localize(description),
    data,
    rolls,
    party,
    ...(level === undefined ? {} : { level }),
  };
  const answer = plugin.hazard!(structuredClone(request), host);
  expect(hazardAnswerErrors(pack.hazards, answer)).toEqual([]);
  return { answer, shown: { ...request, ...answer } };
}

const invented = (type: string, data: Entry['data'], rest: Partial<Entry> = {}): Entry => ({
  id: `dnd-2024:${type}:glass-test`,
  type,
  name: { en: 'Glass Test', de: 'Glastest' },
  data,
  ...rest,
});

const damageIn = (rolls: readonly Roll[] = []) =>
  rolls.flatMap((roll) => (roll.type === 'damage' ? [roll] : roll.type === 'attack' ? (roll.damage ?? []) : [])).map(({ dice }) => dice);
const difficultyIn = (rolls: readonly Roll[] = [], wanted: string) =>
  rolls.flatMap((roll) => (roll.id === wanted && 'difficulty' in roll ? [roll.difficulty] : []));

type Expected = {
  levels: [number, number];
  save?: number;
  escape?: number;
  damage?: string[];
  depth?: number;
  area?: number;
  hp?: number;
  severity: string;
  text: Record<Locale, string[]>;
};

const dice = (en: string[], more: Record<Locale, string[]> = { en: [], de: [] }) => ({
  en: [...en, ...more.en],
  de: [...en.map((text) => text.replace(/(\d)d(\d)/, '$1W$2')), ...more.de],
});
const deadly = 'deadly';
const nuisance = 'nuisance';
const range = (en: string, de: string) => ({ en: [en], de: [de] });
const dexterity = (difficulty: number) => range(`DC ${difficulty} Dex`, `SG-${difficulty}-Geschicklichkeitsrettungswurf`);
const constitution = (difficulty: number) => range(`DC ${difficulty} Con`, `SG-${difficulty}-Konstitutionsrettungswurf`);

const traps: Record<string, Expected[]> = {
  'collapsing-roof': [
    { levels: [1, 4], severity: deadly, save: 13, damage: ['2d10'], text: dice(['11 (2d10)'], dexterity(13)) },
    { levels: [5, 10], severity: deadly, save: 15, damage: ['4d10'], text: dice(['22 (4d10)'], dexterity(15)) },
    { levels: [11, 16], severity: deadly, save: 17, damage: ['10d10'], text: dice(['55 (10d10)'], dexterity(17)) },
    { levels: [17, 20], severity: deadly, save: 19, damage: ['18d10'], text: dice(['99 (18d10)'], dexterity(19)) },
  ],
  'falling-net': [
    { levels: [1, 4], severity: nuisance, save: 10, escape: 10, text: range('DC 10 Strength', 'SG-10-Stärkewurf') },
    { levels: [5, 10], severity: nuisance, save: 12, escape: 12, text: range('DC 12 Strength', 'SG-12-Stärkewurf') },
    { levels: [11, 16], severity: nuisance, save: 14, escape: 14, text: range('DC 14 Strength', 'SG-14-Stärkewurf') },
    { levels: [17, 20], severity: nuisance, save: 16, escape: 16, text: range('DC 16 Strength', 'SG-16-Stärkewurf') },
  ],
  'fire-casting-statue': [
    { levels: [1, 4], severity: deadly, save: 15, damage: ['2d10'], area: 15, text: dice(['11 (2d10)'], range('15-foot Cone', 'Kegel von 4,5 Metern')) },
    { levels: [5, 10], severity: deadly, save: 15, damage: ['4d10'], area: 30, text: dice(['22 (4d10)'], range('30-foot Cone', 'Kegel von 9 Metern')) },
    { levels: [11, 16], severity: deadly, save: 15, damage: ['10d10'], area: 60, text: dice(['55 (10d10)'], range('60-foot Cone', 'Kegel von 18 Metern')) },
    { levels: [17, 20], severity: deadly, save: 15, damage: ['18d10'], area: 120, text: dice(['99 (18d10)'], range('120-foot Cone', 'Kegel von 36 Metern')) },
  ],
  'hidden-pit': [
    { levels: [1, 4], severity: nuisance, damage: ['1d6'], depth: 10, text: dice(['3 (1d6)'], range('10-foot-deep', 'drei Meter tief')) },
    { levels: [5, 10], severity: nuisance, damage: ['3d6'], depth: 30, text: dice(['10 (3d6)'], range('30-foot-deep', '9 Meter tief')) },
    { levels: [11, 16], severity: nuisance, damage: ['6d6'], depth: 60, text: dice(['21 (6d6)'], range('60-foot-deep', '18 Meter tief')) },
    { levels: [17, 20], severity: nuisance, damage: ['12d6'], depth: 120, text: dice(['42 (12d6)'], range('120-foot-deep', '36 Meter tief')) },
  ],
  'poisoned-darts': [
    { levels: [1, 4], severity: deadly, save: 13, damage: ['1d6'], text: dice(['3 (1d6)']) },
    { levels: [5, 10], severity: deadly, save: 13, damage: ['2d6'], text: dice(['7 (2d6)']) },
    { levels: [11, 16], severity: deadly, save: 13, damage: ['4d6'], text: dice(['14 (4d6)']) },
    { levels: [17, 20], severity: deadly, save: 13, damage: ['7d6'], text: dice(['24 (7d6)']) },
  ],
  'poisoned-needle': [
    { levels: [1, 4], severity: nuisance, save: 11, damage: ['1d10'], text: dice(['5 (1d10)'], constitution(11)) },
    { levels: [5, 10], severity: nuisance, save: 13, damage: ['2d10'], text: dice(['11 (2d10)'], constitution(13)) },
    { levels: [11, 16], severity: nuisance, save: 15, damage: ['4d10'], text: dice(['22 (4d10)'], constitution(15)) },
    { levels: [17, 20], severity: nuisance, save: 17, damage: ['10d10'], text: dice(['55 (10d10)'], constitution(17)) },
  ],
  'rolling-stone': [
    { levels: [11, 16], severity: deadly, save: 15, damage: ['10d10'], hp: 100, text: dice(['55 (10d10)'], dexterity(15)) },
    { levels: [17, 20], severity: nuisance, save: 15, damage: ['10d10'], hp: 100, text: dice(['55 (10d10)'], dexterity(15)) },
  ],
  'spiked-pit': [
    { levels: [1, 4], severity: deadly, damage: ['1d6', '2d8'], depth: 10, text: dice(['3 (1d6)', '9 (2d8)'], range('10-foot-deep', 'drei Meter tief')) },
    { levels: [5, 10], severity: deadly, damage: ['3d6', '3d8'], depth: 30, text: dice(['10 (3d6)', '13 (3d8)'], range('30-foot-deep', '9 Meter tief')) },
    { levels: [11, 16], severity: deadly, damage: ['6d6', '8d8'], depth: 60, text: dice(['21 (6d6)', '36 (8d8)'], range('60-foot-deep', '18 Meter tief')) },
    { levels: [17, 20], severity: deadly, damage: ['12d6', '13d8'], depth: 120, text: dice(['42 (12d6)', '57 (13d8)'], range('120-foot-deep', '36 Meter tief')) },
  ],
};

const cases = Object.entries(traps).flatMap(([slug, tiers]) =>
  tiers.map((tier) => ({ slug, tier, name: `${slug} at levels ${tier.levels.join('–')}` })),
);
const higherLevels = { en: '***At Higher Levels.***', de: '***Auf höheren Stufen:***' };
const withPlainSpaces = (text: string) => text.replaceAll('\u00a0', ' ');
const partsOf = (text: string, locale: Locale) => {
  const at = text.indexOf(higherLevels[locale]);
  return at < 0 ? { before: text, after: '' } : { before: text.slice(0, at), after: text.slice(at) };
};

describe('the traps of the SRD', () => {
  it('are all in the table', () => {
    const slugs = packEntries.filter(({ type }) => type === 'trap').map(({ id }) => id.split(':')[2]);

    expect(slugs.sort()).toEqual(Object.keys(traps).sort());
  });

  it.each(cases)('$name', ({ slug, tier }) => {
    const entry = entryOf(`trap:${slug}`);
    const [min, max] = tier.levels;
    const tiers = traps[slug]!;

    for (const level of [min, max]) {
      for (const locale of locales) {
        const { shown } = ask(entry, { party: partyOf(level, level, level), locale });
        const { before, after } = partsOf(withPlainSpaces(shown.description!), locale);
        const wanted = tier.text[locale];
        const others = tiers.flatMap(({ text }) => text[locale]).filter((text) => !wanted.includes(text));

        expect(shown.level).toBe(min);
        expect(shown.levels).toEqual(tiers.map(({ levels }) => ({ min: levels[0], max: levels[1] })));
        expect(damageIn(shown.rolls)).toEqual(tier.damage ?? []);
        expect(difficultyIn(shown.rolls, 'save')).toEqual(tier.save === undefined ? [] : [tier.save]);
        expect(difficultyIn(shown.rolls, 'escape')).toEqual(tier.escape === undefined ? [] : [tier.escape]);
        expect(shown.data).toMatchObject({ levels: [`${min}-${max}`], severity: [tier.severity] });
        expect(shown.data!.depth).toBe(tier.depth);
        expect(shown.data!.area).toEqual(tier.area === undefined ? undefined : { shape: 'cone', size: tier.area });
        expect(shown.data!.hp).toBe(tier.hp);
        expect(shown.rolls!.filter(({ id }) => id.startsWith('detect'))).toEqual(
          entry.rolls!.filter(({ id }) => id.startsWith('detect')),
        );
        for (const text of wanted) {
          expect(before).toContain(text);
        }
        for (const text of others) {
          expect(before).not.toContain(text);
        }
        const saves = [...before.matchAll(locale === 'en' ? /DC (\d+) \w+ saving throw/g : /SG-(\d+)-[^\s-]+rettungswurf/g)];
        expect(saves.map(([, difficulty]) => Number(difficulty))).toEqual(tier.save === undefined ? [] : [tier.save]);
        expect(after).toBe(partsOf(withPlainSpaces((entry.description as Record<Locale, string>)[locale]), locale).after);
        if (slug !== 'rolling-stone') {
          const levels = locale === 'en' ? 'Levels' : 'Stufen';
          expect(before.split('\n')[0]).toContain(`(${levels} ${min}–${max})`);
        }
      }
    }
  });

  it('keep the DC of a check that has the old DC of nothing that changes', () => {
    const { shown } = ask(entryOf('trap:collapsing-roof'), { level: 5 });

    expect(shown.description).toContain('DC 15 Dexterity saving throw');
    expect(shown.description).toContain('DC 11 Wisdom (Perception) check');
    expect(shown.description).not.toContain('DC 13');
  });

  it.each([
    ['en', '**Duration:** Until the stone stops rolling\n\n**AC:** 17\n\n**HP:** 100\n\n**Damage Threshold:** 10\n\nWhen'],
    ['de', '**Wirkungsdauer:** Bis der Stein nicht mehr rollt\n\n**RK:** 17\n\n**TP:** 100\n\n**Schadensschwellenwert:** 10\n\nWenn'],
  ] as const)('show the values of the stone behind the facts in %s', (locale, text) => {
    expect(ask(entryOf('trap:rolling-stone'), { locale }).shown.description).toContain(text);
  });

  it.each([
    ['hidden-pit', 'en', '\n\n**Depth:** 30 ft.\n\n'],
    ['hidden-pit', 'de', '\n\n**Tiefe:** 30 Fuß\n\n'],
    ['fire-casting-statue', 'en', '\n\n**Area of Effect:** Cone, 30 ft.\n\n'],
    ['fire-casting-statue', 'de', '\n\n**Wirkungsbereich:** Kegel, 30 Fuß\n\n'],
  ] as const)('show the size of %s behind the facts in %s', (slug, locale, text) => {
    expect(ask(entryOf(`trap:${slug}`), { locale, level: 5 }).shown.description).toContain(text);
  });

  it('are no opponents, whose XP count towards the difficulty', () => {
    expect(pack.statblock!.entryTypes.filter((type) => pack.hazards!.entryTypes.includes(type))).toEqual([]);
  });
});

describe('the level of the party', () => {
  const pit = entryOf('trap:hidden-pit');

  it.each([
    ['the average', partyOf(3, 3, 4, 8), undefined, 5],
    ['the average, rounded down', partyOf(4, 4, 5), undefined, 1],
    ['the average, rounded up', partyOf(4, 5), undefined, 5],
    ['level 1 without characters', [], undefined, 1],
    ['what the game master chose', partyOf(3, 3), 11, 11],
    ['the highest range for a level above all', partyOf(20), 30, 17],
    ['the lowest range for a level below all', partyOf(1), 0, 1],
  ])('is %s', (_name, party, level, expected) => {
    expect(ask(pit, { party, level }).answer.level).toBe(expected);
  });

  it('below the first range takes the first', () => {
    expect(ask(entryOf('trap:rolling-stone'), { party: partyOf(2) }).answer.level).toBe(11);
  });
});

describe('the ranges of a content pack', () => {
  const values = { depth: 20 };
  const rangesOf = (data: Entry['data'], level?: number) => ask(invented('hazard', data), { level }).answer;

  it('never overlap', () => {
    const { levels } = rangesOf({
      threats: [
        { severity: 'deadly', minLevel: 3, maxLevel: 12 },
        { severity: 'nuisance', minLevel: 1, maxLevel: 5 },
      ],
      higherLevels: [
        { minLevel: 11, maxLevel: 20, ...values },
        { minLevel: 5, maxLevel: 14, ...values },
      ],
    });

    expect(levels).toEqual([
      { min: 1, max: 2 },
      { min: 3, max: 4 },
      { min: 5, max: 10 },
      { min: 11, max: 20 },
    ]);
  });

  it('start with one for the values of the entry', () => {
    const data = { depth: 10, higherLevels: [{ minLevel: 5, maxLevel: 10, ...values }] };

    expect(rangesOf(data, 1)).toMatchObject({ level: 1, levels: [{ min: 1, max: 4 }, { min: 5, max: 10 }], data: { depth: 10 } });
    expect(rangesOf(data, 5)).toMatchObject({ level: 5, data: { depth: 20 } });
  });

  it('come from the levels without threats', () => {
    expect(rangesOf({ levels: ['1-4', '5-10'] }, 7)).toMatchObject({ level: 5, data: { levels: ['5-10'] } });
  });

  it('keep the values of the last row in a gap', () => {
    const data = { levels: ['1-4'], higherLevels: [{ minLevel: 6, maxLevel: 8, ...values }, { minLevel: 12, maxLevel: 20, depth: 30 }] };

    expect(rangesOf(data, 5)).toMatchObject({ level: 1, levels: [{ min: 1, max: 4 }, { min: 6, max: 8 }, { min: 12, max: 20 }] });
    expect(rangesOf(data, 10)).toMatchObject({ level: 6, data: { depth: 20 } });
  });

  it('are not there with only one', () => {
    expect(rangesOf({ levels: ['5-10'] })).toEqual({});
  });
});

describe('values that are not as the schema says', () => {
  it.each<[string, Entry['data']]>([
    ['no lists', { threats: 'x', higherLevels: 5, levels: {}, object: 'x', area: 'x', depth: 'x' }],
    ['lists of nothing useful', { threats: [null, 1], higherLevels: [null, 'x', {}], levels: [null, 'x'], object: [] }],
    ['levels that are no range', { levels: ['4-1', '0-3', '5-30'], higherLevels: [{ minLevel: 1.5, maxLevel: 3 }] }],
  ])('are ignored: %s', (_name, data) => {
    expect(ask(invented('hazard', data, { description: { en: '**Trigger:** Glass' } })).answer).toEqual({});
  });

  it('leave the other values of a row', () => {
    const row = { minLevel: 5, maxLevel: 10, difficulty: 'x', depth: 20, area: { shape: 'ring', size: 5 }, damage: [{ dice: 'x', damageType: 'cold' }] };
    const rolls: Roll[] = [{ id: 'save', type: 'save', stat: 'dex', difficulty: 12 }];
    const { answer } = ask(invented('trap', { depth: 10, higherLevels: [row] }, { rolls }), { level: 5 });

    expect(answer.rolls).toBeUndefined();
    expect(answer.data).toMatchObject({ depth: 20 });
    expect(answer.data!.area).toBeUndefined();
  });

  it('are no problem when an entry has no data', () => {
    expect(ask(invented('trap', undefined)).answer).toEqual({});
  });
});

describe('the rolls', () => {
  const row = (values: object) => ({ higherLevels: [{ minLevel: 5, maxLevel: 20, ...values }] });
  const save: Roll = { id: 'save', type: 'save', stat: 'dex', difficulty: 13 };

  it('scale the damage of an attack and keep the rest of it', () => {
    const attack: Roll = {
      id: 'spear',
      type: 'attack',
      stat: 'attack',
      bonus: 6,
      damage: [
        { id: 'tip', type: 'damage', dice: '1d8', damageType: 'piercing', label: { en: 'Tip' } },
        { id: 'frost', type: 'damage', dice: '1d6', damageType: 'cold' },
      ],
    };
    const data = row({ damage: [{ dice: '3d6', damageType: 'cold' }, { dice: '4d8', damageType: 'piercing' }] });
    const { answer } = ask(invented('trap', data, { rolls: [attack] }), { level: 5 });

    expect(answer.rolls).toEqual([
      { ...attack, damage: [{ ...attack.damage![0], dice: '4d8' }, { ...attack.damage![1], dice: '3d6' }] },
    ]);
  });

  it('take the damage of one type in its order, and add what the entry does not roll', () => {
    const rolls: Roll[] = [
      { id: 'fall', type: 'damage', dice: '1d6', damageType: 'cold' },
      { id: 'cold', type: 'damage', dice: '1d4', damageType: 'cold' },
    ];
    const data = row({ damage: ['2d6', '2d4', '2d12'].map((dice) => ({ dice, damageType: 'cold' })) });
    const { answer } = ask(invented('trap', data, { rolls }), { level: 5 });

    expect(answer.rolls).toEqual([
      { ...rolls[0], dice: '2d6' },
      { ...rolls[1], dice: '2d4' },
      { id: 'cold-2', type: 'damage', dice: '2d12', damageType: 'cold' },
    ]);
  });

  it('change only the DC of the save in the text when a check has the same one', () => {
    const description = {
      en: 'Make a DC 13 Dexterity saving throw. A DC 13 Wisdom (Perception) check finds it.',
      de: 'Lege einen SG-13-Geschicklichkeitsrettungswurf ab. Ein SG-13-Weisheitswurf (Wahrnehmung) findet es.',
    };
    const rolls: Roll[] = [save, { id: 'detect', type: 'check', stat: 'wis', difficulty: 13 }];
    const entry = invented('trap', row({ difficulty: 17 }), { description, rolls });

    expect(ask(entry, { level: 5 }).answer.description).toBe(description.en.replace('13 Dex', '17 Dex'));
    expect(ask(entry, { level: 5, locale: 'de' }).answer.description).toBe(description.de.replace('13-Gesch', '17-Gesch'));
  });

  it('keep the DC of a check that only the text names, and find the save by either ability', () => {
    const description = {
      en: 'Make a DC 13 Strength or Dexterity saving throw. A DC 13 Wisdom (Perception) check finds it.',
      de: 'Lege einen SG-13-Stärke- oder Geschicklichkeitsrettungswurf ab. Ein SG-13-Weisheitswurf (Wahrnehmung) findet es.',
    };
    const entry = invented('trap', row({ difficulty: 17 }), { description, rolls: [save] });

    expect(ask(entry, { level: 5 }).answer.description).toBe(description.en.replace('13 Str', '17 Str'));
    expect(ask(entry, { level: 5, locale: 'de' }).answer.description).toBe(description.de.replace('13-Stä', '17-Stä'));
  });

  it('leave dice in the text that could be of two rolls', () => {
    const rolls: Roll[] = [
      { id: 'cold', type: 'damage', dice: '2d6', damageType: 'cold' },
      { id: 'fire', type: 'damage', dice: '2d6', damageType: 'fire' },
    ];
    const description = { en: 'It deals 7 (2d6) Cold and 7 (2d6) Fire damage.' };
    const entry = invented('trap', row({ damage: [{ dice: '4d6', damageType: 'cold' }] }), { description, rolls });
    const { answer } = ask(entry, { level: 5 });

    expect(damageIn(answer.rolls)).toEqual(['4d6', '2d6']);
    expect(answer.description).toBeUndefined();
  });
});

describe('the entries of a content pack', () => {
  const pane = entryOf('hazard:singing-pane');

  it('scale a hazard by its rows', () => {
    const { shown } = ask(pane, { party: partyOf(12) });

    expect(shown).toMatchObject({
      level: 11,
      levels: [{ min: 5, max: 10 }, { min: 11, max: 16 }],
      data: { hp: 18, area: { shape: 'sphere', size: 30 }, severity: ['deadly'], levels: ['11-16'] },
    });
    expect(damageIn(shown.rolls)).toEqual(['6d10', '2d6']);
    expect(difficultyIn(shown.rolls, 'save')).toEqual([16]);
  });

  it.each([
    ['en', ['(Levels 11–16)', '**AC:** 12\n\n**HP:** 18\n\n**Damage Threshold:** 3\n\n**Area of Effect:** Sphere, 30 ft.', '30-foot-radius Sphere. Each', 'DC 16 Con', '33 (6d10) Thunder damage']],
    ['de', ['(Stufen 11–16)', '**RK:** 12\n\n**TP:** 18\n\n**Schadensschwellenwert:** 3\n\n**Wirkungsbereich:** Kugel, 30 Fuß', 'Radius von 9 Metern zurück', 'SG-16-Kon', '33 (6W10) Schallschaden']],
  ] as const)('scale the text of a hazard in %s', (locale, texts) => {
    const { description } = ask(pane, { party: partyOf(12), locale }).shown;

    for (const text of texts) {
      expect(description).toContain(text);
    }
  });

  it('leave siege equipment as it is', () => {
    const thrower = entryOf('siege-equipment:brine-thrower');

    expect(ask(thrower, { party: partyOf(20) }).answer).toEqual({});
    expect(thrower.data!.hp).toBe(60);
  });

  it('add the values of siege equipment to a description with facts, once', () => {
    const data = { ac: 14, hp: 60, damageThreshold: 5 };
    const ram = invented('siege-equipment', data, { description: { en: '**Crew:** Two\n**AC:** 14\n\nIt rams.' } });

    expect(ask(ram).answer).toEqual({
      description: '**Crew:** Two\n**AC:** 14\n\n**HP:** 60\n\n**Damage Threshold:** 5\n\nIt rams.',
    });
  });

  it('take the hit points of the object, in the fight as in the facts', () => {
    const description = { en: '**Trigger:** Glass\n\nIt falls.' };
    const { shown } = ask(invented('hazard', { hp: 7, object: { hp: 5 } }, { description }));

    expect(shown.data).toMatchObject({ hp: 5 });
    expect(shown.description).toBe('**Trigger:** Glass\n\n**HP:** 5\n\nIt falls.');
  });

  it.each([
    ['a plain first line', 'Large object\n\n**Crew:** Two', '\n\nIt rams.'],
    ['two facts in a line', '**Crew:** Two **Cargo:** One', '\n\nIt rams.'],
    ['a label without a colon', '**Crew** Two', '\n\nIt rams.'],
    ['a line of only spaces', '**Crew:** Two', '\n \nIt rams.'],
  ])('add the facts behind a head with %s', (_name, head, body) => {
    const ram = invented('siege-equipment', { ac: 14, hp: 60 }, { description: { en: `${head}${body}` } });

    expect(ask(ram).answer.description).toBe(`${head}\n\n**AC:** 14\n\n**HP:** 60\n\nIt rams.`);
  });

  it('do not repeat a fact with its long name', () => {
    const description = { en: '**Armor Class:** 14\n\n**Hit Points:** 60\n\nIt rams.' };

    expect(ask(invented('siege-equipment', { ac: 14, hp: 60 }, { description })).answer).toEqual({});
  });
});

describe('environmental effects', () => {
  const effects = packEntries.filter(({ type }) => type === 'environmental-effect');

  it.each(effects.map(({ id }) => id))('leave %s as it is', (id) => {
    expect(ask(effects.find((effect) => effect.id === id)!, { party: partyOf(11) }).answer).toEqual({});
  });
});
