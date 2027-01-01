import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type ChoiceSelection, type Entry, matchesFilter } from '@lorewyrm/plugin-api';

import { appWith } from './test/app';
import { leveled } from './test/leveled';
import { packEntries } from './test/pack';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const invocations = ['agonizing-blast', 'eldritch-spear', 'repelling-blast'] as const;

const sting: Entry = {
  id: id('spell:glass-sting'),
  type: 'spell',
  name: { en: 'Glass Sting' },
  tags: ['evocation', 'cantrip'],
  data: { level: 0, school: 'evocation', classes: [], castingTime: 'Action', range: '60 feet', rangeFeet: 60 },
  rolls: [{ id: 'attack', type: 'attack', stat: 'spellAttack', damage: [{ id: 'hit', type: 'damage', dice: '1d6' }] }],
};
const patron: Entry = {
  id: id('subclass:glass-patron'),
  type: 'subclass',
  name: { en: 'Glass Patron' },
  data: { class: 'warlock' },
  progression: { track: 'level', max: 20, steps: [{ at: 3, grants: [{ type: 'entry', entry: id('feature:glass-gift') }] }] },
};
const gift: Entry = {
  id: id('feature:glass-gift'),
  type: 'feature',
  name: { en: 'Glass Gift' },
  data: { class: 'warlock', subclass: 'glass-patron' },
  grants: [{ type: 'entry', entry: sting.id, as: 'cantrip' }],
};
const extra = [sting, patron, gift];
const app = appWith(extra);
const spells = [...packEntries, ...extra].filter(({ type }) => type === 'spell');

function warlock(
  invocation: string,
  { tome, own = ['spell:mage-hand', 'spell:minor-illusion'], picked, subclass = 'subclass:fiend-patron', choices = {} }: {
    tome?: string[];
    own?: string[];
    picked?: string;
    subclass?: string;
    choices?: Record<string, ChoiceSelection>;
  },
): CharacterDraft {
  const all: Record<string, ChoiceSelection> = {
    'class:warlock#subclass': picks(subclass),
    'class:warlock#cantrips-1': picks(...own),
    'class:warlock#eldritch-invocations-1': picks('feature:warlock-pact-of-the-tome'),
    'class:warlock#eldritch-invocations-2': picks(`feature:warlock-${invocation}`),
    ...(tome ? { 'feature:warlock-pact-of-the-tome#tome-cantrips': picks(...tome) } : {}),
    ...(picked ? { [`feature:warlock-${invocation}#cantrip`]: picks(picked) } : {}),
    ...choices,
  };
  return leveled([['warlock', 3]], {
    choices: Object.fromEntries(Object.entries(all).map(([key, selection]) => [id(key), selection])),
  });
}

function ask(invocation: string, character: CharacterDraft) {
  const key = id(`feature:warlock-${invocation}#cantrip`);
  const { choices = [], states = {}, issues } = app.at({ workflow: 'create', step: 'spells', character });
  const choice = choices.find((offered) => offered.key === key)?.choice;
  const locked = (states[key]?.limits ?? []).filter(({ max }) => max === 0).flatMap(({ options }) => options);
  return {
    free: spells
      .filter((spell) => choice?.type === 'pick' && matchesFilter(spell, choice.from!) && !locked.includes(spell.id))
      .map((spell) => spell.id.replace('dnd-2024:', ''))
      .sort(),
    codes: issues.filter((issue) => issue.choice === key).map(({ code }) => code),
  };
}

describe.each(invocations)('%s', (invocation) => {
  const tome = ['spell:fire-bolt', 'spell:guidance', 'spell:light'];

  it('takes a cantrip from the Pact of the Tome', () => {
    const character = warlock(invocation, { tome });

    expect(ask(invocation, character).free).toEqual(['spell:fire-bolt']);
    expect(ask(invocation, warlock(invocation, { tome, picked: 'spell:fire-bolt' })).codes).toEqual([]);
  });

  it('takes a cantrip that a feature of the patron gives', () => {
    const own = ['spell:eldritch-blast', 'spell:mage-hand'];
    const of = (picked?: string) => warlock(invocation, { own, subclass: 'subclass:glass-patron', picked });

    expect(ask(invocation, of()).free).toEqual(['spell:eldritch-blast', 'spell:glass-sting']);
    expect(ask(invocation, of('spell:glass-sting')).codes).toEqual([]);
  });

  it('still asks for damage', () => {
    const own = ['spell:eldritch-blast', 'spell:mage-hand'];

    expect(ask(invocation, warlock(invocation, { tome, own, picked: 'spell:light' })).codes).toEqual(['not-allowed']);
  });

  it('does not take a cantrip that a feat gives', () => {
    const choices = {
      'background:sage#feat': picks('feat:magic-initiate-wizard'),
      'feat:magic-initiate-wizard#cantrips': picks('spell:fire-bolt', 'spell:light'),
    };
    const draft = warlock(invocation, { own: ['spell:eldritch-blast', 'spell:mage-hand'], picked: 'spell:fire-bolt', choices });
    const character = { ...draft, entries: [...draft.entries, { id: id('background:sage') }] };

    expect(ask(invocation, character)).toEqual({ free: ['spell:eldritch-blast'], codes: ['not-allowed'] });
  });

  it('does not take a cantrip of another class', () => {
    const draft = leveled([['warlock', 3], ['sorcerer', 1]]);
    const { choices } = warlock(invocation, {
      own: ['spell:eldritch-blast', 'spell:mage-hand'],
      picked: 'spell:fire-bolt',
      choices: { 'class:sorcerer#cantrips-1': picks('spell:fire-bolt', 'spell:light') },
    });
    const character = { ...draft, choices: { ...draft.choices, ...choices } };

    expect(ask(invocation, character)).toEqual({ free: ['spell:eldritch-blast'], codes: ['not-allowed'] });
  });
});

describe('the other requirements of a cantrip of the Pact of the Tome', () => {
  const own = ['spell:eldritch-blast', 'spell:mage-hand'];

  it('are an attack roll for Repelling Blast', () => {
    const tome = ['spell:sacred-flame', 'spell:light', 'spell:guidance'];

    expect(ask('repelling-blast', warlock('repelling-blast', { tome, own })).free).toEqual(['spell:eldritch-blast']);
    expect(ask('agonizing-blast', warlock('agonizing-blast', { tome, own })).free).toEqual([
      'spell:eldritch-blast',
      'spell:sacred-flame',
    ]);
  });

  it('are a range of 10 feet for Eldritch Spear', () => {
    const tome = ['spell:shocking-grasp', 'spell:light', 'spell:guidance'];

    expect(ask('eldritch-spear', warlock('eldritch-spear', { tome, own })).free).toEqual(['spell:eldritch-blast']);
    expect(ask('repelling-blast', warlock('repelling-blast', { tome, own })).free).toEqual([
      'spell:eldritch-blast',
      'spell:shocking-grasp',
    ]);
  });
});

it('opens an invocation as soon as only the Pact of the Tome gives a fitting cantrip', () => {
  const key = id('class:warlock#eldritch-invocations-2');
  const request = (tome: string[]) => ({
    workflow: 'create',
    step: 'class',
    character: warlock('devils-sight', { tome }),
  });
  const locked = (tome: string[]) =>
    (app.at(request(tome)).states?.[key]?.limits ?? []).filter(({ max }) => max === 0).flatMap(({ options }) => options);
  const blasts = invocations.map((slug) => id(`feature:warlock-${slug}`));

  expect(locked(['spell:light', 'spell:guidance', 'spell:message'])).toEqual(expect.arrayContaining(blasts));
  expect(locked(['spell:fire-bolt']).filter((entry) => blasts.includes(entry))).toEqual([]);
});
