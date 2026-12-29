import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  matchesFilter,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const colors = ['amber', 'jade', 'onyx'];

const invented: Entry[] = [
  {
    id: id('feat:glass-tone'),
    type: 'feat',
    name: { en: 'Glass Tone' },
    tags: ['general'],
    data: { repeatable: true },
    grants: [{ type: 'value', target: 'hitPoints.max', amount: 3 }],
    choices: [
      { id: 'score', type: 'assign', targets: ['int', 'wis'], patterns: [[1]], mode: 'add' },
      {
        id: 'color',
        type: 'pick',
        count: 1,
        options: colors.map((color) => ({
          id: color,
          label: { en: color },
          grants: [{ type: 'entry', entry: id(`feature:glass-${color}`) }],
        })),
      },
    ],
  },
  ...colors.map((color): Entry => ({
    id: id(`feature:glass-${color}`),
    type: 'feature',
    name: { en: color },
    description: { en: `Glass of ${color}.` },
  })),
  {
    id: id('feat:glass-lessons'),
    type: 'feat',
    name: { en: 'Glass Lessons' },
    tags: ['general'],
    data: { repeatable: true },
    choices: [
      { id: 'spell', type: 'pick', count: 1, from: { types: ['spell'], tags: ['level-1'] }, grantAs: 'always-prepared' },
      {
        id: 'spellcasting-ability',
        type: 'pick',
        count: 1,
        options: ['int', 'wis'].map((ability) => ({ id: ability, label: { en: ability } })),
      },
    ],
  },
  {
    id: id('background:glass-school'),
    type: 'background',
    name: { en: 'Glass School' },
    grants: [{ type: 'entry', entry: id('feat:skilled') }],
  },
];

const host = testHost({ extra: invented });

function character(
  classId: string,
  level: number,
  choices: Record<string, ChoiceSelection>,
  ...others: string[]
): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level,
    values: { str: 13, dex: 14, con: 12, int: 14, wis: 12, cha: 16 },
    choices: Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection])),
    entries: [`class:${classId}`, ...others].map((local) => ({ id: id(local) })),
  };
}

const stepOf = (step: string, draft: CharacterDraft, workflow = 'create', kept?: CharacterDraft) =>
  options(
    { workflow, step, character: draft, ...(kept ? { kept: { choices: kept.choices, entries: [] } } : {}) },
    host,
  );

function offerOf({ choices, states }: StepOptions, key: string) {
  const choice = choices?.find((offered) => offered.key === id(key))?.choice;
  const { limits = [], owned = [] } = states?.[id(key)] ?? {};
  const reasonOf = (local: string) => limits.find((limit) => limit.options.includes(id(local)))?.reason;
  const accepts = (local: string) =>
    choice?.type === 'pick' && matchesFilter(host.entries.get<Entry>(id(local))!, choice.from) && !reasonOf(local);
  return { choice, owned, limits, reasonOf, accepts };
}

const issuesOf = (step: string, draft: CharacterDraft, workflow = 'create') =>
  validateStep({ workflow, step, character: draft }, host).map(({ choice, code }) => [
    choice?.replace('dnd-2024:', ''),
    code,
  ]);

const rolesOf = (draft: CharacterDraft, role: string) =>
  (deriveStats(draft, host).entries ?? []).flatMap((entry) =>
    entry.roles?.includes(role) ? [entry.id.replace('dnd-2024:', '')] : [],
  );

describe('a feat that is picked again', () => {
  const first = {
    'species:human#versatile': picks('feat:skilled'),
    'feat:skilled#skills-or-tools': picks('skill:arcana', 'skill:history', 'tool:dice'),
  };
  const again = { ...first, 'class:fighter#feat-4': picks('feat:skilled') };
  const ownKey = 'class:fighter#feat-4-skills-or-tools';

  it('is offered again and says where the character has it from', () => {
    const { owned, accepts } = offerOf(
      stepOf('class', character('fighter', 4, first, 'species:human')),
      'class:fighter#feat-4',
    );

    expect(accepts('feat:skilled')).toBe(true);
    expect(owned).toContainEqual({
      id: id('feat:skilled'),
      label: 'Skilled',
      origin: 'Species Human',
      repeatable: true,
    });
  });

  it.each(['create', 'change-choices', 'level-up'])('asks for picks of its own in %s and keeps the first ones', (workflow) => {
    const before = character('fighter', 4, first, 'species:human');
    const draft = character('fighter', 4, again, 'species:human');
    const step = workflow === 'level-up' ? 'features' : 'class';
    const { choice, owned, accepts } = offerOf(stepOf(step, draft, workflow, before), ownKey);

    expect(choice).toMatchObject({ id: 'skills-or-tools', count: 3, feature: id('feat:skilled') });
    expect(owned.map((mark) => mark.id)).toEqual(
      expect.arrayContaining(['skill:arcana', 'skill:history', 'tool:dice'].map(id)),
    );
    expect(accepts('skill:arcana')).toBe(false);
    expect(accepts('skill:nature')).toBe(true);
    expect(issuesOf(step, draft, workflow)).toContainEqual([ownKey, 'missing']);
  });

  it('gives the proficiencies of both picks', () => {
    const draft = character(
      'fighter',
      4,
      { ...again, [ownKey]: picks('skill:nature', 'skill:religion', 'tool:flute') },
      'species:human',
    );

    expect(rolesOf(draft, 'proficiency')).toEqual(
      expect.arrayContaining([
        'skill:arcana',
        'skill:history',
        'tool:dice',
        'skill:nature',
        'skill:religion',
        'tool:flute',
      ]),
    );
    expect(issuesOf('class', draft).map(([key]) => key)).not.toContain(ownKey);
  });

  it('refuses for the second pick what the first one has', () => {
    const draft = character(
      'fighter',
      4,
      { ...again, [ownKey]: picks('skill:nature', 'skill:religion', 'skill:arcana') },
      'species:human',
    );

    expect(issuesOf('class', draft)).toContainEqual([ownKey, 'not-allowed']);
  });

  it('loses no pick when an earlier choice takes the feat after a later one', () => {
    const picked = ['skill:arcana', 'skill:history', 'tool:dice'];
    const draft = character(
      'fighter',
      4,
      {
        'class:fighter#feat-4': picks('feat:skilled'),
        'feat:skilled#skills-or-tools': picks(...picked),
        'species:human#versatile': picks('feat:skilled'),
      },
      'species:human',
    );

    expect(rolesOf(draft, 'proficiency')).toEqual(expect.arrayContaining(picked));
    expect(issuesOf('species', draft).map(([key]) => key)).not.toContain('feat:skilled#skills-or-tools');
    expect(issuesOf('class', draft)).toContainEqual([ownKey, 'missing']);
  });

  it('keeps its own picks when the first pick is changed to another feat', () => {
    const draft = character(
      'fighter',
      4,
      {
        ...again,
        'species:human#versatile': picks('feat:alert'),
        [ownKey]: picks('skill:nature', 'skill:religion', 'tool:flute'),
      },
      'species:human',
    );
    const held = rolesOf(draft, 'proficiency');

    expect(held).toEqual(expect.arrayContaining(['skill:nature', 'skill:religion', 'tool:flute']));
    expect(held).not.toContain('skill:arcana');
  });

  it('keeps the choices under the key of the feat for the one that a background gives', () => {
    const draft = character(
      'fighter',
      4,
      {
        'class:fighter#feat-4': picks('feat:skilled'),
        'feat:skilled#skills-or-tools': picks('skill:arcana', 'skill:history', 'tool:dice'),
      },
      'background:glass-school',
    );

    expect(issuesOf('background', draft)).toEqual([]);
    expect(issuesOf('class', draft)).toContainEqual([ownKey, 'missing']);
  });

  it('gives its grants and its options once more, and never the same option', () => {
    const one = { 'class:fighter#feat-4': picks('feat:glass-tone'), 'feat:glass-tone#color': { options: ['jade'] } };
    const two = { ...one, 'class:fighter#feat-6': picks('feat:glass-tone') };
    const own = 'class:fighter#feat-6-color';
    const hitPoints = (choices: Record<string, ChoiceSelection>) =>
      deriveStats(character('fighter', 6, choices), host).resources?.hitPoints?.max;

    expect(hitPoints(two)! - hitPoints(one)!).toBe(3);
    expect(offerOf(stepOf('class', character('fighter', 6, two)), own).limits).toEqual([
      expect.objectContaining({ options: ['jade'], max: 0, reason: 'You already have this.' }),
    ]);
    expect(
      issuesOf('class', character('fighter', 6, { ...two, [own]: { options: ['jade'] } })),
    ).toContainEqual([own, 'not-allowed']);

    const stats = deriveStats(character('fighter', 6, { ...two, [own]: { options: ['onyx'] } }), host);
    expect(stats.entries?.map((entry) => entry.id)).toEqual(
      expect.arrayContaining([id('feature:glass-jade'), id('feature:glass-onyx')]),
    );
  });

  it('casts the spells of each pick with the ability of that pick', () => {
    const draft = character('fighter', 6, {
      'class:fighter#feat-4': picks('feat:glass-lessons'),
      'feat:glass-lessons#spell': picks('spell:ray-of-sickness'),
      'feat:glass-lessons#spellcasting-ability': { options: ['int'] },
      'class:fighter#feat-6': picks('feat:glass-lessons'),
      'class:fighter#feat-6-spell': picks('spell:guiding-bolt'),
      'class:fighter#feat-6-spellcasting-ability': { options: ['wis'] },
    });
    const { limits } = offerOf(stepOf('spells', draft), 'class:fighter#feat-6-spellcasting-ability');
    const rolls = new Map(describeRolls({ character: draft }, host).map((roll) => [roll.id, roll]));

    expect(limits).toEqual([]);
    expect(rolls.get('ray-of-sickness-attack')?.modifier).toBe(3 + 2);
    expect(rolls.get('guiding-bolt-attack')?.modifier).toBe(3 + 1);
  });
});

describe('an invocation that is picked again', () => {
  const known = { 'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:chill-touch') };
  const once = {
    ...known,
    'class:warlock#eldritch-invocations-2': picks('feature:warlock-agonizing-blast'),
    'feature:warlock-agonizing-blast#cantrip': picks('spell:eldritch-blast'),
  };
  const twice = { ...once, 'class:warlock#eldritch-invocations-5': picks('feature:warlock-agonizing-blast') };
  const ofFive = 'class:warlock#eldritch-invocations-5-dnd-2024-feature-warlock';
  const ownKey = `${ofFive}-agonizing-blast-cantrip`;

  it('improves another cantrip each time', () => {
    const { accepts, owned } = offerOf(stepOf('spells', character('warlock', 5, twice)), ownKey);

    expect(accepts('spell:eldritch-blast')).toBe(false);
    expect(accepts('spell:chill-touch')).toBe(true);
    expect(owned).toContainEqual(expect.objectContaining({ id: id('spell:eldritch-blast') }));
    expect(
      issuesOf('spells', character('warlock', 5, { ...twice, [ownKey]: picks('spell:eldritch-blast') })),
    ).toContainEqual([ownKey, 'not-allowed']);
  });

  it('adds the Charisma modifier to the damage of both cantrips', () => {
    const draft = character('warlock', 5, { ...twice, [ownKey]: picks('spell:chill-touch') });
    const damageOf = (found: CharacterDraft, slug: string) =>
      describeRolls({ character: found }, host).find((roll) => roll.id === `${slug}-attack`)?.damage;

    expect(issuesOf('class', draft)).not.toContainEqual(['class:warlock#eldritch-invocations-5', 'prerequisite-unmet']);
    expect(issuesOf('class', draft)).not.toContainEqual(['class:warlock#eldritch-invocations-5', 'not-allowed']);
    expect(damageOf(character('warlock', 5, once), 'chill-touch')).toMatchObject([{ dice: '2d10' }]);
    expect(damageOf(draft, 'chill-touch')).toMatchObject([{ dice: '2d10+3' }]);
    expect(damageOf(draft, 'eldritch-blast')).toMatchObject([{ dice: '1d10+3' }]);
  });

  it('keeps its picks apart from those of another invocation of the same choice', () => {
    const blasts = {
      ...once,
      'class:warlock#eldritch-invocations-5': picks('feature:warlock-agonizing-blast', 'feature:warlock-repelling-blast'),
    };
    const other = 'feature:warlock-repelling-blast#cantrip';
    const chosen = { ...blasts, [ownKey]: picks('spell:chill-touch'), [other]: picks('spell:eldritch-blast') };
    const cantripKeys = (draft: CharacterDraft) =>
      stepOf('spells', draft)
        .choices!.map(({ key }) => key)
        .filter((key) => key.endsWith('cantrip'));

    expect(cantripKeys(character('warlock', 5, blasts))).toEqual(
      ['feature:warlock-agonizing-blast#cantrip', ownKey, other].map(id),
    );
    expect(cantripKeys(character('warlock', 5, chosen))).toEqual(cantripKeys(character('warlock', 5, blasts)));
    expect(issuesOf('spells', character('warlock', 5, chosen)).map(([key]) => key)).not.toContain(ownKey);
    expect(issuesOf('spells', character('warlock', 5, chosen)).map(([key]) => key)).not.toContain(other);
  });

  it('is refused twice in the same choice, because both would have the same key', () => {
    const doubled = {
      ...known,
      'class:warlock#eldritch-invocations-2': picks(
        'feature:warlock-agonizing-blast',
        'feature:warlock-agonizing-blast',
      ),
    };

    expect(issuesOf('class', character('warlock', 5, doubled))).toContainEqual([
      'class:warlock#eldritch-invocations-2',
      'not-allowed',
    ]);
  });

  it('is locked with a reason when it has every cantrip that fits', () => {
    const only = { ...once, 'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:mage-hand') };
    const { reasonOf } = offerOf(
      stepOf('class', character('warlock', 5, only)),
      'class:warlock#eldritch-invocations-5',
    );

    expect(reasonOf('feature:warlock-agonizing-blast')).toBe('You already have this for every option that fits.');
  });

  it('gives another Origin feat each time, whose own choices are asked for', () => {
    const lessons = {
      'class:warlock#eldritch-invocations-2': picks('feature:warlock-lessons-of-the-first-ones'),
      'feature:warlock-lessons-of-the-first-ones#feat': picks('feat:skilled'),
      'class:warlock#eldritch-invocations-5': picks('feature:warlock-lessons-of-the-first-ones'),
    };
    const own = `${ofFive}-lessons-of-the-first-ones-feat`;
    const offer = offerOf(stepOf('class', character('warlock', 5, lessons)), own);
    const alert = character('warlock', 5, { ...lessons, [own]: picks('feat:alert') });

    expect(offer.accepts('feat:skilled')).toBe(false);
    expect(offer.accepts('feat:alert')).toBe(true);
    expect(deriveStats(alert, host).entries?.map((entry) => entry.id)).toContain(id('feat:alert'));
  });
});
