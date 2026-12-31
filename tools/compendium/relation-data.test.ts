import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { withRelationData } from './relation-data.ts';

const id = (type: string, slug = 'glass') => `dnd-2024:${type}:${slug}`;

function entry(type: string, rest: Partial<Entry> = {}, slug = 'glass'): Entry {
  return { id: id(type, slug), type, name: { en: 'Glass' }, ...rest };
}

const grant = (entry: string, as?: string) => ({ type: 'entry' as const, entry, ...(as ? { as } : {}) });
const spell = (slug: string) => entry('spell', {}, slug);
const derived = (...entries: Entry[]) => withRelationData(entries)[0]!;

describe('withRelationData', () => {
  it('collects the always prepared spells of a subclass and of the features that it grants, each once', () => {
    const subclass = entry('subclass', {
      data: { class: 'glazier' },
      progression: {
        track: 'level',
        max: 20,
        steps: [{ at: 3, grants: [grant(id('spell', 'pane'), 'always-prepared'), grant(id('feature'))] }],
      },
    });
    const feature = entry('feature', {
      choices: [
        {
          id: 'kiln',
          type: 'pick',
          count: 1,
          label: { en: 'Kiln' },
          options: [
            {
              id: 'hot',
              label: { en: 'Hot' },
              grants: [grant(id('spell', 'shard'), 'always-prepared'), grant(id('spell', 'pane'), 'always-prepared')],
            },
          ],
        },
      ],
      grants: [grant(id('spell', 'bead'), 'cantrip')],
    });

    expect(derived(subclass, feature, spell('pane'), spell('shard'), spell('bead')).data).toEqual({
      class: 'glazier',
      alwaysPrepared: [id('spell', 'pane'), id('spell', 'shard')],
    });
  });

  it('leaves a subclass without such spells as it is', () => {
    const subclass = entry('subclass', { data: { class: 'glazier' } });

    expect(derived(subclass)).toEqual(subclass);
  });

  it.each([
    ['a level', { value: 'level', min: 4 }, ['level-4']],
    ['a feature', { has: id('feature', 'glass-craft') }, ['glass-craft-feature']],
    ['an ability', { value: 'str', min: 13 }, ['str-13']],
    ['one of two abilities', { any: [{ value: 'str', min: 13 }, { value: 'dex', min: 13 }] }, ['str-or-dex-13']],
    [
      'all of several',
      { all: [{ value: 'level', min: 19 }, { all: [{ has: id('feature', 'glass-craft') }] }] },
      ['level-19', 'glass-craft-feature'],
    ],
  ])('names the prerequisite of a feat that asks for %s', (_, prerequisites, keys) => {
    expect(derived(entry('feat', { prerequisites })).data?.['prerequisites']).toEqual(keys);
  });

  it.each([
    ['another feat', { has: id('feat') }],
    ['another value', { value: 'speed.walk', min: 30 }],
    ['abilities with two minima', { any: [{ value: 'str', min: 13 }, { value: 'dex', min: 15 }] }],
    ['a negation', { not: { has: id('feature') } }],
  ])('leaves out a prerequisite that asks for %s', (_, prerequisites) => {
    expect(derived(entry('feat', { prerequisites })).data).toBeUndefined();
  });

  it('names the fixed feat, skills and tools of a background', () => {
    const background = entry('background', {
      grants: [
        grant(id('feat')),
        grant(id('skill'), 'proficiency'),
        grant(id('tool'), 'proficiency'),
        grant(id('tool', 'spare')),
      ],
    });
    const granted = [entry('feat'), entry('skill'), entry('tool'), entry('tool', {}, 'spare')];

    expect(derived(background, ...granted).data).toEqual({
      feat: id('feat'),
      skills: [id('skill')],
      tools: [id('tool')],
    });
  });

  it('names no tool of a background whose tool is chosen', () => {
    const background = entry('background', { grants: [grant(id('feat')), grant(id('skill'), 'proficiency')] });

    expect(derived(background, entry('feat'), entry('skill')).data).toEqual({ feat: id('feat'), skills: [id('skill')] });
  });

  it('names the rule of the mastery of a weapon', () => {
    expect(derived(entry('weapon', { data: { mastery: 'sap' } })).data?.['masteryRule']).toBe('weapon-mastery-sap');
  });

  it('names the classes that can attune to a magic item', () => {
    const attunementBy = { [id('class')]: true, spellcaster: true, [id('species')]: true };

    expect(derived(entry('magic-item', { data: { attunementBy } })).data?.['attunementClasses']).toEqual([id('class')]);
  });

  it('tags a feature with its level', () => {
    expect(derived(entry('feature', { tags: ['glass'], data: { level: 3 } })).tags).toEqual(['glass', 'level-3']);
  });

  it.each(['spell', 'feat'])('removes the line that names the category of a %s', (type) => {
    const description = { en: '*Glass Craft (Glazier)*\n\nText with *stress*.', de: '*Glaskunst*\n\nText.' };

    expect(derived(entry(type, { description })).description).toEqual({ en: 'Text with *stress*.', de: 'Text.' });
  });

  it('removes the name of a curse at the head of its text', () => {
    const description = { en: '***Glass Eyes.*** It ***blurs.***', de: '***Glasaugen:*** Es verschwimmt.' };

    expect(derived(entry('curse', { description })).description).toEqual({
      en: 'It ***blurs.***',
      de: 'Es verschwimmt.',
    });
  });

  it('names the severities and the levels of the threats of a trap, each once', () => {
    const threats = [
      { severity: 'nuisance', minLevel: 1, maxLevel: 4 },
      { severity: 'deadly', minLevel: 5, maxLevel: 10 },
      { severity: 'deadly', minLevel: 11, maxLevel: 16 },
    ];

    expect(derived(entry('trap', { data: { threats } })).data).toEqual({
      threats,
      severity: ['nuisance', 'deadly'],
      levels: ['1-4', '5-10', '11-16'],
    });
  });

  it('keeps a line in italics of another type', () => {
    const description = { en: '*Glass Motto*\n\nText.' };

    expect(derived(entry('subclass', { description })).description).toEqual(description);
  });

  it('lists the features of a class by level, without those of its subclasses', () => {
    const feature = (slug: string, name: string, data: object) =>
      entry('feature', { name: { en: name, de: `${name}-de` }, data: { class: 'glass', ...data } }, slug);
    const entries = [
      entry('class', { description: { en: 'Text.', de: 'Text-de.' } }),
      entry('subclass', { description: { en: 'Subtext.' } }, 'mirror'),
      feature('late', 'Late', { level: 10 }),
      feature('early', 'Early', { level: 2 }),
      feature('twin', 'Twin', { level: 2 }),
      feature('option', 'Option', {}),
      feature('shine', 'Shine', { level: 3, subclass: 'mirror' }),
    ];
    const [owner, subclass] = withRelationData(entries);

    expect(owner!.description).toEqual({
      en: `Text.

**Features by Level**

| Level | Features |
|---|---|
| 2 | [Early](entry:${id('feature', 'early')}), [Twin](entry:${id('feature', 'twin')}) |
| 10 | [Late](entry:${id('feature', 'late')}) |`,
      de: `Text-de.

**Merkmale nach Stufe**

| Stufe | Merkmale |
|---|---|
| 2 | [Early-de](entry:${id('feature', 'early')}), [Twin-de](entry:${id('feature', 'twin')}) |
| 10 | [Late-de](entry:${id('feature', 'late')}) |`,
    });
    expect(subclass!.description!.en).toContain(`| 3 | [Shine](entry:${id('feature', 'shine')}) |`);
  });

  describe('with the class table of the book', () => {
    const feature = (slug: string, name: string, level: number) =>
      entry('feature', { name: { en: name, de: `${name}-de` }, data: { class: 'glass', level } }, slug);
    const owner = entry('class', { description: { en: 'Text.', de: 'Text-de.' } });
    const polish = feature('polish', 'Polish', 2);
    const gift = entry('feat', { name: { en: 'Gift', de: 'Gabe' } }, 'gift');
    const book = new Map([
      [
        'glass',
        {
          en: [
            { level: 2, features: ['Polish (one use)', 'Glass Subclass'] },
            { level: 4, features: ['Gift'] },
            { level: 9, features: ['Polish (two uses)'] },
          ],
          de: [
            { level: 2, features: ['Glas-Unterklasse', 'Polish-de (einmal)'] },
            { level: 4, features: ['Gabe'] },
            { level: 9, features: ['Polish-de (zweimal)'] },
          ],
        },
      ],
    ]);

    it('lists every level, also those of a feature that comes again, a subclass and a feat', () => {
      const { description } = withRelationData([owner, polish, gift], book)[0]!;

      expect(description!.en!.split('\n').slice(-3)).toEqual([
        `| 2 | [Polish (one use)](entry:${polish.id}), Glass Subclass |`,
        `| 4 | [Gift](entry:${gift.id}) |`,
        `| 9 | [Polish (two uses)](entry:${polish.id}) |`,
      ]);
      expect(description!.de!.split('\n').slice(-3)).toEqual([
        `| 2 | Glas-Unterklasse, [Polish-de (einmal)](entry:${polish.id}) |`,
        `| 4 | [Gabe](entry:${gift.id}) |`,
        `| 9 | [Polish-de (zweimal)](entry:${polish.id}) |`,
      ]);
    });

    it('stops the build when the table lacks a feature at its level', () => {
      expect(() => withRelationData([owner, polish, feature('late', 'Late', 9)], book)).toThrow(/has no .*:late at level 9/);
    });
  });

  it('does not change the entries that are passed in', () => {
    const given = entry('feature', { tags: ['glass'], data: { level: 3 } });

    withRelationData([given]);

    expect(given).toEqual(entry('feature', { tags: ['glass'], data: { level: 3 } }));
  });
});
