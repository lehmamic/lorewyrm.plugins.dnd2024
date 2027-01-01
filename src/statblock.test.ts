import { describe, expect, it } from 'vitest';

import type { Entry, HostApiV1, StatblockData } from '@lorewyrm/plugin-api';
import { createTestHostApi } from '@lorewyrm/plugin-api/testing';

import { describeStatblock } from './describe-statblock';
import { readStatblock } from './read-statblock';
import { packEntries } from './test/pack';

const entries = packEntries;

const describeIn = (data: StatblockData, locale = 'en') =>
  describeStatblock({ data }, createTestHostApi({ entries, locale }));

const read = (description: string, data: Record<string, unknown> = {}, locale = 'en') =>
  readStatblock({ name: 'Test', description, data }, createTestHostApi({ entries, locale }));

const ability = (score: number, mod: number, save = mod) => ({ score, mod, save });

const warden = {
  size: 'large',
  creatureType: 'construct',
  alignment: 'Neutral',
  ac: 17,
  initiative: 4,
  hp: 85,
  hpDice: '9d10+36',
  speed: { walk: 30, fly: 60, hover: true },
  abilities: {
    str: ability(18, 4, 7),
    dex: ability(12, 1),
    con: ability(18, 4),
    int: ability(7, -2),
    wis: ability(14, 2, 5),
    cha: ability(5, -3),
  },
  saves: { str: 7, wis: 5 },
  skills: { perception: 5 },
  senses: { darkvision: 60, passivePerception: 15 },
  immunities: 'Poison; Poisoned',
  cr: 5,
  xp: 1800,
};

const englishWarden = `Large Construct (Guardian, Old), Neutral

**AC** 17 **Initiative** +4 (14)

**HP** 85 (9d10 + 36)

**Speed** 30 ft., Fly 60 ft. (hover)

|  | Score | MOD | SAVE |
|---|---|---|---|
| Str | 18 | +4 | +7 |

**Skills** Perception +5

**Immunities** Poison; Poisoned

**Senses** Darkvision 60 ft.; Passive Perception 15

**Languages** Understands Common

**Habitat** Ruins

**CR** 5 (XP 1,800; PB +3)

### Traits

***Magic Resistance.*** The warden has Advantage.

### Actions

***Slam.*** *Melee Attack Roll:* +7.

- Push
- Pull

### Mythic Actions

***Rise.*** It stands up.

### Legendary Actions

*Legendary Action Uses: 3.*

***Step.*** It moves.`;

describe('readStatblock', () => {
  it('reads an English stat block without losing unknown parts', () => {
    expect(read(englishWarden, warden)).toEqual({
      size: 'large',
      type: 'Construct (Guardian, Old)',
      alignment: 'Neutral',
      ac: 17,
      initiative: 4,
      hp: 85,
      hpDice: '9d10+36',
      speed: '30 ft., Fly 60 ft. (hover)',
      abilities: {
        str: { score: 18 },
        dex: { score: 12 },
        con: { score: 18 },
        int: { score: 7 },
        wis: { score: 14 },
        cha: { score: 5 },
      },
      saves: ['str', 'wis'],
      skills: [{ id: 'perception', bonus: 5 }],
      immunities: 'Poison; Poisoned',
      senses: 'Darkvision 60 ft.; Passive Perception 15',
      languages: 'Understands Common',
      cr: '5',
      traits:
        '**Habitat** Ruins\n\n***Magic Resistance.*** The warden has Advantage.\n\n**Mythic Actions**\n\n***Rise.*** It stands up.',
      actions: '***Slam.*** *Melee Attack Roll:* +7.\n\n- Push\n- Pull',
      legendaryActions: '*Legendary Action Uses: 3.*\n\n***Step.*** It moves.',
    });
  });

  it('reads a German stat block, also when the locale is English', () => {
    const description = `Großes Konstrukt, neutral

**RK** 17 **Initiative** +1 (11)

**Bewegungsrate** 9 m

**Sinne** Dunkelsicht 18 m

### Merkmale

***Wache.*** Sie schläft nie.

### Legendäre Aktionen

***Schritt.*** Sie bewegt sich.`;

    expect(read(description, { ...warden, initiative: 1 })).toMatchObject({
      type: 'Konstrukt',
      alignment: 'neutral',
      speed: '9 m',
      senses: 'Dunkelsicht 18 m',
      traits: '***Wache.*** Sie schläft nie.',
      legendaryActions: '***Schritt.*** Sie bewegt sich.',
    });
    expect(read(description, { ...warden, initiative: 1 })).not.toHaveProperty('initiative');
  });

  it('reads a header line with a word in italics', () => {
    const description = `Medium Humanoid, Neutral

**AC** 12 **Initiative** +1 (11)

**Immunities** Cold (with *Moss Coat*), *Fog*; Prone **Gear** *Fog Lamp*, Rope

**CR** 1 (XP 200; PB +2)`;

    const statblock = read(description, { cr: 1 });

    expect(statblock).toMatchObject({ immunities: 'Cold (with *Moss Coat*), *Fog*; Prone', gear: '*Fog Lamp*, Rope' });
    expect(statblock).not.toHaveProperty('traits');
  });

  it('keeps the text of a bare entry as traits', () => {
    expect(read('A pale toad of the deep caves.', { ac: 11, hp: 9, cr: '1/4' })).toEqual({
      ac: 11,
      hp: 9,
      cr: '1/4',
      traits: 'A pale toad of the deep caves.',
    });
  });

  it('reads the values of the data when the description has none', () => {
    expect(read('', { ...warden, cr: 0.125, subtypes: ['Guardian'] })).toMatchObject({
      type: 'construct (Guardian)',
      alignment: 'Neutral',
      speed: '30 ft., Fly 60 ft. (hover)',
      senses: 'Darkvision 60 ft., Passive Perception 15',
      cr: '1/8',
    });
  });

  it('reads two sizes and a swarm', () => {
    const facts = '\n\n**AC** 12';

    expect(read(`Medium or Small Humanoid, Neutral${facts}`, { size: ['medium', 'small'] })).toMatchObject({
      size: 'small-or-medium',
      type: 'Humanoid',
    });
    const open = read(`Medium or Large Monstrosity, Neutral${facts}`, { size: ['medium', 'large'] });
    expect(open.size).toBeUndefined();
    expect(open.type).toBe('Medium or Large Monstrosity');
    expect(read(`Large Swarm of Tiny Beasts, Unaligned${facts}`, { size: 'large', swarm: true })).toMatchObject({
      size: 'large',
      type: 'Swarm of Tiny Beasts',
      alignment: 'Unaligned',
    });
  });
});

describe('the text after the separator', () => {
  const englishText = `## The Lantern Keepers

> “It never blinks.”
> — Orla, ferry pilot

**Habitat** Ruins **AC** 99

**Speed** 5 ft.

### Traits

***Old Oath.*** Nobody knows who built it.

### Actions

| 1d4 | Its lantern shows |
|---|---|
| 1 | A door |

---

### Legendary Actions

The tale ends here.`;
  const germanText = `## Die Laternenhüter

> „Sie blinzelt nie.“

**Lebensraum** Ruinen **RK** 99

**Bewegungsrate** 1 m

### Merkmale

***Alter Eid.*** Niemand weiß, wer sie gebaut hat.

### Aktionen

| 1W4 | Ihre Laterne zeigt |
|---|---|
| 1 | Eine Tür |

---

### Legendäre Aktionen

Hier endet die Geschichte.`;

  it('does not belong to a stat block of the pack', () => {
    const monsters = entries.filter((entry) => entry.type === 'monster');
    expect(monsters.length).toBeGreaterThan(0);
    for (const [locale, text] of [
      ['en', englishText],
      ['de', germanText],
    ] as const) {
      const host = createTestHostApi({ entries, locale });
      for (const { id, description, data } of monsters) {
        const statblock = description![locale]!;
        const readWith = (after: string) =>
          readStatblock({ name: 'Test', description: `${statblock}${after}`, data }, host);
        expect(readWith(`\n\n---\n\n${text}`), `${id} ${locale}`).toEqual(readWith(''));
      }
    }
  });

  it.each([
    ['more blank lines and spaces', '\n \n\n --- \n\n\n'],
    ['nothing after it', '\n\n---'],
    ['a line break after it', '\n\n---\n'],
  ])('is found with %s', (_, separator) => {
    const after = separator.endsWith('\n\n') ? englishText : '';

    expect(read(`${englishWarden}${separator}${after}`, warden)).toEqual(read(englishWarden, warden));
  });

  it('leaves only the data when nothing stands before the separator', () => {
    expect(read(`---\n\n${englishText}`, warden)).toEqual(read('', warden));
  });

  it('starts only after a separator that is a paragraph of its own', () => {
    expect(read('A pale toad.\n---\nIt sings.').traits).toBe('A pale toad.\n---\nIt sings.');
    expect(read('A pale toad.\n\n--- It sings.').traits).toBe('A pale toad.\n\n--- It sings.');
  });
});

describe('stat blocks of the pack', () => {
  const monsters = entries.filter((entry) => entry.type === 'monster');

  it.each(['en', 'de'] as const)('leaves no header line in the traits (%s)', (locale) => {
    const host = createTestHostApi({ entries, locale });
    const left = monsters.flatMap(({ id, description, data }) => {
      const text = description?.[locale] ?? '';
      const header = text.split('\n### ')[0]!.split('\n').filter(Boolean);
      const traits = String(readStatblock({ name: 'Test', description: text, data }, host).traits ?? '').split('\n');
      return header.filter((line) => traits.includes(line)).map((line) => `${id}: ${line}`);
    });

    expect(monsters.length).toBeGreaterThan(300);
    expect(left).toEqual([]);
  });
});

describe('describeStatblock', () => {
  it.each([
    ['0', 10, 2],
    ['1/8', 25, 2],
    ['4', 1100, 2],
    ['5', 1800, 3],
    ['17', 18000, 6],
    ['30', 155000, 9],
  ])('derives XP and proficiency bonus of challenge rating %s', (cr, xp, proficiencyBonus) => {
    expect(describeIn({ cr }).values).toMatchObject({ xp, proficiencyBonus });
  });

  it('adds the proficiency bonus to a proficient save only', () => {
    const { scores } = describeIn({ cr: '5', abilities: { str: { score: 18 }, cha: { score: 5 } }, saves: ['str'] });

    expect(scores).toEqual([
      { id: 'str', label: 'STR', score: 18, modifier: 4, save: 7 },
      { id: 'cha', label: 'CHA', score: 5, modifier: -3, save: -3 },
    ]);
  });

  it('suggests skill bonuses with proficiency and expertise', () => {
    const { suggestions } = describeIn({ cr: '5', abilities: { dex: { score: 16 } } });

    expect(suggestions!.skills).toMatchObject({
      stealth: { proficient: 6, expert: 9 },
      arcana: { proficient: 3, expert: 6 },
    });
  });

  it('shows a stat block in German', () => {
    const view = describeIn(
      {
        size: 'medium',
        type: 'Humanoide',
        alignment: 'neutral',
        ac: 12,
        hp: 11,
        hpDice: '2d8+2',
        skills: [{ id: 'stealth', bonus: 6 }],
        cr: '10',
        actions: '***Biss.***',
      },
      'de',
    );

    expect(view).toMatchObject({
      subtitle: 'Mittelgroß, Humanoide, neutral',
      summary: 'HG 10 · 5.900 EP',
      facts: [
        { label: 'RK', value: '12' },
        { label: 'Initiative', value: '+0 (10)' },
        { label: 'TP', value: '11 (2W8+2)' },
        { label: 'Fertigkeiten', value: 'Heimlichkeit +6' },
        { label: 'HG', value: '10 (5.900 EP; ÜB +4)' },
      ],
      sections: [{ id: 'actions', label: 'Aktionen', text: '***Biss.***' }],
    });
  });

  it('describes a stat block without any value', () => {
    expect(describeIn({})).toMatchObject({ summary: '', scores: [], sections: [], values: { proficiencyBonus: 2 } });
  });
});

describe('the stat blocks of the SRD', () => {
  const monsters = entries.filter(({ type }) => type === 'monster');
  const hosts: Record<string, HostApiV1> = {
    en: createTestHostApi({ entries, locale: 'en' }),
    de: createTestHostApi({ entries, locale: 'de' }),
  };
  const statblockOf = ({ id, description, data }: Entry, locale: string) => {
    const host = hosts[locale]!;
    return describeStatblock({ data: readStatblock({ name: id, description: description![locale], data }, host) }, host);
  };

  it.each(['en', 'de'])('show the saving throws that the text names in %s', (locale) => {
    const inText = ({ description }: Entry) =>
      [...description![locale]!.matchAll(/^\|[^|]+\|\s*\d+\s*\|[^|]+\|\s*([+−]\d+)\s*\|$/gm)].map(([, save]) =>
        Number(save!.replace('−', '-')),
      );
    const wrong = monsters.filter(
      (entry) => String(statblockOf(entry, locale).scores.map(({ save }) => save)) !== String(inText(entry)),
    );

    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it('have no saving throw proficiency of Intelligence for the young white dragon', () => {
    const dragon = monsters.find(({ id }) => id === 'dnd-2024:monster:young-white-dragon')!;

    expect(statblockOf(dragon, 'en').scores.find(({ id }) => id === 'int')).toMatchObject({ modifier: -2, save: -2 });
  });

  it.each([
    ['en', /XP ([\d,]*\d),? or ([\d,]*\d) in lair/, 'XP', ', or', 'in lair'],
    ['de', /EP\s([\d.]+) oder ([\d.]+) im Hort/, 'EP', ' oder', 'im Hort'],
  ])('show the XP in the lair in %s', (locale, pattern, unit, or, place) => {
    const inLair = monsters.flatMap((entry) => {
      const [, xp, more] = pattern.exec(entry.description![locale]!) ?? [];
      return xp ? [{ view: statblockOf(entry, locale), expected: `${xp} ${unit}${or} ${more} ${place}` }] : [];
    });

    expect(inLair).toHaveLength(27);
    for (const { view, expected } of inLair) {
      expect(view.summary).toMatch(new RegExp(`· ${expected}$`));
      expect(view.facts.at(-1)!.value).toContain(`(${expected}; `);
    }
  });
});

describe('the XP in the lair', () => {
  const experienceOf = (data: StatblockData) => describeIn({ cr: '10', ...data }).summary;

  it('is read from the entry', () => {
    expect(read('', { cr: 10, xp: 5900, xpInLair: 7200 })).toMatchObject({ cr: '10', xpInLair: 7200 });
  });

  it.each([5900, 100, 0])('is left out when %s is not more than elsewhere', (xpInLair) => {
    expect(experienceOf({ xpInLair })).toBe('CR 10 · 5,900 XP');
  });

  it.each([
    [{}, ''],
    [{ cr: 'none' }, 'CR None · 0 XP'],
    [{ cr: '0-without-xp' }, 'CR 0 · 0 XP'],
  ])('is left out without XP elsewhere, with %j', (data, summary) => {
    expect(describeIn({ ...data, xpInLair: 7200 }).summary).toBe(summary);
  });
});
