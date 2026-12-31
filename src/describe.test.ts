import { describe, expect, it } from 'vitest';

import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { armored } from './test/armored';
import { fighter, testHost, wizard } from './test/characters';
import { packEntries } from './test/pack';

describe('describeRolls', () => {
  it('describes a save without DC by its stat in German', () => {
    const [save] = describeRolls(
      { rolls: [{ id: 'save', type: 'save', stat: 'dex' }], character: fighter() },
      testHost({ locale: 'de' }),
    );

    expect(save).toMatchObject({ stat: 'GES', text: 'Rettungswurf GES' });
  });

  it('says how well the character masters a saving throw and a skill', () => {
    const rolls = describeRolls(
      {
        character: fighter({
          entries: [
            { id: 'dnd-2024:class:fighter' },
            { id: 'dnd-2024:skill:arcana', as: 'expertise' },
            { id: 'dnd-2024:skill:history', as: 'proficiency' },
          ],
        }),
      },
      testHost(),
    );
    const proficiencyOf = (id: string) => rolls.find((roll) => roll.id === id)?.proficiency;

    expect(proficiencyOf('save-str')).toBe('proficient');
    expect(proficiencyOf('save-int')).toBe('none');
    expect(proficiencyOf('skill-arcana')).toBe('expertise');
    expect(proficiencyOf('skill-history')).toBe('proficient');
    expect(proficiencyOf('skill-stealth')).toBe('none');
    expect(proficiencyOf('check-str')).toBeUndefined();
  });

  it('notes the properties of a weapon, and its mastery only for those who have it', () => {
    const notesOf = (extra: { id: string; as: string }[]) =>
      describeRolls(
        {
          character: fighter({
            entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:weapon:dagger', as: 'equipped' }, ...extra],
          }),
        },
        testHost({ locale: 'de' }),
      ).find((roll) => roll.id === 'dagger-attack')?.notes;

    expect(notesOf([])).toBe('5 Fuß oder 20/60 Fuß, Finesse, Leicht, Wurfwaffe');
    expect(notesOf([{ id: 'dnd-2024:weapon:dagger', as: 'mastery' }])).toBe(
      '5 Fuß oder 20/60 Fuß, Finesse, Leicht, Wurfwaffe, Einkerben',
    );
  });

  it.each([
    ['of the class', { wis: 17, int: 10 }, 8 + 2 + 3],
    ['of the feat', { wis: 12, int: 16 }, 8 + 2 + 3],
  ])('casts a cantrip from class and feat with the better ability, here that %s', (_, scores, dc) => {
    const sacredFlame = { entries: ['dnd-2024:spell:sacred-flame'] };
    const cleric = fighter({
      values: { ...fighter().values, ...scores },
      entries: [{ id: 'dnd-2024:class:cleric' }, { id: 'dnd-2024:feat:magic-initiate-cleric' }],
      choices: {
        'dnd-2024:class:cleric#cantrips-1': sacredFlame,
        'dnd-2024:feat:magic-initiate-cleric#cantrips': sacredFlame,
        'dnd-2024:feat:magic-initiate-cleric#spellcasting-ability': { options: ['int'] },
      },
    });

    const save = describeRolls({ character: cleric }, testHost()).find(({ id }) => id === 'sacred-flame-save');

    expect(save?.difficulty).toBe(dc);
  });

  it('keeps an unknown damage type as it is', () => {
    const [damage] = describeRolls(
      { rolls: [{ id: 'hit', type: 'damage', dice: '2d6-1', damageType: 'sonic' }] },
      testHost({ locale: 'de' }),
    );

    expect(damage).toMatchObject({ dice: '2d6-1', modifier: -1, text: '2d6-1 sonic' });
  });

  it('describes a check without DC with the dice of the character', () => {
    const [check] = describeRolls(
      { rolls: [{ id: 'climb', type: 'check', stat: 'str', skill: 'dnd-2024:skill:athletics' }], character: fighter() },
      testHost(),
    );

    expect(check).toMatchObject({ dice: '1d20+2', text: '1d20+2', stat: 'STR' });
  });

  it('lists only equipped weapons of a character', () => {
    const rolls = (equipped: boolean) =>
      describeRolls(
        {
          character: fighter({
            entries: [
              { id: 'dnd-2024:class:fighter' },
              equipped ? { id: 'dnd-2024:weapon:longbow', as: 'equipped' } : { id: 'dnd-2024:weapon:longbow' },
            ],
          }),
        },
        testHost(),
      ).map((roll) => roll.id);

    expect(rolls(true)).toContain('longbow-attack');
    expect(rolls(false)).not.toContain('longbow-attack');
  });

  it('applies disadvantage to the dice text', () => {
    const [attack] = describeRolls(
      { rolls: [{ id: 'bite', type: 'attack', stat: 'attack', bonus: 3 }], options: { advantage: 'disadvantage' } },
      testHost(),
    );

    expect(attack!.text).toBe('2d20kl1+3');
  });

  describe('weapon proficiency', () => {
    const attackOf = (draft: Parameters<typeof describeRolls>[0]['character'], weapon: string, extra: Entry[] = []) =>
      describeRolls({ character: draft }, testHost({ extra })).find((roll) => roll.id === `${weapon}-attack`)!.text;

    it('adds no proficiency bonus to a martial weapon of a wizard', () => {
      const draft = wizard({
        entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:weapon:longbow', as: 'equipped' }],
      });

      expect(attackOf(draft, 'longbow')).toBe('2d20kl1+1');
    });

    it('adds the proficiency bonus to a simple weapon of a wizard', () => {
      const draft = wizard({
        entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:weapon:dagger', as: 'equipped' }],
      });

      expect(attackOf(draft, 'dagger')).toBe('1d20+3');
    });

    it('adds the proficiency bonus to a martial weapon of a fighter', () => {
      const draft = fighter({
        entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:weapon:longbow', as: 'equipped' }],
      });

      expect(attackOf(draft, 'longbow')).toBe('1d20+4');
    });

    it('adds the proficiency bonus when a grant makes the character proficient with the weapon', () => {
      const training: Entry = {
        id: 'dnd-2024:feat:test-bow-training',
        type: 'feat',
        name: { en: 'Test Bow Training' },
        grants: [{ type: 'entry', entry: 'dnd-2024:weapon:longbow', as: 'proficiency' }],
      };
      const draft = wizard({
        entries: [
          { id: 'dnd-2024:class:wizard' },
          { id: training.id },
          { id: 'dnd-2024:weapon:longbow', as: 'equipped' },
        ],
      });

      expect(attackOf(draft, 'longbow', [training])).toBe('2d20kl1+3');
    });
  });
});

describe('damage with two hands', () => {
  const rollsOf = (classId: string, weapon: string, level = 1, extra: Entry[] = []) =>
    describeRolls(
      { character: armored({ classId, level, abilities: { str: 16, dex: 16 }, weapons: [weapon] }) },
      testHost({ extra }),
    );
  const damageOf = (classId: string, weapon: string, level = 1, extra: Entry[] = []) =>
    rollsOf(classId, weapon, level, extra).find(({ id }) => id === `${weapon}-attack`)!.damage!;

  it('stands as an alternative behind the damage with one hand', () => {
    expect(damageOf('fighter', 'longsword')).toEqual([
      { id: 'damage', type: 'damage', dice: '1d8+3', modifier: 3, damageType: 'slashing', text: '1d8+3 slashing' },
      {
        id: 'damage-two-handed',
        type: 'damage',
        label: 'Two-Handed',
        alternative: true,
        dice: '1d10+3',
        modifier: 3,
        damageType: 'slashing',
        text: '1d10+3 slashing',
      },
    ]);
  });

  it('is there for every Versatile weapon of the SRD and no other', () => {
    const weapons = packEntries.filter(({ type }) => type === 'weapon');
    const wrong = weapons.filter(({ id, data }) => {
      const slug = id.split(':')[2]!;
      const { versatileDice } = data as { versatileDice?: string };
      const [first, second, ...rest] = damageOf('fighter', slug);
      const expected = versatileDice && `${versatileDice}+3`;
      return rest.length > 0 || second?.dice !== expected || first?.alternative !== undefined;
    });

    expect(weapons.filter(({ data }) => (data as { versatileDice?: string }).versatileDice)).toHaveLength(7);
    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it('uses the Martial Arts die of a monk when it is better', () => {
    expect(damageOf('monk', 'quarterstaff', 5).map(({ dice }) => dice)).toEqual(['1d8+3', '1d8+3']);
  });

  it('replaces only the first of two damages', () => {
    const brand: Entry = {
      id: 'dnd-2024:weapon:glass-brand',
      type: 'weapon',
      name: { en: 'Glass Brand' },
      data: { category: 'martial', properties: ['versatile'], versatileDice: '1d10' },
      rolls: [
        {
          id: 'attack',
          type: 'attack',
          stat: 'str',
          damage: [
            { id: 'damage', type: 'damage', dice: '1d8', stat: 'str', damageType: 'slashing' },
            { id: 'fire', type: 'damage', dice: '1d4', damageType: 'fire' },
          ],
        },
      ],
    };

    const damage = damageOf('fighter', 'glass-brand', 1, [brand]);

    expect(damage.map(({ id, dice, alternative }) => [id, dice, alternative])).toEqual([
      ['damage', '1d8+3', undefined],
      ['damage-two-handed', '1d10+3', true],
      ['fire', '1d4', undefined],
    ]);
  });

  it.each([{ versatileDice: 'd10' }, { versatileDice: 'a lot' }, { versatileDice: 10 }])(
    'is left out when the dice are $versatileDice, and the attack stays',
    ({ versatileDice }) => {
      const withData = (data: object): Entry => ({
        id: 'dnd-2024:weapon:glass-brand',
        type: 'weapon',
        name: { en: 'Glass Brand' },
        data: { category: 'martial', ...data },
        rolls: [
          {
            id: 'attack',
            type: 'attack',
            stat: 'str',
            damage: [{ id: 'damage', type: 'damage', dice: '1d8', stat: 'str', damageType: 'slashing' }],
          },
        ],
      });

      expect(rollsOf('fighter', 'glass-brand', 1, [withData({ versatileDice })])).toEqual(
        rollsOf('fighter', 'glass-brand', 1, [withData({})]),
      );
    },
  );
});

describe('the rolls of the spells', () => {
  const cantrips = packEntries.filter(
    ({ type, data, rolls }) => type === 'spell' && data?.level === 0 && rolls?.some(hasDamage),
  );

  function hasDamage(roll: Roll) {
    return roll.type === 'damage' || (roll.type === 'attack' && roll.damage !== undefined);
  }

  function rollsOf(level: number, slugs: string[], locale?: string) {
    const entries = slugs.map((slug) => ({ id: `dnd-2024:spell:${slug}`, as: 'cantrip' }));
    const character = wizard({ level, entries: [{ id: 'dnd-2024:class:wizard' }, ...entries] });
    return describeRolls({ character }, testHost({ locale }));
  }

  it.each([
    { level: 1, count: 1 },
    { level: 5, count: 2 },
    { level: 11, count: 3 },
    { level: 17, count: 4 },
  ])('give each cantrip the dice of level $level', ({ level, count }) => {
    const slugs = cantrips.map(({ id }) => id.split(':').pop()!);
    const dice = rollsOf(level, slugs)
      .filter(({ entry }) => entry?.startsWith('dnd-2024:spell:'))
      .flatMap((roll) => (roll.type === 'damage' ? [roll] : (roll.damage ?? [])))
      .map((roll) => [roll.dice!.split('d')[0], roll.dice!.match(/d\d+/)![0]]);
    const beams = rollsOf(level, ['eldritch-blast']).find(({ id }) => id === 'eldritch-blast-attack')!;

    expect(cantrips.length).toBeGreaterThan(5);
    expect(new Set(dice.map(([found]) => found))).toEqual(new Set(['1', String(count)]));
    expect(beams.damage).toMatchObject([{ dice: '1d10' }]);
    expect(beams.label).toBe(count === 1 ? 'Eldritch Blast' : `Eldritch Blast (${count} attacks)`);
  });

  it('name the attacks and the healing in German', () => {
    const [beams] = rollsOf(5, ['eldritch-blast'], 'de').filter(({ id }) => id === 'eldritch-blast-attack');
    const healing = rollsOf(5, ['cure-wounds'], 'de').find(({ id }) => id.startsWith('cure-wounds-'))!;

    expect(beams!.label).toBe('Schauriger Strahl (2 Angriffe)');
    expect(healing.damageType).toBe('Heilung');
    expect(healing.text).toMatch(/Heilung$/);
  });

  it('have the spell attack of the character without an entry', () => {
    const found = describeRolls({ character: wizard() }, testHost()).find(({ id }) => id === 'spell-attack')!;

    expect(found).toMatchObject({ type: 'attack', label: 'Spell Attack', stat: 'INT', modifier: 5, dice: '1d20+5' });
    expect(found).not.toHaveProperty('entry');
    expect(describeRolls({ character: fighter() }, testHost()).map(({ id }) => id)).not.toContain('spell-attack');
  });

  it('say that the spell attack is impossible in armor without training', () => {
    const character = armored({ classId: 'wizard', wear: ['plate'] });
    const found = describeRolls({ character }, testHost()).find(({ id }) => id === 'spell-attack')!;

    expect(found.circumstance).toMatchObject({ tone: 'impossible' });
  });
});
