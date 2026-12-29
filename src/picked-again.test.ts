import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  matchesFilter,
  type StepOptions,
  traceEntries,
} from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import plugin from './system';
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
    id: id('feat:glass-skin'),
    type: 'feat',
    name: { en: 'Glass Skin' },
    tags: ['general'],
    data: { repeatable: true },
    grants: [{ type: 'value', target: 'hitPoints.max', amount: 3 }],
  },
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
  {
    id: id('background:glass-choir'),
    type: 'background',
    name: { en: 'Glass Choir' },
    choices: [{ id: 'feats', type: 'pick', count: 2, from: { types: ['feat'] }, level: 1 }],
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

const issuesOf = (step: string, draft: CharacterDraft, workflow = 'create', kept?: CharacterDraft) =>
  validateStep(
    { workflow, step, character: draft, ...(kept ? { kept: { choices: kept.choices, entries: [] } } : {}) },
    host,
  ).map(({ choice, code }) => [
    choice?.replace('dnd-2024:', ''),
    code,
  ]);

const rolesOf = (draft: CharacterDraft, role: string) =>
  (deriveStats(draft, host).entries ?? []).flatMap((entry) =>
    entry.roles?.includes(role) ? [entry.id.replace('dnd-2024:', '')] : [],
  );

// Why: the app drops the selections of an entry that this trace does not find, and takes the origins from it.
function sourcesInApp(draft: CharacterDraft, local: string): string[] {
  const traced = traceEntries(draft, (entryId) => host.entries.get<Entry>(entryId));
  return (traced.find((found) => found.id === id(local))?.sources ?? []).map(({ from }) =>
    from.replace('dnd-2024:', ''),
  );
}

describe('a feat that is picked again', () => {
  const key = 'feat:skilled#skills-or-tools';
  const firstPicks = ['skill:arcana', 'skill:history', 'tool:dice'];
  const laterPicks = ['skill:nature', 'skill:religion', 'tool:flute'];
  const first = { 'species:human#versatile': picks('feat:skilled'), [key]: picks(...firstPicks) };
  const again = { ...first, 'class:fighter#feat-4': picks('feat:skilled') };
  const both = { ...again, [key]: picks(...firstPicks, ...laterPicks) };
  const human = (choices: Record<string, ChoiceSelection>) => character('fighter', 4, choices, 'species:human');

  it('is offered again and says where the character has it from', () => {
    const { owned, accepts } = offerOf(stepOf('class', human(first)), 'class:fighter#feat-4');

    expect(accepts('feat:skilled')).toBe(true);
    expect(owned).toContainEqual({
      id: id('feat:skilled'),
      label: 'Skilled',
      origin: 'Species Human',
      repeatable: true,
    });
  });

  it.each(['create', 'change-choices'])('asks for the picks of both times in one choice in %s', (workflow) => {
    const step = stepOf('species', human(again), workflow, human(first));

    expect(offerOf(step, key).choice).toMatchObject({ id: 'skills-or-tools', count: { min: 6, max: 6 } });
    expect(step.states?.[id(key)]?.description).toContain('Class Fighter and Species Human');
    expect(issuesOf('species', human(again), workflow, human(first))).toContainEqual([key, 'count-mismatch']);
    expect(issuesOf('species', human(both), workflow, human(first)).map(([found]) => found)).not.toContain(key);
  });

  it('lets a level-up add picks and keeps the earlier ones', () => {
    const offer = offerOf(stepOf('features', human(again), 'level-up', human(first)), key);
    const replaced = human({ ...again, [key]: picks('skill:arcana', ...laterPicks, 'skill:insight', 'tool:lute') });
    const issues = (draft: CharacterDraft) =>
      issuesOf('features', draft, 'level-up', human(first)).filter(([found]) => found === key);

    expect(offer.choice).toMatchObject({ count: { min: 6, max: 6 } });
    expect(offer.limits).toContainEqual(expect.objectContaining({ max: 3 }));
    expect(offer.limits.flatMap((limit) => limit.options)).not.toContain(id('skill:arcana'));
    expect(issues(human(again))).toEqual([[key, 'count-mismatch']]);
    expect(issues(human(both))).toEqual([]);
    expect(issues(replaced)).toEqual([[key, 'too-many-changes']]);
  });

  it('gives the proficiencies of both times, which the app finds with their origin', () => {
    expect(rolesOf(human(both), 'proficiency')).toEqual(expect.arrayContaining([...firstPicks, ...laterPicks]));
    expect(sourcesInApp(human(both), 'tool:flute')).toEqual([key]);
  });

  it('asks which picks go when one of the feats is changed to another', () => {
    const draft = human({ ...both, 'species:human#versatile': picks('feat:alert') });

    expect(issuesOf('class', draft)).toContainEqual([key, 'count-mismatch']);
  });

  it('counts the one that a background gives', () => {
    const draft = character(
      'fighter',
      4,
      { 'class:fighter#feat-4': picks('feat:skilled'), [key]: picks(...firstPicks) },
      'background:glass-school',
    );

    expect(issuesOf('background', draft)).toContainEqual([key, 'count-mismatch']);
  });

  it('gives its grants and its options once more, and never the same option', () => {
    const one = { 'class:fighter#feat-4': picks('feat:glass-tone'), 'feat:glass-tone#color': { options: ['jade'] } };
    const two = { ...one, 'class:fighter#feat-6': picks('feat:glass-tone') };
    const fighter = (choices: Record<string, ChoiceSelection>) => character('fighter', 6, choices);
    const hitPoints = (choices: Record<string, ChoiceSelection>) =>
      deriveStats(fighter(choices), host).resources?.hitPoints?.max;
    const done = fighter({ ...two, 'feat:glass-tone#color': { options: ['jade', 'onyx'] } });

    expect(hitPoints(two)! - hitPoints(one)!).toBe(3);
    expect(offerOf(stepOf('class', fighter(two)), 'feat:glass-tone#color').choice).toMatchObject({
      count: { min: 2, max: 2 },
    });
    expect(offerOf(stepOf('class', fighter(two)), 'class:fighter#feat-6-score').choice).toMatchObject({ id: 'score' });
    expect(issuesOf('class', done).map(([found]) => found)).not.toContain('feat:glass-tone#color');
    expect(sourcesInApp(done, 'feature:glass-onyx')).toEqual(['feat:glass-tone']);
  });

  it('gives its grants once more when it has no choices', () => {
    const one = { 'class:fighter#feat-4': picks('feat:glass-skin') };
    const hitPoints = (choices: Record<string, ChoiceSelection>) =>
      deriveStats(character('fighter', 6, choices), host).resources?.hitPoints?.max;

    expect(hitPoints({ ...one, 'class:fighter#feat-6': picks('feat:glass-skin') })! - hitPoints(one)!).toBe(3);
  });

  it('is not offered again when it asks for a spellcasting ability', () => {
    const draft = character('fighter', 6, { 'class:fighter#feat-4': picks('feat:glass-lessons') });
    const { owned, choice } = offerOf(stepOf('class', draft), 'class:fighter#feat-6');

    expect(choice?.type === 'pick' && choice.from?.exceptIds).toContain(id('feat:glass-lessons'));
    expect(owned).toContainEqual({ id: id('feat:glass-lessons'), label: 'Glass Lessons', origin: 'Class Fighter' });
  });

  it('keeps the scores that an earlier version stored below a choice of two feats', () => {
    const stored = character(
      'fighter',
      4,
      {
        'class:fighter#feat-4': picks('feat:ability-score-improvement'),
        'feat:ability-score-improvement#abilities': { assign: { str: 2 } },
        'background:glass-choir#feats': picks('feat:ability-score-improvement', 'feat:alert'),
        'background:glass-choir#feats-abilities': { assign: { dex: 2 } },
      },
      'background:glass-choir',
    );
    const migrated = plugin.migrate!(stored, '1.28.0', host);

    expect(deriveStats(migrated, host).values).toMatchObject({ str: 15, dex: 16 });
    expect(plugin.migrate!(migrated, '1.29.0', host)).toEqual(migrated);
  });
});

describe('an invocation that is picked again', () => {
  const invocations = (level: number) => `class:warlock#eldritch-invocations-${level}`;
  const agonizing = 'feature:warlock-agonizing-blast';
  const lessons = 'feature:warlock-lessons-of-the-first-ones';
  const cantrip = `${agonizing}#cantrip`;
  const feat = `${lessons}#feat`;
  const known = { 'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:chill-touch') };
  const once = { ...known, [invocations(2)]: picks(agonizing), [cantrip]: picks('spell:eldritch-blast') };
  const twice = { ...once, [invocations(5)]: picks(agonizing) };
  const warlock = (level: number, choices: Record<string, ChoiceSelection>) => character('warlock', level, choices);
  const levelUpIssues = (step: string, before: CharacterDraft, draft: CharacterDraft, key: string) =>
    issuesOf(step, draft, 'level-up', before).filter(([found]) => found === key);

  it('improves another cantrip each time', () => {
    const done = warlock(5, { ...twice, [cantrip]: picks('spell:eldritch-blast', 'spell:chill-touch') });
    const damageOf = (slug: string) =>
      describeRolls({ character: done }, host).find((roll) => roll.id === `${slug}-attack`)?.damage;

    expect(offerOf(stepOf('spells', warlock(5, twice)), cantrip).choice).toMatchObject({ count: { min: 2, max: 2 } });
    expect(issuesOf('spells', warlock(5, twice))).toContainEqual([cantrip, 'count-mismatch']);
    expect(issuesOf('spells', done).map(([found]) => found)).not.toContain(cantrip);
    expect(damageOf('chill-touch')).toMatchObject([{ dice: '2d10+3' }]);
    expect(damageOf('eldritch-blast')).toMatchObject([{ dice: '1d10+3' }]);
  });

  it('is locked when it has every cantrip that fits, also before the cantrip is chosen', () => {
    const only = { ...once, 'class:warlock#cantrips-1': picks('spell:eldritch-blast', 'spell:mage-hand') };
    const { [cantrip]: _, ...unanswered } = only;
    const reasonIn = (choices: Record<string, ChoiceSelection>) =>
      offerOf(stepOf('class', warlock(5, choices)), invocations(5)).reasonOf(agonizing);

    expect(reasonIn(only)).toBe('You already have this for every option that fits.');
    expect(reasonIn(unanswered)).toBe('You already have this for every option that fits.');
  });

  it('names the missing cantrip when the one it improves is gone', () => {
    const none = { ...once, 'class:warlock#cantrips-1': picks('spell:minor-illusion', 'spell:mage-hand') };

    expect(offerOf(stepOf('class', warlock(5, none)), invocations(5)).reasonOf(agonizing)).toBe(
      'From level 2. Prerequisite: a Warlock Cantrip That Deals Damage. Choose it in the step “Spells” first, then come back to this choice.',
    );
  });

  it('is refused twice in the same choice, and says so', () => {
    const doubled = warlock(5, { ...known, [invocations(2)]: picks(agonizing, agonizing) });
    const messages = (locale: string) =>
      validateStep({ workflow: 'create', step: 'class', character: doubled }, testHost({ extra: invented, locale }))
        .filter(({ choice }) => choice === id(invocations(2)))
        .map(({ message }) => message);

    expect(messages('en').join()).toContain('only once in the same choice');
    expect(messages('de').join()).toContain('nur einmal in derselben Wahl');
  });

  it('asks again at a level-up after the pick that had the cantrip was swapped away', () => {
    const five = { ...twice, [cantrip]: picks('spell:eldritch-blast', 'spell:chill-touch') };
    const six = { ...five, [invocations(2)]: picks('feature:warlock-devils-sight') };
    const sixDone = { ...six, [cantrip]: picks('spell:chill-touch') };
    const seven = { ...sixDone, [invocations(7)]: picks(agonizing) };

    expect(levelUpIssues('spells', warlock(5, five), warlock(6, six), cantrip)).toEqual([[cantrip, 'count-mismatch']]);
    expect(levelUpIssues('spells', warlock(5, five), warlock(6, sixDone), cantrip)).toEqual([]);
    expect(levelUpIssues('spells', warlock(6, sixDone), warlock(7, seven), cantrip)).toEqual([
      [cantrip, 'count-mismatch'],
    ]);
  });

  it('can be replaced by itself at a level-up, for another cantrip', () => {
    const before = warlock(6, once);
    const draft = warlock(7, {
      ...once,
      [invocations(2)]: picks('feature:warlock-devils-sight'),
      [invocations(7)]: picks(agonizing),
      [cantrip]: picks('spell:chill-touch'),
    });

    expect(offerOf(stepOf('spells', draft, 'level-up', before), cantrip).choice).toBeDefined();
    expect(levelUpIssues('spells', before, draft, cantrip)).toEqual([]);
  });

  it('gives another Origin feat each time, whose own choices the app keeps', () => {
    const initiate = 'feat:magic-initiate-wizard';
    const taken = {
      ...known,
      [invocations(2)]: picks(lessons),
      [invocations(5)]: picks(lessons),
      [feat]: picks('feat:savage-attacker', initiate),
    };
    const cantrips = `${initiate}#cantrips`;
    const draft = warlock(5, { ...taken, [cantrips]: picks('spell:light', 'spell:mage-hand') });

    expect(offerOf(stepOf('class', draft), feat).choice).toMatchObject({ count: { min: 2, max: 2 } });
    expect(offerOf(stepOf('spells', draft), cantrips).choice).toBeDefined();
    expect(sourcesInApp(draft, initiate)).toEqual([feat]);
    expect(sourcesInApp(draft, 'spell:light')).toEqual([cantrips]);
  });

  it('asks for the choices of a feat that comes twice in different ways', () => {
    const draft = character(
      'warlock',
      5,
      {
        [invocations(2)]: picks(lessons),
        [feat]: picks('feat:skilled'),
        'species:human#versatile': picks('feat:skilled'),
      },
      'species:human',
    );

    expect(offerOf(stepOf('species', draft), 'feat:skilled#skills-or-tools').choice).toMatchObject({
      count: { min: 6, max: 6 },
    });
  });
});
