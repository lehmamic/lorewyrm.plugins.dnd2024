import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const id = (local: string) => (local.startsWith('demo:') ? local : `dnd-2024:${local}`);
const text = (en: string) => ({ en, de: `${en} (de)` });

type Blocks = Parameters<typeof leveled>[0];
type Sheet = {
  picks?: Record<string, string[]>;
  given?: Record<string, string | undefined>;
  extra?: Entry[];
  locale?: string;
  play?: CharacterDraft['play'];
};

function sheetOf(blocks: Blocks, { picks = {}, given = {}, extra = [], locale, play }: Sheet = {}) {
  const choices = Object.entries(picks).map(([key, picked]) => [
    id(key),
    picked.some((pick) => pick.includes(':')) ? { entries: picked.map(id) } : { options: picked },
  ]);
  const plain = leveled(blocks, { choices: Object.fromEntries(choices), play });
  const added = Object.entries(given).map(([local, as]) => ({ id: id(local), ...(as ? { as } : {}) }));
  const character = { ...plain, entries: [...plain.entries, ...added] };
  const host = testHost({ extra, locale });
  const rolls = describeRolls({ character }, host);
  const shown = (spell: string) =>
    rolls
      .filter(({ entry }) => entry === id(`spell:${spell}`))
      .map(({ label, text: own, damage = [], alternative }) =>
        [`${label}${alternative ? ' or' : ''}:`, own, ...damage.map((part) => (part.label ? `[${part.label}] ${part.text}` : part.text))].join(' '),
      );
  const actionRolls = (spell: string) =>
    (deriveStats(character, host).actions ?? [])
      .filter(({ entry }) => entry === id(`spell:${spell}`))
      .map(({ rolls: ids = [] }) => ids);
  return { rolls, shown, actionRolls };
}

const prepared = (...slugs: string[]) => Object.fromEntries(slugs.map((slug) => [`spell:${slug}`, 'prepared']));

describe('a spell of a character with only pact slots', () => {
  it.each([
    [3, ['Hellish Rebuke: DC 13 DEX', 'Level 2: 3d10 fire']],
    [5, ['Hellish Rebuke: DC 14 DEX', 'Level 3: 4d10 fire']],
    [7, ['Hellish Rebuke: DC 14 DEX', 'Level 4: 5d10 fire']],
    [9, ['Hellish Rebuke: DC 15 DEX', 'Level 5: 6d10 fire']],
    [20, ['Hellish Rebuke: DC 17 DEX', 'Level 5: 6d10 fire']],
  ])('has at level %i the dice of the pact slots', (level, expected) => {
    const picks = { 'class:warlock#prepared-spells-1': ['spell:hellish-rebuke'] };

    expect(sheetOf([['warlock', level]], { picks }).shown('hellish-rebuke')).toEqual(expected);
  });

  it.each([1, 2])('has at level %i the dice of the spell, because the slots have its level', (level) => {
    const { shown } = sheetOf([['warlock', level]], { given: prepared('hellish-rebuke') });

    expect(shown('hellish-rebuke')).toEqual(['Hellish Rebuke: DC 13 DEX', 'Hellish Rebuke: 2d10 fire']);
  });

  it('counts the spells of the subclass, healing, and attacks', () => {
    const { shown } = sheetOf([['warlock', 17]], {
      picks: { 'class:warlock#subclass': ['subclass:fiend-patron'] },
      given: prepared('cure-wounds', 'chromatic-orb', 'vampiric-touch'),
    });

    expect(shown('burning-hands')).toEqual(['Burning Hands: DC 17 DEX', 'Level 5: 7d6 fire']);
    expect(shown('fireball')).toEqual(['Fireball: DC 17 DEX', 'Level 5: 10d6 fire']);
    expect(shown('wall-of-fire')).toEqual(['Wall of Fire: DC 17 DEX', 'Level 5: 6d8 fire', 'Level 5: 6d8 fire']);
    expect(shown('cure-wounds')).toEqual(['Level 5: 10d8+3 healing']);
    expect(shown('vampiric-touch')).toEqual(['Vampiric Touch: 1d20+9 [Level 5] 5d6 necrotic']);
  });

  it('is the same beside a class without spells', () => {
    const { shown } = sheetOf([['fighter', 1], ['warlock', 5]], { given: prepared('hellish-rebuke') });

    expect(shown('hellish-rebuke')).toEqual(['Hellish Rebuke: DC 14 DEX', 'Level 3: 4d10 fire']);
  });

  it('keeps cantrips and spells that a slot does not change', () => {
    const { shown } = sheetOf([['warlock', 5]], { given: { 'spell:poison-spray': 'cantrip', ...prepared('scorching-ray') } });

    expect(shown('poison-spray')).toEqual(['Poison Spray: 1d20+6 2d12 poison']);
    expect(shown('scorching-ray')).toEqual(['Scorching Ray: 1d20+6 2d6 fire']);
  });

  it('keeps Mystic Arcanum and spells at will at the level of the spell', () => {
    const { shown } = sheetOf([['warlock', 17]], {
      picks: { 'feature:warlock-mystic-arcanum#arcanum-6': ['spell:circle-of-death'] },
      given: { 'spell:thunderwave': 'at-will' },
    });

    expect(shown('circle-of-death')).toEqual(['Circle of Death: DC 17 CON', 'Circle of Death: 8d8 necrotic']);
    expect(shown('thunderwave')).toEqual(['Thunderwave: DC 17 CON', 'Thunderwave: 2d8 thunder']);
  });

  it('counts the damage that a spell adds to a weapon', () => {
    const spell: Entry = {
      id: 'dnd-2024:spell:glass-blade',
      type: 'spell',
      name: text('Glass Blade'),
      data: {
        level: 1,
        actions: [
          {
            id: 'glass-blade',
            text: text('Glass.'),
            withWeapon: {
              weapons: ['dnd-2024:weapon:club'],
              damage: {
                count: { kind: 'fixed', amount: 1 },
                die: { kind: 'fixed', amount: 8 },
                scaling: { kind: 'slot', dice: '1d8', baseLevel: 1 },
              },
            },
          },
        ],
      },
    };
    const given = { ...prepared('glass-blade'), 'weapon:club': 'equipped' };
    const { shown } = sheetOf([['warlock', 5], ['sorcerer', 1]], { given, extra: [spell] });

    expect(shown('glass-blade')).toEqual([
      'Club (Glass Blade) (Level 1): 1d20+5 1d8+2 bludgeoning',
      'Club (Glass Blade) (Level 3): 1d20+5 3d8+2 bludgeoning',
    ]);
  });

  describe('with a source that casts without a slot', () => {
    const burningHands = id('spell:burning-hands');
    const rod: Entry = {
      id: 'dnd-2024:magic-item:glass-rod',
      type: 'magic-item',
      name: text('Glass Rod'),
      data: { category: 'wondrous' },
      grants: [{ type: 'entry', entry: burningHands, as: 'always-prepared' }],
    };
    const art: Entry = {
      id: 'dnd-2024:feature:glass-art',
      type: 'feature',
      name: text('Glass Art'),
      data: { actions: [{ id: 'glass-art', text: text('Glass.'), spell: burningHands }] },
    };

    it('has only the level of the spell for the spell of an item', () => {
      const { shown } = sheetOf([['warlock', 5]], { given: { 'magic-item:glass-rod': 'equipped' }, extra: [rod] });

      expect(shown('burning-hands')).toEqual(['Burning Hands: DC 14 DEX', 'Burning Hands: 3d6 fire']);
    });

    it('has the level of the spell beside that of the slots when an action casts it', () => {
      const given = { ...prepared('burning-hands'), 'feature:glass-art': undefined };
      const { shown } = sheetOf([['warlock', 5]], { given, extra: [art] });

      expect(shown('burning-hands')).toEqual([
        'Burning Hands (Level 1): DC 14 DEX 3d6 fire',
        'Burning Hands (Level 3): DC 14 DEX 5d6 fire',
      ]);
    });
  });

  it('changes the bonus of an action of a spell', () => {
    expect(sheetOf([['warlock', 5]], { given: prepared('magic-weapon') }).shown('magic-weapon')).toEqual([
      'Magic Weapon (Level 3): 2',
    ]);
  });

  it('follows a level of the slots that the player sets', () => {
    const { shown } = sheetOf([['warlock', 1]], {
      given: prepared('hellish-rebuke'),
      play: { overrides: { pactSlotLevel: 4 } },
    });

    expect(shown('hellish-rebuke')).toEqual(['Hellish Rebuke: DC 13 DEX', 'Level 4: 5d10 fire']);
  });
});

describe('a spell that a feat or species gives to a character with pact slots', () => {
  const given = { 'feat:magic-initiate-wizard': undefined };
  const picks = { 'feat:magic-initiate-wizard#level-1-spell': ['spell:burning-hands'] };

  it('has the free casting and the one with a slot, each with its level', () => {
    const { shown, actionRolls } = sheetOf([['warlock', 5]], { given, picks });

    expect(shown('burning-hands')).toEqual([
      'Burning Hands (Level 1): DC 14 DEX 3d6 fire',
      'Burning Hands (Level 3): DC 14 DEX 5d6 fire',
    ]);
    expect(actionRolls('burning-hands')).toEqual([
      ['burning-hands-save', 'burning-hands-save-level-3'],
    ]);
  });

  it('shows healing with the higher slot as an alternative', () => {
    const { shown } = sheetOf([['warlock', 5]], {
      given: { 'feat:magic-initiate-cleric': undefined },
      picks: {
        'feat:magic-initiate-cleric#level-1-spell': ['spell:cure-wounds'],
        'feat:magic-initiate-cleric#spellcasting-ability': ['wis'],
      },
    });

    expect(shown('cure-wounds')).toEqual([
      'Level 1: 2d8+3 healing',
      'Level 3 or: 6d8+3 healing',
    ]);
  });

  it('has one line while the slots have the level of the spell', () => {
    expect(sheetOf([['warlock', 2]], { given, picks }).shown('burning-hands')).toEqual([
      'Burning Hands: DC 13 DEX', 'Burning Hands: 3d6 fire',
    ]);
  });

  it('has both for the spell of a tiefling', () => {
    const { shown } = sheetOf([['warlock', 5]], {
      given: { 'species:tiefling': undefined },
      picks: { 'species:tiefling#legacy': ['infernal'], 'species:tiefling#spellcasting-ability': ['cha'] },
    });

    expect(shown('hellish-rebuke')).toEqual([
      'Hellish Rebuke (Level 1): DC 14 DEX 2d10 fire',
      'Hellish Rebuke (Level 3): DC 14 DEX 4d10 fire',
    ]);
  });
});

describe('a spell of a character with pact slots and other slots', () => {
  const both = (warlock: number, sorcerer: number, more: Sheet = {}) =>
    sheetOf([['warlock', warlock], ['sorcerer', sorcerer]], more);

  it('has a line for each kind of slot, with its level', () => {
    const { shown } = both(5, 1, { given: prepared('hellish-rebuke') });

    expect(shown('hellish-rebuke')).toEqual([
      'Hellish Rebuke (Level 1): DC 14 DEX 2d10 fire',
      'Hellish Rebuke (Level 3): DC 14 DEX 4d10 fire',
    ]);
  });

  it('names the level in German too', () => {
    const { shown } = both(5, 1, { given: prepared('hellish-rebuke'), locale: 'de' });

    expect(shown('hellish-rebuke').map((line) => line.split(':')[0])).toEqual([
      'Höllischer Tadel (1. Grad)',
      'Höllischer Tadel (3. Grad)',
    ]);
  });

  it('has only the pact slots where the other slots are too low', () => {
    expect(both(5, 1, { given: prepared('shatter') }).shown('shatter')).toEqual([
      'Shatter: DC 14 CON',
      'Level 3: 4d8 thunder',
    ]);
  });

  it('has only the other slots where the pact slots are too low', () => {
    expect(both(1, 5, { given: prepared('fireball') }).shown('fireball')).toEqual([
      'Fireball: DC 14 DEX',
      'Level 3: 8d6 fire',
    ]);
  });

  it('names class and level when both classes have the spell', () => {
    const { shown, actionRolls } = both(5, 1, {
      picks: {
        'class:warlock#prepared-spells-1': ['spell:burning-hands'],
        'class:sorcerer#prepared-spells-1': ['spell:burning-hands'],
      },
    });

    expect(shown('burning-hands')).toEqual([
      'Burning Hands (Warlock, Level 1): DC 14 DEX 3d6 fire',
      'Burning Hands (Warlock, Level 3): DC 14 DEX 5d6 fire',
      'Burning Hands (Sorcerer, Level 1): DC 14 DEX 3d6 fire',
      'Burning Hands (Sorcerer, Level 3): DC 14 DEX 5d6 fire',
    ]);
    expect(actionRolls('burning-hands').map(({ length }) => length)).toEqual([2, 2]);
  });
});

describe('a spell of a character without pact slots', () => {
  it('keeps the level of the spell', () => {
    const { shown } = sheetOf([['wizard', 9], ['cleric', 1]], { given: prepared('burning-hands') });

    expect(shown('burning-hands')).toEqual(['Burning Hands: DC 13 DEX', 'Burning Hands: 3d6 fire']);
  });
});

describe('a spell with dice that only some slots raise', () => {
  const spell: Entry = {
    id: 'dnd-2024:spell:glass-edge',
    type: 'spell',
    name: text('Glass Edge'),
    data: { level: 1 },
    rolls: [
      {
        id: 'damage',
        type: 'damage',
        dice: '1d4',
        damageType: 'fire',
        data: { scaling: { kind: 'slot-levels', dice: '1d4', levels: [3, 5] } },
      },
    ],
  };
  const at = (warlock: number) =>
    sheetOf([['warlock', warlock], ['sorcerer', 1]], { given: prepared('glass-edge'), extra: [spell] }).shown('glass-edge');

  it('has one line for slots with the same dice', () => {
    expect(at(3)).toEqual(['Level 1: 1d4 fire']);
    expect(at(5)).toEqual(['Level 1: 1d4 fire', 'Level 3 or: 2d4 fire']);
  });
});
