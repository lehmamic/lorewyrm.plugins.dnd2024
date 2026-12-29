import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, StepOptions, StepRequest } from '@lorewyrm/plugin-api';

import { entryViews } from '../pack.json';
import { activeCharacter } from './character';
import { offeredChoices, validateChoices } from './choices';
import { toolGroups as orderOfTools } from './feat-choices';
import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

type Request = Partial<Pick<StepRequest, 'workflow' | 'step'>> & { locale?: string };

const id = (local: string) => `dnd-2024:${local}`;
const skill = (slug: string) => id(`skill:${slug}`);
const tool = (slug: string) => id(`tool:${slug}`);
const picks = (...locals: string[]) => ({ entries: locals.map(id) });
const entry = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local.split(':')[1]!, de: local.split(':')[1]! },
  ...rest,
});
const grants = (local: string, as?: string) => ({ type: 'entry' as const, entry: id(local), ...(as ? { as } : {}) });
const featPick = (choiceId: string, count: number, ...feats: string[]) => ({
  id: choiceId,
  type: 'pick' as const,
  count,
  from: { types: ['feat'], ids: feats.map(id) },
});

const twoSkills = [skill('arcana'), skill('history')];
const skillPick = (count: number | { min: number; max: number }) => ({
  id: 'pick',
  type: 'pick' as const,
  count,
  from: { types: ['skill'] },
  grantAs: 'proficiency',
});
const setScores = (...patterns: number[][]) => ({
  id: 'set',
  type: 'assign' as const,
  targets: ['str', 'dex', 'con'],
  patterns,
  mode: 'set' as const,
});

const expertise = (rule: { fromRole?: string; requiresRole?: string }): Partial<Entry> => ({
  data: { choiceRules: [{ choice: 'expertise', lacksRole: 'expertise', ...rule }] },
  choices: [
    { id: 'expertise', type: 'pick', count: 1, from: { types: ['skill'] }, grantAs: 'expertise' },
    { id: 'hue', type: 'pick', count: 1, options: [{ id: 'red', label: { en: 'Red' } }] },
  ],
});

const endings = [
  ['Learn.', 'Learn.'],
  ['Learn!', 'Learn!'],
  ['Learn?', 'Learn?'],
  ['Learn:', 'Learn:'],
  ['Learn…', 'Learn…'],
  ['Learn', 'Learn.'],
  ['(Learn.)', '(Learn.)'],
  ['"Learn."', '"Learn."'],
  ['„Learn.“', '„Learn.“'],
  ['“Learn.”', '“Learn.”'],
  ['»Learn.«', '»Learn.«'],
  ['«Learn.»', '«Learn.»'],
  ['Learn (glass)', 'Learn (glass).'],
  ['Learn "glass"', 'Learn "glass".'],
  ['Learn „glass“', 'Learn „glass“.'],
  ['Learn “glass”', 'Learn “glass”.'],
  ['Learn »glass«', 'Learn »glass«.'],
  ['Learn «glass»', 'Learn «glass».'],
] as const;

const invented: Entry[] = [
  entry('feat:glass-master', expertise({ requiresRole: 'proficiency' })),
  entry('feat:glass-adept', expertise({ fromRole: 'proficiency' })),
  entry('feat:glass-scribe', expertise({ fromRole: 'spellbook' })),
  entry('background:glass-guild', { grants: [grants('feat:glass-master')] }),
  entry('feat:glass-named', { choices: [{ ...skillPick(1), from: { ids: twoSkills } }] }),
  entry('feat:glass-typed', { choices: [{ ...skillPick(1), from: { types: ['skill'], ids: twoSkills } }] }),
  entry('feat:glass-vow', {
    choices: [
      { id: 'vow', type: 'pick', count: 1, options: [{ id: 'calm', label: { en: 'Calm' } }], grantAs: 'proficiency' },
    ],
  }),
  entry('feat:glass-few', { choices: [skillPick({ min: 0, max: 3 })] }),
  entry('feat:glass-maybe', { choices: [skillPick({ min: 0, max: 1 })] }),
  entry('feat:glass-set-one', { choices: [setScores([19])] }),
  entry('feat:glass-set-two', { choices: [setScores([15, 13])] }),
  entry('feat:glass-set-either', { choices: [setScores([19], [13, 13])] }),
  ...endings.map(([en], index) =>
    entry(`feat:glass-end-${index}`, { choices: [{ ...skillPick(1), description: { en } }] }),
  ),
  entry('feat:glass-study', {
    data: { choiceRules: [{ choice: 'study', ifAlready: 'another' }] },
    choices: [
      {
        id: 'study',
        type: 'pick',
        count: { min: 0, max: 2 },
        from: { types: ['skill', 'tool'], ids: [skill('arcana'), skill('history'), tool('glass-pipe')] },
        grantAs: 'proficiency',
      },
    ],
  }),
  entry('feat:glass-lore', {
    choices: [
      {
        id: 'lore',
        type: 'pick',
        count: 1,
        from: { types: ['skill'] },
        grantAs: 'proficiency',
        description: { en: 'Pick what the **glass** taught you.', de: 'Wähle, was dich das **Glas** lehrte.' },
      },
    ],
  }),
  entry('feat:glass-saga', {
    description: { en: '*Origin Feat*\n\n' + 'glass '.repeat(600) },
    choices: [{ id: 'saga', type: 'pick', count: 2, from: { types: ['tool'] } }],
  }),
  entry('tool:glass-pipe'),
  entry('background:glass-school', { grants: [grants('feat:skilled')] }),
  entry('species:glass-twins', { choices: [featPick('twins', 2, 'feat:skilled', 'feat:glass-lore')] }),
  entry('feat:glass-door', { choices: [featPick('door', 1, 'feat:glass-hall')] }),
  entry('feat:glass-hall', { choices: [featPick('hall', 1, 'feat:glass-door')] }),
  entry('feat:glass-root', { choices: [featPick('equipment-root', 1, 'feat:skilled')] }),
  entry('species:glass-rooted', { grants: [grants('feat:glass-root')] }),
];

function character(
  owned: string[],
  choices: CharacterDraft['choices'] = {},
  rest: Partial<CharacterDraft> = {},
): CharacterDraft {
  return fighter({ entries: owned.map((local) => ({ id: id(local) })), choices, ...rest });
}

function hostOf(locale = 'en') {
  return testHost({ extra: invented, locale });
}

function stepOf(draft: CharacterDraft, { workflow = 'create', step = 'species', locale }: Request = {}): StepOptions {
  return options({ workflow, step, character: draft }, hostOf(locale));
}

function keysOf(draft: CharacterDraft, request: Request = {}): string[] {
  return (stepOf(draft, request).choices ?? []).map(({ key }) => key.replace('dnd-2024:', ''));
}

function stateOf(draft: CharacterDraft, key: string, request: Request = {}) {
  return stepOf(draft, request).states?.[id(key)];
}

function knownOf(draft: CharacterDraft, key: string, request: Request = {}): [string, string][] {
  return (stateOf(draft, key, request)?.owned ?? []).map(({ label, origin }) => [label, origin]);
}

function groupsOf(draft: CharacterDraft, key: string, request: Request = {}): [string, string[]][] {
  const found = Object.entries(stateOf(draft, key, request)?.options ?? {}).flatMap(([option, { group }]) =>
    group ? [{ option: option.split(':')[2]!, ...group }] : [],
  );
  const labels = [...new Set([...found].sort((left, right) => left.order - right.order).map(({ label }) => label))];
  return labels.map((label) => [
    label,
    found
      .filter((option) => option.label === label)
      .map(({ option }) => option)
      .sort(),
  ]);
}

function codesOf(draft: CharacterDraft, key: string, step = 'species'): string[] {
  return validateStep({ workflow: 'create', step, character: draft }, hostOf())
    .filter(({ choice }) => choice === id(key))
    .map(({ code }) => code);
}

const skilled = 'feat:skilled#skills-or-tools';
const humanMonk = (extra: CharacterDraft['choices'] = {}) =>
  character(['class:monk', 'species:human', 'background:criminal'], {
    [id('species:human#versatile')]: picks('feat:skilled'),
    [id('class:monk#skills')]: picks('skill:acrobatics', 'skill:insight'),
    ...extra,
  });

describe('the choice of Skilled at a Human', () => {
  it.each([
    [
      'en',
      'You have the feat Skilled from Species Human. You gain proficiency in what you pick. Choose 3 skills or tools, in any combination.',
    ],
    [
      'de',
      'Du hast das Talent Begabt. Herkunft: Spezies Mensch. Du bist in dem geübt, was du wählst. Wähle 3 Fertigkeiten oder Werkzeuge in beliebiger Kombination.',
    ],
  ])('is explained in %s', (locale, description) => {
    expect(stateOf(humanMonk(), skilled, { locale })?.description).toBe(description);
  });

  it.each([
    [
      'en',
      [
        ['Acrobatics', 'Class Monk'],
        ['Insight', 'Class Monk'],
        ['Sleight of Hand', 'Background Criminal'],
        ['Stealth', 'Background Criminal'],
        ['Thieves’ Tools', 'Background Criminal'],
      ],
    ],
    [
      'de',
      [
        ['Akrobatik', 'Klasse Mönch'],
        ['Motiv erkennen', 'Klasse Mönch'],
        ['Fingerfertigkeit', 'Hintergrund Krimineller'],
        ['Heimlichkeit', 'Hintergrund Krimineller'],
        ['Diebeswerkzeug', 'Hintergrund Krimineller'],
      ],
    ],
  ])('lists what the character already has in %s', (locale, known) => {
    expect(knownOf(humanMonk(), skilled, { locale })).toEqual(known);
  });

  it('does not list its own picks, saving throws, weapons, or armor', () => {
    const draft = humanMonk({ [id(skilled)]: picks('skill:arcana', 'tool:lute', 'tool:dice') });

    expect(knownOf(draft, skilled).map(([label]) => label)).toEqual([
      'Acrobatics',
      'Insight',
      'Sleight of Hand',
      'Stealth',
      'Thieves’ Tools',
    ]);
  });

  const toolGroups = [
    [
      "Tools: Artisan's Tools",
      [
        'alchemists-supplies',
        'brewers-supplies',
        'calligraphers-supplies',
        'carpenters-tools',
        'cartographers-tools',
        'cobblers-tools',
        'cooks-utensils',
        'glassblowers-tools',
        'jewelers-tools',
        'leatherworkers-tools',
        'masons-tools',
        'painters-supplies',
        'potters-tools',
        'smiths-tools',
        'tinkers-tools',
        'weavers-tools',
        'woodcarvers-tools',
      ],
    ],
    [
      'Tools: Other',
      ['disguise-kit', 'forgery-kit', 'herbalism-kit', 'navigators-tools', 'poisoners-kit', 'thieves-tools'],
    ],
    ['Tools: Gaming Sets', ['dice', 'dragonchess', 'playing-cards', 'three-dragon-ante']],
    [
      'Tools: Musical Instruments',
      ['bagpipes', 'drum', 'dulcimer', 'flute', 'horn', 'lute', 'lyre', 'pan-flute', 'shawm', 'viol'],
    ],
  ];

  it('groups tools in the order of the compendium', () => {
    expect(orderOfTools).toEqual(entryViews.tool.groups.map(({ id }) => id));
  });

  it('groups skills by ability and then tools by kind', () => {
    const draft = fighter({ additions: [{ id: id('feat:skilled') }] });

    expect(groupsOf(draft, skilled, { step: 'class' })).toEqual([
      ['Skills: Strength', ['athletics']],
      ['Skills: Dexterity', ['acrobatics', 'sleight-of-hand', 'stealth']],
      ['Skills: Intelligence', ['arcana', 'history', 'investigation', 'nature', 'religion']],
      ['Skills: Wisdom', ['animal-handling', 'insight', 'medicine', 'perception', 'survival']],
      ['Skills: Charisma', ['deception', 'intimidation', 'performance', 'persuasion']],
      ...toolGroups,
    ]);
    expect(groupsOf(draft, skilled, { step: 'class', locale: 'de' }).map(([label]) => label)).toEqual([
      'Fertigkeiten: Stärke',
      'Fertigkeiten: Geschicklichkeit',
      'Fertigkeiten: Intelligenz',
      'Fertigkeiten: Weisheit',
      'Fertigkeiten: Charisma',
      'Werkzeuge: Handwerkszeug',
      'Werkzeuge: Andere',
      'Werkzeuge: Spiele',
      'Werkzeuge: Musikinstrumente',
    ]);
  });

  it('stays one choice of three, right after the pick of the feat', () => {
    const draft = humanMonk();

    expect(keysOf(draft)).toEqual([
      'species:human#size',
      'species:human#skillful',
      'species:human#versatile',
      skilled,
      'create#languages',
    ]);
    expect(stepOf(draft).choices!.at(-2)!.choice).toMatchObject({ count: 3 });
  });

  it.each([
    ['three skills', ['skill:arcana', 'skill:history', 'skill:nature'], []],
    ['three tools', ['tool:lute', 'tool:dice', 'tool:smiths-tools'], []],
    ['a mix', ['skill:arcana', 'tool:lute', 'tool:dice'], []],
    ['two', ['skill:arcana', 'tool:lute'], ['count-mismatch']],
    ['four', ['skill:arcana', 'skill:history', 'tool:lute', 'tool:dice'], ['count-mismatch']],
  ])('takes %s', (_name, picked, codes) => {
    expect(codesOf(humanMonk({ [id(skilled)]: picks(...picked) }), skilled)).toEqual(codes);
  });
});

describe('a choice of only tools', () => {
  it.each([
    ['class', 'class:monk#tool'],
    ['background', 'background:soldier#tool'],
  ])('in the step %s leaves the groups to the list of tools', (step, key) => {
    const draft = character(['class:monk', 'background:soldier']);

    expect(keysOf(draft, { step })).toContain(key);
    expect(stateOf(draft, key, { step })?.options).toBeUndefined();
  });
});

describe('the place of the choices of a feat', () => {
  const asi = 'feat:ability-score-improvement';
  const monkOf8 = () =>
    character(
      ['class:monk'],
      { [id('class:monk#feat-4')]: picks(asi), [id('class:monk#feat-8')]: picks(asi) },
      { level: 8 },
    );

  it('puts each assignment of a repeated feat directly after its own pick', () => {
    const keys = keysOf(monkOf8(), { step: 'class' });

    expect(keys.slice(keys.indexOf('class:monk#feat-4'))).toEqual([
      'class:monk#feat-4',
      `${asi}#abilities`,
      'class:monk#feat-8',
      'class:monk#feat-8-abilities',
    ]);
    expect(stateOf(monkOf8(), 'class:monk#feat-8-abilities', { step: 'class' })?.description).toContain(
      'from Class Monk.',
    );
  });

  it('puts the choice of a feat picked at a level-up into the features, with the same gains', () => {
    const request = { workflow: 'level-up', step: 'features' };
    const draft = character(['class:fighter'], { [id('class:fighter#feat-4')]: picks(asi) }, { level: 4 });
    const keys = keysOf(draft, request);

    expect(keys[keys.indexOf('class:fighter#feat-4') + 1]).toBe(`${asi}#abilities`);
    expect(stepOf(draft, request).gains).toEqual([]);
  });

  it('puts the spells of a feat picked at a level-up into the spells, with the known list and locks', () => {
    const request = { workflow: 'level-up', step: 'spells' };
    const draft = character(
      ['class:fighter', 'species:tiefling'],
      {
        [id('species:tiefling#legacy')]: { options: ['infernal'] },
        [id('species:tiefling#spellcasting-ability')]: { options: ['cha'] },
        [id('class:fighter#feat-4')]: picks('feat:magic-initiate-wizard'),
      },
      { level: 4 },
    );
    expect(keysOf(draft, request)).toEqual([
      'feat:magic-initiate-wizard#cantrips',
      'feat:magic-initiate-wizard#level-1-spell',
      'feat:magic-initiate-wizard#spellcasting-ability',
    ]);
    expect(knownOf(draft, 'feat:magic-initiate-wizard#cantrips', request)).toContainEqual([
      'Fire Bolt',
      'Species Tiefling',
    ]);
    expect(keysOf(draft, { workflow: 'level-up', step: 'features' })).not.toContain(
      'feat:magic-initiate-wizard#cantrips',
    );
  });

  it('follows the pick below an invocation', () => {
    const lessons = 'feature:warlock-lessons-of-the-first-ones';
    const draft = character(
      ['class:warlock'],
      {
        [id('class:warlock#eldritch-invocations-2')]: picks(lessons, 'feature:warlock-armor-of-shadows'),
        [id(`${lessons}#feat`)]: picks('feat:skilled'),
      },
      { level: 2 },
    );
    const keys = keysOf(draft, { step: 'class' });

    expect(keys[keys.indexOf(`${lessons}#feat`) + 1]).toBe(skilled);
    expect(stateOf(draft, skilled, { step: 'class' })?.description).toContain('from Class Warlock.');
  });

  it('keeps the choices of two feats of one pick below it', () => {
    const draft = character(['class:fighter', 'species:glass-twins'], {
      [id('species:glass-twins#twins')]: picks('feat:skilled', 'feat:glass-lore'),
    });

    expect(keysOf(draft)).toEqual(['species:glass-twins#twins', skilled, 'feat:glass-lore#lore', 'create#languages']);
  });

  it('does not move a choice whose pick is in another step', () => {
    const draft = character(['class:fighter', 'species:glass-rooted'], {
      [id('feat:glass-root#equipment-root')]: picks('feat:skilled'),
    });

    expect(keysOf(draft)).toEqual([skilled, 'create#languages']);
    expect(keysOf(draft, { step: 'equipment' })).toContain('feat:glass-root#equipment-root');
  });

  it('keeps every choice of feats that pick each other', () => {
    const draft = fighter({
      additions: [{ id: id('feat:glass-door') }],
      choices: {
        [id('feat:glass-door#door')]: picks('feat:glass-hall'),
        [id('feat:glass-hall#hall')]: picks('feat:glass-door'),
      },
    });
    const keys = offeredChoices(activeCharacter(draft, hostOf())).map(({ key }) => key);

    expect(keys.filter((key) => key.startsWith(id('feat:glass-'))).sort()).toEqual([
      id('feat:glass-door#door'),
      id('feat:glass-hall#hall'),
    ]);
  });

  it('leaves a feat that the game master added where it was and names the game master', () => {
    const draft = fighter({ additions: [{ id: id('feat:skilled') }] });

    expect(keysOf(draft, { step: 'class' })).toContain(skilled);
    expect(stateOf(draft, skilled, { step: 'class' })?.description).toContain('from your game master.');
    expect(stateOf(draft, skilled, { step: 'class', locale: 'de' })?.description).toContain('Herkunft: Spielleiter.');
  });

  it('names only the feat when the origin is unknown', () => {
    const draft = character(['class:fighter', 'feat:skilled']);

    expect(stateOf(draft, skilled, { step: 'class' })?.description).toMatch(/^You have the feat Skilled\. You gain/);
  });

  it('puts the choice of a background that brings Skilled into the background', () => {
    const draft = character(['class:fighter', 'background:glass-school']);

    expect(keysOf(draft, { step: 'background' })).toEqual([skilled]);
    expect(stateOf(draft, skilled, { step: 'background' })?.description).toContain('from Background glass-school.');
  });
});

describe('what a feat gives', () => {
  const sage = character(['class:fighter', 'background:sage']);
  const spells = { step: 'spells' };
  const wizard = 'feat:magic-initiate-wizard';

  it.each([
    ['en', `${wizard}#cantrips`, /from Background Sage\. You learn the cantrips you pick\. Choose 2 cantrips\.$/],
    ['de', `${wizard}#cantrips`, /Du beherrschst die Zaubertricks, die du wählst\. Wähle 2 Zaubertricks\.$/],
    ['en', `${wizard}#level-1-spell`, /Sage\. Choose a level 1 spell from the same list .* Choose 1 spell\.$/],
    ['de', `${wizard}#level-1-spell`, /Weiser\. Wähle einen Zauber des 1\. Grades von der Liste .* Wähle 1 Zauber\.$/],
    [
      'en',
      `${wizard}#spellcasting-ability`,
      /Sage\. You cast the spells of this feat with the ability you pick\. Choose 1 option\.$/,
    ],
    [
      'de',
      `${wizard}#spellcasting-ability`,
      /Weiser\. Die Zauber dieses Talents wirkst du mit dem Attribut, das du wählst\. Wähle 1 Option\.$/,
    ],
  ])('explains in %s the choice %s', (locale, key, text) => {
    expect(stateOf(sage, key, { ...spells, locale })?.description).toMatch(text);
  });

  it('prefers the description of the choice', () => {
    const draft = character(['class:fighter', 'feat:glass-lore']);

    expect(stateOf(draft, 'feat:glass-lore#lore', { step: 'species' })).toBeUndefined();
    expect(stateOf(draft, 'feat:glass-lore#lore', { step: 'class' })?.description).toBe(
      'You have the feat glass-lore. Pick what the glass taught you. Choose 1 skill.',
    );
  });

  it('cuts a long text short and keeps how much to choose', () => {
    const draft = character(['class:fighter', 'feat:glass-saga']);
    const text = stateOf(draft, 'feat:glass-saga#saga', { step: 'class' })!.description!;

    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toMatch(/… Choose 2 tools\.$/);
    expect(text).not.toContain('Origin Feat');
  });

  it('keeps what a feat may pick again on the list and in the options', () => {
    const draft = character(['class:fighter', 'feat:glass-study'], {
      [id('class:fighter#skills')]: picks('skill:history', 'skill:perception'),
    });
    const request = { step: 'class' };
    const owned = stateOf(draft, 'feat:glass-study#study', request)!.owned!;

    expect(owned.map(({ id: option }) => option)).toContain(`owned:${skill('history')}`);
    expect(stateOf(draft, 'feat:glass-study#study', request)?.description).toContain(
      'Choose up to 2 skills or tools, in any combination. You may skip this choice.',
    );
    expect(groupsOf(draft, 'feat:glass-study#study', request)).toEqual([
      ['Skills: Intelligence', ['arcana', 'history']],
      ['Tools: Other', ['glass-pipe']],
    ]);
    expect(
      codesOf(
        { ...draft, choices: { ...draft.choices, [id('feat:glass-study#study')]: picks('skill:history') } },
        'feat:glass-study#study',
        'class',
      ),
    ).toEqual([]);
  });

  it('takes from the options what the feat cannot pick again', () => {
    const owned = stateOf(humanMonk(), skilled)!.owned!;

    expect(owned.map(({ id: option }) => option)).toContain(skill('stealth'));
  });
});

describe('a feat that names the skills to pick from', () => {
  const named = [
    ['feat:glass-named', { step: 'class' }],
    ['feat:glass-typed', { step: 'class' }],
  ] as const;
  const fighterWith = (feat: string, ...taken: string[]) =>
    character(['class:fighter', feat], { [id('class:fighter#skills')]: picks(...taken) });

  it.each(named)('explains, groups, and lists only those at %s', (feat, request) => {
    const draft = fighterWith(feat, 'skill:history', 'skill:perception');

    expect(stateOf(draft, `${feat}#pick`, request)?.owned).toEqual([
      { id: skill('history'), label: 'History', origin: 'Class Fighter' },
    ]);
    expect(groupsOf(draft, `${feat}#pick`, request)).toEqual([['Skills: Intelligence', ['arcana']]]);
    expect(stateOf(draft, `${feat}#pick`, request)?.description).toMatch(/ Choose 1 skill\.$/);
  });

  it('lists nothing for a choice of fixed options', () => {
    const draft = fighterWith('feat:glass-vow', 'skill:history', 'skill:perception');

    expect(stateOf(draft, 'feat:glass-vow#vow', { step: 'class' })?.owned).toEqual([]);
  });
});

describe('a feat choice that depends on proficiencies', () => {
  const master = 'feat:glass-master';
  const human = (feat: string, choices: CharacterDraft['choices'] = {}) =>
    character(['class:fighter', 'species:human'], { [id('species:human#versatile')]: picks(feat), ...choices });
  const trained = { [id('class:fighter#skills')]: picks('skill:athletics', 'skill:perception') };

  it.each([master, 'feat:glass-adept'])('of %s stands at the feat with the reasons of its locks', (feat) => {
    expect(keysOf(human(feat))).toEqual([
      'species:human#size',
      'species:human#skillful',
      'species:human#versatile',
      `${feat}#expertise`,
      `${feat}#hue`,
      'create#languages',
    ]);
    expect(codesOf(human(feat), `${feat}#expertise`)).toEqual([feat === master ? 'blocked' : 'missing']);
  });

  it('offers and takes the skills picked in the same step', () => {
    const picked = { ...trained, [id(`${master}#expertise`)]: picks('skill:athletics') };

    const { limits = [] } = stateOf(human(master, trained), `${master}#expertise`) ?? {};
    const locked = limits.flatMap((limit) => (limit.max === 0 ? limit.options : [])).map((option) => option.split(':')[2]);
    const free = groupsOf(human(master, trained), `${master}#expertise`)
      .map(([label, slugs]) => [label, slugs.filter((slug) => !locked.includes(slug))] as const)
      .filter(([, slugs]) => slugs.length > 0);

    expect(free).toEqual([
      ['Skills: Strength', ['athletics']],
      ['Skills: Wisdom', ['perception']],
    ]);
    expect(codesOf(human(master, picked), `${master}#expertise`)).toEqual([]);
  });

  it.each([
    ['en', 'You have the feat glass-master from Species Human. Choose 1 skill.'],
    ['de', 'Du hast das Talent glass-master. Herkunft: Spezies Mensch. Wähle 1 Fertigkeit.'],
  ])('is explained in %s', (locale, text) => {
    const request = { locale };

    expect(stateOf(human(master, trained), `${master}#expertise`, request)?.description).toBe(text);
  });

  it('stands at the background or the class that brings the feat', () => {
    const ofGuild = character(['class:fighter', 'background:glass-guild'], trained);
    const ofClass = character(
      ['class:fighter'],
      { ...trained, [id('class:fighter#feat-4')]: picks(master) },
      { level: 4 },
    );

    expect(keysOf(ofGuild, { step: 'background' })).toEqual([`${master}#expertise`, `${master}#hue`]);
    expect(keysOf(ofClass, { step: 'class' })).toEqual(
      expect.arrayContaining(['class:fighter#skills', 'class:fighter#feat-4', `${master}#expertise`]),
    );
  });

  it('follows its pick at a level-up', () => {
    const draft = character(
      ['class:fighter'],
      { ...trained, [id('class:fighter#feat-4')]: picks(master) },
      { level: 4 },
    );
    const keys = keysOf(draft, { workflow: 'level-up', step: 'features' });
    const at = keys.indexOf('class:fighter#feat-4');

    expect(keys.slice(at, at + 3)).toEqual([
      'class:fighter#feat-4',
      `${master}#expertise`,
      `${master}#hue`,
    ]);
  });

  it('stays at the feat when it depends on another role', () => {
    const feat = 'feat:glass-scribe';
    const active = activeCharacter(human(feat, trained), hostOf());

    expect(offeredChoices(active).find(({ key }) => key === id(`${feat}#expertise`))?.step).toBe('species');
  });
});

describe('how much to choose', () => {
  const textOf = (feat: string, choice: string, step: string, locale: string) =>
    stateOf(character(['class:fighter', feat]), `${feat}#${choice}`, { step, locale })?.description;

  it.each([
    ['en', 'feat:glass-few', 'Choose up to 3 skills. You may skip this choice.'],
    ['de', 'feat:glass-few', 'Wähle bis zu 3 Fertigkeiten. Du kannst diese Wahl auslassen.'],
    ['en', 'feat:glass-maybe', 'Choose 1 skill. You may skip this choice.'],
    ['de', 'feat:glass-maybe', 'Wähle 1 Fertigkeit. Du kannst diese Wahl auslassen.'],
  ])('tells in %s the most picks of %s', (locale, feat, text) => {
    expect(textOf(feat, 'pick', 'class', locale)?.endsWith(`. ${text}`)).toBe(true);
  });

  it.each([
    ['en', 'one', 'You have the feat glass-set-one. Set one ability to 19.'],
    ['de', 'one', 'Du hast das Talent glass-set-one. Setze ein Attribut auf 19.'],
    ['en', 'two', 'You have the feat glass-set-two. Set one ability to 15 and another to 13.'],
    ['de', 'two', 'Du hast das Talent glass-set-two. Setze ein Attribut auf 15 und ein weiteres auf 13.'],
    ['en', 'either', 'You have the feat glass-set-either. Set one ability to 19, or two abilities to 13.'],
    ['de', 'either', 'Du hast das Talent glass-set-either. Setze ein Attribut auf 19 oder zwei Attribute auf 13.'],
  ])('explains in %s the scores that a feat sets: %s', (locale, name, text) => {
    expect(textOf(`feat:glass-set-${name}`, 'set', 'class', locale)).toBe(text);
  });

  it.each(endings.map(([given, text], index) => ({ given, text, index })))(
    'reads $given as $text before the amount',
    ({ text, index }) => {
      expect(textOf(`feat:glass-end-${index}`, 'pick', 'class', 'en')).toBe(
        `You have the feat glass-end-${index}. ${text} Choose 1 skill.`,
      );
    },
  );
});

describe('the rules of finished characters', () => {
  const highest = JSON.parse(
    readFileSync(`${import.meta.dirname}/test/level-20-characters.snap.json`, 'utf8'),
  ) as CharacterDraft[];
  const steps = ['class', 'background', 'species', 'abilities', 'equipment', 'spells'];

  function reported(draft: CharacterDraft): string[] {
    return steps
      .flatMap((step) => validateStep({ workflow: 'create', step, character: draft }, testHost()))
      .flatMap(({ code, choice }) => (choice ? [`${choice} ${code}`] : []))
      .sort();
  }

  it('reports every open feat choice in exactly one step', () => {
    for (const draft of highest) {
      for (const key of Object.keys(draft.choices).filter((found) => found.startsWith('dnd-2024:feat:'))) {
        const { [key]: _, ...choices } = draft.choices;
        const open = { ...draft, choices };

        expect(reported(open).filter((issue) => issue.startsWith(`${key} `))).toEqual([`${key} missing`]);
        expect(reported(open)).toEqual(
          validateChoices(open, testHost())
            .map(({ choice, code }) => `${choice} ${code}`)
            .sort(),
        );
      }
    }
  }, 60_000);
});
