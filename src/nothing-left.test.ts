import { describe, expect, it } from 'vitest';

import type { CharacterDraft, ChoiceSelection, Entry, StepRequest } from '@lorewyrm/plugin-api';

import { validateChoices } from './choices';
import { deriveStats } from './stats';
import { appWith } from './test/app';
import { testHost } from './test/characters';
import { keptOf } from './test/kept';
import { leveled } from './test/leveled';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const withIds = (choices: Record<string, ChoiceSelection>) =>
  Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection]));

const srdApp = appWith([]);

function rising({ choices, level, ...character }: CharacterDraft): CharacterDraft {
  const { [`level-up@${level}#class`]: last, ...others } = choices;
  return { ...character, level, choices: { ...others, ...(last ? { 'level-up#class': last } : {}) } };
}

function ask(character: CharacterDraft, key: string, request?: Omit<StepRequest, 'character'>, app = srdApp) {
  const step = request ? { ...request, character } : { workflow: 'level-up', step: 'features', character: rising(character) };
  const { choices = [], issues } = app.at(step);
  return {
    choice: choices.find((offered) => offered.key === id(key))?.choice,
    codes: issues.filter(({ choice }) => choice === id(key)).map(({ code }) => code),
  };
}

describe('an ability score increase', () => {
  const increase = 'feat:grappler#ability-score';
  const fighter = (str: number, dex: number, assign?: Record<string, number>) =>
    leveled([['fighter', 8]], {
      values: { str, dex, con: 14, int: 10, wis: 10, cha: 10 },
      choices: withIds({
        'class:fighter#feat-8': picks('feat:grappler'),
        ...(assign ? { [increase]: { assign } } : {}),
      }),
    });

  it('is not asked for when every score of the feat is 20', () => {
    const character = fighter(20, 20);

    expect(ask(character, increase)).toEqual({ choice: undefined, codes: [] });
    expect(ask(character, 'class:fighter#feat-8').codes).toEqual([]);
    expect(deriveStats(character, testHost()).values).toMatchObject({ str: 20, dex: 20 });
  });

  it('stays valid in the finished character', () => {
    const character = fighter(20, 20);
    const request = { workflow: 'change-choices', step: 'class', kept: keptOf(character) };

    expect(ask(character, increase, request).codes).toEqual([]);
    expect(validateChoices(character, testHost()).filter(({ choice }) => choice === id(increase))).toEqual([]);
  });

  it('takes no points for an ability that the feat does not name', () => {
    const character = fighter(20, 20, { int: 2 });

    expect(ask(character, increase).codes).toEqual(['pattern-mismatch']);
    expect(ask(fighter(20, 20, { str: 1 }), increase).codes).toEqual([]);
  });

  it('never raises a score above 20', () => {
    expect(deriveStats(fighter(20, 20, { str: 1 }), testHost()).values.str).toBe(20);
    expect(ask(fighter(20, 19, { str: 1 }), increase).codes).toEqual(['score-too-high']);
  });

  it('is still asked for while one score is below 20', () => {
    expect(ask(fighter(20, 19), increase).codes).toEqual(['missing']);
    expect(ask(fighter(20, 19, { dex: 1 }), increase).codes).toEqual([]);
  });

  it('asks for the one point that is left of two', () => {
    const abilities = 'feat:ability-score-improvement#abilities';
    const improved = (con: number, wis: number, assign?: Record<string, number>) =>
      leveled([['fighter', 8]], {
        values: { str: 20, dex: 20, con, int: 20, wis, cha: 20 },
        choices: withIds({
          'class:fighter#feat-8': picks('feat:ability-score-improvement'),
          ...(assign ? { [abilities]: { assign } } : {}),
        }),
      });

    expect(ask(improved(19, 20), abilities).choice).toMatchObject({ patterns: [[1]] });
    expect(ask(improved(19, 20, { con: 1 }), abilities).codes).toEqual([]);
    expect(ask(improved(19, 20, { con: 2 }), abilities).codes).toEqual(['pattern-mismatch']);
    expect(ask(improved(19, 19), abilities).choice).toMatchObject({ patterns: [[2], [1, 1]] });
    expect(ask(improved(19, 19, { con: 1 }), abilities).codes).toEqual(['pattern-mismatch']);
    expect(ask(improved(19, 19, { con: 1, wis: 1 }), abilities).codes).toEqual([]);
  });
});

describe('the second Fighting Style of the Champion', () => {
  const second = 'feature:champion-additional-fighting-style#fighting-style';
  const styles = ['archery', 'defense', 'great-weapon-fighting', 'two-weapon-fighting'].map((slug) => `feat:${slug}`);
  const glassStyle: Entry = {
    id: id('feat:glass-style'),
    type: 'feat',
    name: { en: 'Glass Style' },
    tags: ['fighting-style'],
    data: { category: 'fighting-style' },
  };
  const held: Entry = {
    id: id('feature:glass-training'),
    type: 'feature',
    name: { en: 'Glass Training' },
    grants: [styles[2]!, styles[3]!].map((style) => ({ type: 'entry', entry: id(style) })),
  };
  const champion = (choices: Record<string, ChoiceSelection> = {}): CharacterDraft => {
    const draft = leveled([['ranger', 2], ['fighter', 7]], {
      choices: withIds({
        'feature:ranger-fighting-style#fighting-style': { options: ['feat'] },
        'feature:ranger-fighting-style#fighting-style-feat': picks(styles[0]!),
        'feature:fighter-fighting-style#fighting-style': picks(styles[1]!),
        'class:fighter#subclass': picks('subclass:champion'),
        ...choices,
      }),
    });
    return { ...draft, entries: [...draft.entries, { id: held.id }] };
  };

  it('is not asked for when the character has all four of the SRD', () => {
    expect(ask(champion(), second, undefined, appWith([held]))).toEqual({ choice: undefined, codes: [] });
  });

  it('is asked for while a content pack has another one', () => {
    const app = appWith([held, glassStyle]);

    expect(ask(champion(), second, undefined, app).codes).toEqual(['missing']);
    expect(ask(champion({ [second]: picks('feat:glass-style') }), second, undefined, app).codes).toEqual([]);
  });

  it('does not stop a change of the finished character when a book brings another one', () => {
    const character = champion();
    const request = { workflow: 'change-choices', step: 'class', kept: keptOf(character) };

    expect(ask(character, second, request, appWith([held, glassStyle])).codes).toEqual([]);
  });
});

describe('Spell Mastery', () => {
  const key = 'feature:wizard-spell-mastery#level-1-spell';
  const wizard = (choices: Record<string, ChoiceSelection> = {}) =>
    leveled([['wizard', 18]], {
      choices: withIds({
        'class:wizard#spellbook-1': picks('spell:magic-missile'),
        ...choices,
      }),
    });
  const request = { workflow: 'create', step: 'spells' };

  it('asks for the level 1 spell when the spellbook has one, also without a level 2 spell', () => {
    const open = ask(wizard(), key, request);
    const done = ask(wizard({ [key]: picks('spell:magic-missile') }), key, request);

    expect(open).toMatchObject({ choice: { count: 1 }, codes: ['missing'] });
    expect(done.codes).toEqual([]);
  });
});

describe('the Expertise of a Rogue', () => {
  const key = 'feature:rogue-expertise#expertise';
  const later = 'feature:rogue-expertise#expertise-6';
  const scout = (skills: string[], choices: Record<string, ChoiceSelection> = {}, rogue = 1, ranger = 2) =>
    leveled([['ranger', ranger], ['rogue', rogue]], {
      choices: withIds({
        'class:ranger#skills': picks('skill:stealth', 'skill:perception', 'skill:survival'),
        'feature:ranger-deft-explorer#expertise': picks('skill:stealth'),
        'class:rogue#multiclass-skill': picks(...skills),
        ...choices,
      }),
    });

  it('asks for two skills while two are left', () => {
    expect(ask(scout(['skill:acrobatics']), key).choice).toMatchObject({ count: 2 });
  });

  it('asks for two skills while the class still gives one', () => {
    const draft = scout([], { 'class:ranger#skills': picks('skill:stealth', 'skill:perception') });

    expect(ask(draft, key).choice).toMatchObject({ count: 2 });
  });

  it('refuses a skill that a change takes away, also when the choice was short before', () => {
    const own = { [key]: picks('skill:acrobatics') };
    const stored = scout(['skill:acrobatics'], own);
    const request = { workflow: 'change-choices', step: 'class', kept: keptOf(stored) };

    expect(ask(stored, key, request).codes).toEqual([]);
    expect(ask(scout(['skill:sleight-of-hand'], own), key, request).codes).toEqual(['not-allowed']);
  });

  it('asks for the only skill that is left when the class has no further skill to give', () => {
    const ofRogue = [
      ...['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation'],
      ...['perception', 'persuasion', 'sleight-of-hand', 'stealth'],
    ];
    const held = (slug: string, as: string) => ({ id: id(`skill:${slug}`), as });
    const draft = leveled([['rogue', 1]], {
      entries: [
        { id: id('class:rogue') },
        ...ofRogue.map((slug) => held(slug, 'proficiency')),
        ...ofRogue.slice(1).map((slug) => held(slug, 'expertise')),
      ],
    });
    const { choices = [] } = srdApp.at({ workflow: 'create', step: 'class', character: draft });

    expect(choices.find((offered) => offered.key === id(key))?.choice).toMatchObject({ count: 1 });
  });

  it('asks for the only skill that is left', () => {
    const few = (...own: string[]) =>
      scout(
        ['skill:acrobatics'],
        {
          'feature:ranger-expertise#expertise': picks('skill:perception', 'skill:survival'),
          ...(own.length > 0 ? { [key]: picks(...own) } : {}),
        },
        1,
        9,
      );

    expect(ask(few(), key)).toMatchObject({ choice: { count: 1 }, codes: ['missing'] });
    expect(ask(few('skill:acrobatics'), key).codes).toEqual([]);
  });

  it('asks only for what the first two picks leave at Rogue level 6', () => {
    const first = { [key]: picks('skill:perception', 'skill:survival') };
    const one = scout(['skill:acrobatics'], first, 6);
    const done = scout(['skill:acrobatics'], { ...first, [later]: picks('skill:acrobatics') }, 6);

    expect(ask(one, later).choice).toMatchObject({ count: 1 });
    expect(ask(done, later).codes).toEqual([]);
  });
});
