import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Choice, Entry, Grant } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { fighter, testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { options } from './workflow';

type LaterSpell = { id: string; origin: string; level: number };
type Place = { workflow: string; step: string };

const id = (local: string) => `dnd-2024:${local}`;
const entry = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local.split(':')[1]! },
  ...rest,
});
const gives = (local: string, as?: string): Grant => ({ type: 'entry', entry: id(local), ...(as ? { as } : {}) });
const prepares = (slug: string) => gives(`spell:${slug}`, 'always-prepared');
const oneOf = (choiceId: string, grants: Grant[], rest: { level?: number } = {}): Choice => ({
  id: choiceId,
  type: 'pick',
  count: 1,
  options: [
    { id: 'none', label: { en: 'none' } },
    { id: 'glass', label: { en: 'glass' }, grants },
  ],
  ...rest,
});
const byLevel = (...steps: NonNullable<Entry['progression']>['steps']): Pick<Entry, 'progression'> => ({
  progression: { track: 'level', steps },
});

const invented: Entry[] = [
  ...['chime', 'shard', 'veil'].map((slug) => entry(`spell:${slug}`, { tags: ['leveled', 'level-1'] })),
  entry('feature:option-in-step', byLevel({ at: 6, choices: [oneOf('facet', [prepares('chime')])] })),
  entry('feature:option-with-level', { choices: [oneOf('facet', [prepares('chime')], { level: 7 })] }),
  entry('feature:option-before-step', {
    choices: [oneOf('facet', [prepares('chime')], { level: 3 })],
    ...byLevel({ at: 9, grants: [prepares('chime')] }),
  }),
  entry('feature:choice-in-option', {
    choices: [
      oneOf(
        'facet',
        [{ type: 'choice', choice: { id: 'inner', type: 'pick', count: 1, from: { types: ['feature'] } } }],
        { level: 5 },
      ),
    ],
  }),
  entry('feature:gives-feature', byLevel({ at: 4, grants: [gives('feature:given')] })),
  entry('feature:given', byLevel({ at: 2, grants: [prepares('chime')] }, { at: 8, grants: [prepares('shard')] })),
  entry('feature:given-early', { grants: [prepares('veil')] }),
  entry('feature:twice', byLevel({ at: 5, grants: [prepares('chime')] }, { at: 11, grants: [prepares('chime')] })),
  entry(
    'feature:named-first',
    byLevel({ at: 3, grants: [gives('spell:chime')] }, { at: 6, grants: [prepares('chime')] }),
  ),
  entry('species:linked', {
    data: { linkedChoices: [{ choice: 'kin-5', sameAs: 'kin' }] },
    choices: [oneOf('kin', [])],
    ...byLevel({ at: 5, choices: [oneOf('kin-5', [prepares('chime')])] }),
  }),
  entry('class:glassmith', {
    data: { hitDie: 8, savingThrows: ['int', 'wis'], spellcastingAbility: 'int' },
    ...byLevel({ at: 3, choices: [{ id: 'subclass', type: 'pick', count: 1, from: { types: ['subclass'] } }] }),
  }),
  entry('subclass:glass-path', byLevel({ at: 1, grants: [prepares('chime')] }, { at: 7, grants: [prepares('shard')] })),
];

const host = testHost({ extra: invented });
const highestLevel = 20;
const inSpells: Place = { workflow: 'create', step: 'spells' };
const atFeatOfBackground: Place = { workflow: 'create', step: 'background' };

function ownedAt(draft: CharacterDraft, level: number, { workflow, step }: Place) {
  const { states = {} } = options({ workflow, step, character: { ...draft, level } }, host);
  return Object.values(states).flatMap(({ owned = [] }) => owned);
}

function laterSpells(draft: CharacterDraft, level: number, place = inSpells): LaterSpell[] {
  return ownedAt(draft, level, place).flatMap(({ id: ownedId, origin = '' }) => {
    const [, from, fromLevel] = /(?:^|; )([^;]*), from level (\d+)$/.exec(origin) ?? [];
    return from ? [{ id: ownedId.replace('owned:', ''), origin: from, level: Number(fromLevel) }] : [];
  });
}

function grantedAt(draft: CharacterDraft, level: number): string[] {
  return activeCharacter({ ...draft, level }, host, { isTolerant: true })
    .entries.filter(({ sources }) => sources.some(({ from, role }) => role && !from.includes('#')))
    .filter((found) => found.entry.type === 'spell')
    .map((found) => found.entry.id);
}

function laterByEveryLevel(draft: CharacterDraft, level: number, place = inSpells): LaterSpell[] {
  const listed = new Set(grantedAt(draft, level));
  const later: LaterSpell[] = [];
  for (let next = level + 1; next <= highestLevel; next++) {
    for (const spell of grantedAt(draft, next).filter((granted) => !listed.has(granted))) {
      listed.add(spell);
      const origin = ownedAt(draft, next, place).find((owned) => owned.id === `owned:${spell}`)!.origin!;
      later.push({ id: spell, origin, level: next });
    }
  }
  return later;
}

function withFirstOptions(draft: CharacterDraft): CharacterDraft {
  const open = activeCharacter({ ...draft, level: highestLevel }, host).entries.flatMap(({ choices }) =>
    choices.flatMap(({ key, choice }) =>
      choice.type === 'pick' && choice.options && !draft.choices[key] ? [[key, choice.options[0]!.id] as const] : [],
    ),
  );
  return open.length === 0
    ? draft
    : withFirstOptions({
        ...draft,
        choices: { ...draft.choices, ...Object.fromEntries(open.map(([key, option]) => [key, { options: [option] }])) },
      });
}

describe('the spells that come later', () => {
  const species = ofType(packEntries, 'species');

  it.each(ofType(packEntries, 'subclass').map((subclass) => [classOf(subclass), subclass.id]))(
    'are the ones a trace of every level finds for %s with every species',
    (classId, subclassId) => {
      const found = species.flatMap((kin) => {
        const draft = withFirstOptions(
          fighter({
            entries: [{ id: classId }, { id: kin.id }, { id: id('background:sage') }],
            choices: { [`${classId}#subclass`]: { entries: [subclassId] } },
          }),
        );
        return [1, 3, 6, 11].map((level) => {
          const later = laterSpells(draft, level, atFeatOfBackground);
          expect(later, `${kin.id} at level ${level}`).toEqual(laterByEveryLevel(draft, level, atFeatOfBackground));
          if (options({ ...inSpells, character: { ...draft, level } }, host).choices!.length > 0) {
            expect(laterSpells(draft, level), `${kin.id} at level ${level}`).toEqual(later);
          }
          return later.length;
        });
      });

      expect(Math.max(...found)).toBeGreaterThan(0);
    },
  );

  it('are found at a feat picked at a level-up', () => {
    const draft = fighter({
      entries: ['class:fighter', 'species:tiefling'].map((local) => ({ id: id(local) })),
      choices: {
        [id('species:tiefling#legacy')]: { options: ['infernal'] },
        [id('class:fighter#feat-4')]: { entries: [id('feat:magic-initiate-wizard')] },
      },
    });

    expect(laterSpells(draft, 4, { workflow: 'level-up', step: 'features' })).toEqual([
      { id: id('spell:darkness'), origin: 'Species Tiefling', level: 5 },
    ]);
  });

  const facet = (feature: string) => ({ [id(`feature:${feature}#facet`)]: { options: ['glass'] } });

  it.each<[string, string[], CharacterDraft['choices'], [string, number][]]>([
    ['an option of a step', ['feature:option-in-step'], facet('option-in-step'), [['chime', 6]]],
    ['an option of a choice with a level', ['feature:option-with-level'], facet('option-with-level'), [['chime', 7]]],
    ['an option before a named step', ['feature:option-before-step'], facet('option-before-step'), [['chime', 3]]],
    [
      'a choice inside an option',
      ['feature:choice-in-option'],
      {
        ...facet('choice-in-option'),
        [id('feature:choice-in-option#inner')]: { entries: [id('feature:given-early')] },
      },
      [['veil', 5]],
    ],
    ['a feature of a feature', ['feature:gives-feature'], {}, [['chime', 4], ['shard', 8]]],
    ['a linked choice', ['species:linked'], { [id('species:linked#kin')]: { options: ['glass'] } }, [['chime', 5]]],
    [
      'a subclass of a later level',
      ['class:glassmith'],
      { [id('class:glassmith#subclass')]: { entries: [id('subclass:glass-path')] } },
      [['chime', 3], ['shard', 7]],
    ],
    ['two steps with the same spell', ['feature:twice'], {}, [['chime', 5]]],
    ['a step that names the spell before one gives it', ['feature:named-first'], {}, [['chime', 6]]],
    ['two features with the same spell', ['feature:twice', 'feature:gives-feature'], {}, [['chime', 4], ['shard', 8]]],
  ])('are found in %s', (_, owned, choices, expected) => {
    const classes = owned.some((local) => local.startsWith('class:')) ? [] : ['class:fighter'];
    const draft = fighter({
      entries: [...classes, ...owned, 'feat:magic-initiate-wizard'].map((local) => ({ id: id(local) })),
      choices,
    });

    const found = laterSpells(draft, 1);

    expect(found.map(({ id: spell, level }) => [spell.replace(id('spell:'), ''), level])).toEqual(expected);
    for (let level = 1; level <= highestLevel; level++) {
      expect(laterSpells(draft, level)).toEqual(laterByEveryLevel(draft, level));
    }
  });
});
