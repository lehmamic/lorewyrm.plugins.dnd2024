import { type CharacterDraft, type Entry, isLimitBroken, type StepRequest } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { keptOf, keptOfLevelUp } from './test/kept';
import { leveled } from './test/leveled';
import { pack, packEntries } from './test/pack';
import { ofType } from './test/play-every-subclass';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const classId = (slug: string) => id(`class:${slug}`);
const picks = (...slugs: string[]) => ({ entries: slugs.map(classId) });
const key = 'level-up#class';
const allFrom = (score: number) => ({ str: score, dex: score, con: score, int: score, wis: score, cha: score });

const tinker: Entry = {
  id: classId('tinker'),
  type: 'class',
  name: { en: 'Tinker', de: 'Tüftler' },
  data: {
    hitDie: 8,
    savingThrows: ['int', 'con'],
    multiclass: {
      prerequisites: { value: 'int', min: 13 },
      grants: [{ type: 'entry', entry: id('proficiency:light-armor'), as: 'proficiency' }],
      choices: [
        { id: 'multiclass-skill', type: 'pick', count: 2, label: { en: 'Skills' }, from: { types: ['skill'] } },
      ],
    },
  },
};
const wanderer: Entry = {
  id: classId('wanderer'),
  type: 'class',
  name: { en: 'Wanderer' },
  data: { hitDie: 8, savingThrows: ['str', 'dex'] },
};

function classStep(character: CharacterDraft, { locale, kept }: { locale?: string; kept?: StepRequest['kept'] } = {}) {
  const host = testHost({ extra: [tinker, wanderer], locale });
  const request = { workflow: 'level-up', step: 'class', character, kept };
  const { choices = [], states = {} } = options(request, host);
  const { limits = [], ...state } = states[key]!;
  const lockOf = (slug: string) =>
    limits.find((limit) => limit.options.includes(classId(slug)) && isLimitBroken(limit, [classId(slug)]))?.reason;
  return { choice: choices[0]!.choice, state, lockOf, issues: validateStep(request, host) };
}

function rising(
  blocks: Parameters<typeof leveled>[0],
  values: Record<string, number>,
  slug?: string,
): CharacterDraft & { level: number } {
  const character = leveled(blocks, { values });
  const level = character.level! + 1;
  return { ...character, level, choices: { ...character.choices, ...(slug ? { [key]: picks(slug) } : {}) } };
}

describe('the step of the class', () => {
  it('is the first one of a level-up', () => {
    expect(pack.workflows!.find((workflow) => workflow.id === 'level-up')!.steps[0]).toMatchObject({ id: 'class' });
  });

  it('goes on with the only class when nothing is picked', () => {
    const character = rising([['fighter', 1]], allFrom(13));
    const { choice, state, issues } = classStep(character);

    expect(choice).toMatchObject({ type: 'pick', count: 1, optional: true, from: { types: ['class'] } });
    expect(issues).toEqual([]);
    expect(state.description).toContain('Fighter is preselected and rises to level 2');
    expect(state.options![classId('fighter')]).toEqual({
      recommended: true,
      group: { order: 1, label: 'Your classes' },
      description: 'Rises from level 1 to level 2.',
    });
    expect(deriveStats(character, testHost()).entries).toContainEqual(
      expect.objectContaining({ id: id('feature:fighter-action-surge') }),
    );
  });

  it('asks for the class as soon as there are several, and suggests the last one', () => {
    const character = rising(
      [
        ['fighter', 2],
        ['wizard', 1],
      ],
      allFrom(13),
    );
    const { choice, state, issues } = classStep(character);

    expect(choice).not.toHaveProperty('optional');
    expect(issues.map(({ code, choice: at }) => [code, at])).toEqual([['missing', key]]);
    expect(state.suggestion?.selection).toEqual(picks('wizard'));
    const others = ['hit-points', 'features', 'spells'].map((step) => {
      const request = { workflow: 'level-up', step, character };
      return [options(request, testHost()).choices, validateStep(request, testHost()).length];
    });
    expect(others).toEqual([
      [undefined, 1],
      [undefined, 1],
      [undefined, 0],
    ]);
  });

  it.each([
    ['en', 'New classes', 'Gives as a further class: Hit Die D10, Martial Weapons, Light Armor, Medium Armor, Shields, Skills (1).'],
    [
      'de',
      'Neue Klassen',
      'Gibt als weitere Klasse: Trefferwürfel W10, Kriegswaffen, Leichte Rüstung, Mittelschwere Rüstung, Schilde, Fertigkeiten (1).',
    ],
  ])('says what a new class gives, in %s', (locale, label, description) => {
    const { state } = classStep(rising([['fighter', 1]], allFrom(13)), { locale });

    expect(state.options![classId('ranger')]).toEqual({ group: { order: 2, label }, description });
  });

  it('refuses two classes, and an entry that is no class', () => {
    const both = rising([['fighter', 1]], allFrom(13));
    both.choices[key] = picks('fighter', 'wizard');
    const other = { ...both, choices: { [key]: { entries: [id('feat:alert')] } } };

    expect(classStep(both).issues).toMatchObject([{ code: 'count-mismatch', choice: key }]);
    expect(classStep(other).issues).toMatchObject([{ code: 'prerequisite-unmet', choice: key }]);
  });
});

describe('the scores for a new class', () => {
  it.each([
    ['one of two abilities of the class', ['fighter'], { str: 13 }, 'rogue', 'Rogue: Needs Dexterity 13 or higher.'],
    ['either ability of a class with or', ['wizard'], { int: 13, dex: 13 }, 'fighter', undefined],
    [
      'no ability of a class with or',
      ['wizard'],
      { int: 13 },
      'fighter',
      'Fighter: Needs Strength or Dexterity 13 or higher.',
    ],
    ['both abilities of a class with and', ['fighter'], { str: 13, cha: 13 }, 'paladin', undefined],
    [
      'one ability of a class with and',
      ['fighter'],
      { str: 13 },
      'paladin',
      'Paladin: Needs Strength and Charisma 13 or higher.',
    ],
    [
      'the new class but not the one before',
      ['rogue'],
      { int: 13 },
      'wizard',
      'Rogue: Needs Dexterity 13 or higher.',
    ],
    [
      'neither the new class nor one of the two before',
      ['rogue', 'monk'],
      { dex: 13 },
      'wizard',
      'Wizard: Needs Intelligence 13 or higher. Monk: Needs Dexterity and Wisdom 13 or higher.',
    ],
    ['a class of a content pack', ['fighter'], { str: 13 }, 'tinker', 'Tinker: Needs Intelligence 13 or higher.'],
    ['a class that names none', ['fighter'], { str: 13 }, 'wanderer', undefined],
  ])('are checked with %s', (_, held, scores, slug, reason) => {
    const blocks = held.map((name) => [name, 1] as const);
    const values = { ...allFrom(12), ...scores };

    const { issues, lockOf } = classStep(rising(blocks, values, slug));
    expect(lockOf(slug)).toBe(reason);
    expect(issues.map(({ message }) => message)).toEqual(reason ? [reason] : []);
  });

  it('lock every class of the SRD before it is picked', () => {
    const { lockOf, state } = classStep(rising([['fighter', 1]], { ...allFrom(12), str: 13, int: 13 }));
    const slugs = ofType(packEntries, 'class').map((entry) => entry.id.split(':')[2]!);

    expect(Object.keys(state.options!).sort()).toEqual(slugs.map(classId).sort());
    expect(slugs.filter((slug) => lockOf(slug) === undefined)).toEqual(['barbarian', 'fighter', 'wizard']);
  });

  it('lock the class of a content pack that replaces one of the SRD, not the class that it replaces', () => {
    const host = testHost({ extra: [tinker] });
    const get = ((entry: string) => host.entries.get(entry === classId('wizard') ? tinker.id : entry)) as typeof host.entries.get;
    const character = rising([['fighter', 1]], { ...allFrom(12), str: 13 });
    const replaced = { ...host, entries: { ...host.entries, get } };
    const { limits, options: cards } = options({ workflow: 'level-up', step: 'class', character }, replaced).states![key]!;
    const locked = limits!.flatMap((limit) => limit.options);

    expect([locked.includes(tinker.id), locked.includes(classId('wizard'))]).toEqual([true, false]);
    expect(Object.keys(cards!)).not.toContain(classId('wizard'));
  });

  it('are not needed to go on in a class', () => {
    const blocks = [
      ['wizard', 2],
      ['paladin', 1],
    ] as const;

    for (const slug of ['wizard', 'paladin']) {
      const { lockOf, issues } = classStep(rising(blocks, allFrom(8), slug));
      expect([lockOf(slug), issues]).toEqual([undefined, []]);
    }
  });

  it('are the ones before the level-up', () => {
    const raise = {
      [`${classId('fighter')}#feat-4`]: { entries: [id('feat:ability-score-improvement')] },
      [`${id('feat:ability-score-improvement')}#abilities`]: { assign: { int: 2 } },
    };
    const before = leveled([['fighter', 3]], { values: { ...allFrom(12), str: 15 } });
    const open = { ...before, level: 4, choices: raise };
    const next = { ...open, level: 5 };

    expect(deriveStats(open, testHost()).values.int).toBe(14);
    expect(classStep(open, { kept: keptOfLevelUp(before) }).lockOf('wizard')).toBeDefined();
    expect(classStep(next, { kept: keptOfLevelUp(open) }).lockOf('wizard')).toBeUndefined();
  });

  it('count what the last level gave in a later class', () => {
    const feat = id('feat:ability-score-improvement');
    const blocks = [
      ['fighter', 1],
      ['wizard', 4],
    ] as const;
    const before = leveled(blocks, {
      values: { ...allFrom(13), dex: 12 },
      choices: { [`${classId('wizard')}#feat-4`]: { entries: [feat] }, [`${feat}#abilities`]: { assign: { dex: 2 } } },
    });
    const next = { ...before, level: 6, choices: { ...before.choices, [key]: picks('rogue') } };
    const { lockOf, issues } = classStep(next, { kept: keptOfLevelUp(before) });

    expect([lockOf('rogue'), issues]).toEqual([undefined, []]);
  });
});

describe('another class in the open level-up', () => {
  const hitPoints = (character: CharacterDraft) =>
    options({ workflow: 'level-up', step: 'hit-points', character }, testHost()).choices!;

  it('has the hit die of that class and does not keep a roll of another die', () => {
    const rolled = rising([['fighter', 1]], allFrom(13));
    rolled.choices['level-up#hit-points'] = { options: ['roll'] };
    const roll = hitPoints(rolled)[1]!;
    rolled.choices[roll.key] = { rolls: [4] };
    const other: CharacterDraft = { ...rolled, choices: { ...rolled.choices, [key]: picks('wizard') } };
    const maximum = (character: CharacterDraft) => deriveStats(character, testHost()).resources!.hitPoints!.max;

    expect(roll).toMatchObject({ key: 'level-up#hit-points-roll', choice: { dice: '1d10' } });
    expect(hitPoints(other)[1]).toMatchObject({ key: 'level-up#hit-points-roll-d6', choice: { dice: '1d6' } });
    expect(validateStep({ workflow: 'level-up', step: 'hit-points', character: other }, testHost())).toHaveLength(1);
    other.choices['level-up#hit-points-roll-d6'] = { rolls: [2] };
    expect([maximum(rolled), maximum(other)]).toEqual([10 + 4 + 2, 10 + 2 + 2]);
  });

  it('asks for the picks that a feat of the other class added to one from before', () => {
    const skilled = id('feat:skilled');
    const skills = (...slugs: string[]) => slugs.map((slug) => id(`skill:${slug}`));
    const earlier = {
      [`${classId('fighter')}#feat-4`]: { entries: [skilled] },
      [`${skilled}#skills-or-tools`]: { entries: skills('arcana', 'history', 'nature') },
    };
    const before = leveled(
      [
        ['fighter', 4],
        ['wizard', 3],
      ],
      { values: allFrom(13), choices: earlier },
    );
    const added = { entries: skills('arcana', 'history', 'nature', 'religion', 'medicine', 'insight') };
    const taken = { [`${skilled}#skills-or-tools`]: added, [`${classId('wizard')}#feat-4`]: { entries: [skilled] } };
    const issuesOf = (choices: CharacterDraft['choices']) => {
      const character = { ...before, level: 8, choices: { ...before.choices, ...choices } };
      const request = { workflow: 'level-up', step: 'features', character, kept: keptOfLevelUp(before) };
      return validateStep(request, testHost()).filter(({ choice }) => choice === `${skilled}#skills-or-tools`);
    };

    expect(issuesOf({ ...taken, [key]: picks('wizard') })).toEqual([]);
    expect(issuesOf({ [`${skilled}#skills-or-tools`]: added, [key]: picks('fighter') }).map(({ code }) => code)).toContain(
      'count-mismatch',
    );
  });

  it('has the choices and spells of that class at its level', () => {
    const before = leveled([['fighter', 2]], { values: allFrom(13) });
    const keysOf = (step: string, slug: string) => {
      const character = { ...before, level: 3, choices: { [key]: picks(slug) } };
      return options({ workflow: 'level-up', step, character, kept: keptOfLevelUp(before) }, testHost()).choices!.map(
        (offer) => offer.key,
      );
    };

    const ofRanger = (keys: string[]) => keys.filter((offer) => /:ranger/.test(offer));

    expect(keysOf('features', 'fighter')).toContain(`${classId('fighter')}#subclass`);
    expect(ofRanger([...keysOf('features', 'fighter'), ...keysOf('spells', 'fighter')])).toEqual([]);
    expect(keysOf('features', 'ranger')).not.toContain(`${classId('fighter')}#subclass`);
    expect(ofRanger(keysOf('features', 'ranger'))).toEqual([
      `${classId('ranger')}#multiclass-skill`,
      `${id('feature:ranger-weapon-mastery')}#weapon-mastery`,
    ]);
    expect(keysOf('spells', 'ranger')).toEqual([`${classId('ranger')}#prepared-spells-1`]);
  });

  it('names a feature of that class once, not also the entry that prerequisites ask for', () => {
    const before = leveled([['fighter', 1]], { values: allFrom(13) });
    const character = { ...before, level: 2, choices: { ...before.choices, [key]: picks('warlock') } };
    const request = { workflow: 'level-up', step: 'features', character, kept: keptOfLevelUp(before) };

    const { gains = [] } = options(request, testHost());

    expect(gains.filter((gain) => gain.includes('pact-magic'))).toEqual([id('feature:warlock-pact-magic')]);
  });
});

describe('Change choices', () => {
  const two = leveled([
    ['fighter', 4],
    ['paladin', 4],
  ]);
  const request = (character: CharacterDraft, kept: CharacterDraft) => ({
    workflow: 'create',
    step: 'class',
    character,
    kept: keptOf(kept),
  });
  const wizard = (character: CharacterDraft) => ({ ...character, entries: [{ id: classId('wizard') }] });

  it('keeps the first class of a character with a second one and says why', () => {
    const offered = options(request(two, two), testHost({ locale: 'de' }));

    expect(offered.entries).toEqual([classId('fighter')]);
    expect(offered.offer?.description).toBe(
      'Deine erste Klasse kannst du nicht mehr ändern, weil du für eine spätere Stufe eine Klasse gewählt hast.',
    );
    expect(validateStep(request(two, two), testHost()).map(({ code }) => code)).not.toContain('first-class-fixed');
    expect(validateStep(request(wizard(two), two), testHost()).map(({ code }) => code)).toContain('first-class-fixed');
  });

  it('keeps the first class right after the level that added a second one', () => {
    const fighter = leveled([['fighter', 1]]);
    const second = { ...fighter, level: 2, choices: { ...fighter.choices, [key]: picks('wizard') } };

    expect(options(request(second, second), testHost()).entries).toEqual([classId('fighter')]);
  });

  it('still changes the class of a character with one', () => {
    const one = leveled([['fighter', 4]]);

    expect(options(request(one, one), testHost()).entries).toBeUndefined();
    expect(validateStep(request(wizard(one), one), testHost()).map(({ code }) => code)).not.toContain('first-class-fixed');
  });

  it('shows the choices of all classes, each with the name of its class', () => {
    const { choices = [] } = options(request(two, two), testHost());
    const labels = choices.map(({ choice }) => choice.label!.en);

    expect(labels).toEqual(
      expect.arrayContaining([
        'Skills (Fighter)',
        'Feat (Fighter)',
        'Feat (Paladin)',
        'Weapon Mastery (Fighter)',
        'Weapon Mastery (Paladin)',
        'Fighter Subclass',
        'Paladin Subclass',
      ]),
    );
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('a choice of a further class', () => {
  const noStudies = leveled([['fighter', 1], ['wizard', 1]], { values: allFrom(13) });

  it('gives nothing without any option, instead of blocking the level', () => {
    const host = testHost();
    const character = { ...noStudies, level: 3, choices: { ...noStudies.choices, [key]: picks('wizard') } };
    const request = { workflow: 'level-up', step: 'features', character, kept: keptOfLevelUp(noStudies) };
    const scholar = options(request, host).choices!.find(({ key }) => key.endsWith('#scholar'))!;
    const limits = options(request, host).states![scholar.key]!.limits!;

    expect(scholar.choice).toMatchObject({ optional: true });
    expect(limits.flatMap((limit) => limit.options)).toContain(id('skill:arcana'));
    expect(validateStep(request, host).filter(({ choice }) => choice === scholar.key)).toEqual([]);
  });

  it('names the class once in the label of its subclass, also when the label is only in German', () => {
    const character = leveled([['fighter', 1], ['wizard', 3]], { values: allFrom(13) });
    const wizard = packEntries.find((entry) => entry.id === classId('wizard'))!;
    const inGerman: Entry = JSON.parse(JSON.stringify(wizard).replaceAll('"Wizard Subclass"', '"Magier-Unterklasse"'));
    const labelsWith = (extra: Entry[]) =>
      options({ workflow: 'create', step: 'class', character, kept: keptOf(character) }, testHost({ extra }))
        .choices!.filter(({ key }) => key === `${classId('wizard')}#subclass`)
        .map(({ choice }) => choice.label);

    expect(labelsWith([])).toEqual([{ en: 'Wizard Subclass', de: 'Magier-Unterklasse' }]);
    expect(labelsWith([inGerman])).toEqual([{ en: 'Magier-Unterklasse', de: 'Magier-Unterklasse' }]);
  });
});
