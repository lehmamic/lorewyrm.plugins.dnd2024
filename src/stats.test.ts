import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { originKinds } from './origins';
import { deriveStats } from './stats';
import { fighter, testHost, wizard } from './test/characters';
import { pack } from './test/pack';

const boon: Entry = {
  id: 'dnd-2024:feat:test-boon',
  type: 'feat',
  name: { en: 'Test Boon' },
  grants: [
    { type: 'value', target: 'str', amount: 2 },
    { type: 'value', target: 'armorClass', amount: 1 },
    { type: 'value', target: 'dex', amount: 18, mode: 'min' },
    { type: 'value', target: 'cha', amount: 10, mode: 'max' },
    { type: 'value', target: 'speed', amount: 30, mode: 'set' },
    { type: 'entry', entry: 'dnd-2024:skill:stealth', as: 'proficiency' },
    { type: 'entry', entry: 'dnd-2024:skill:stealth', as: 'expertise' },
    { type: 'entry', entry: 'dnd-2024:skill:arcana', as: 'expertise' },
    { type: 'entry', entry: 'dnd-2024:skill:arcana', as: 'proficiency' },
  ],
  progression: {
    track: 'level',
    steps: [
      { at: 1, values: { rage: 2 } },
      { at: 3, values: { rage: 3 } },
    ],
  },
};

const chooser: Entry = {
  id: 'dnd-2024:feat:test-chooser',
  type: 'feat',
  name: { en: 'Test Chooser' },
  grants: [
    {
      type: 'choice',
      choice: {
        id: 'skill',
        type: 'pick',
        count: 1,
        options: [{ id: 'history', grants: [{ type: 'entry', entry: 'dnd-2024:skill:history', as: 'proficiency' }] }],
      },
    },
  ],
};

describe('deriveStats', () => {
  it('applies value grants to abilities first and to derived values last', () => {
    const host = testHost({ extra: [boon] });

    const { values } = deriveStats(fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id: boon.id }] }), host);

    expect(values).toMatchObject({ str: 17, dex: 18, dexModifier: 4, cha: 10, armorClass: 15, speed: 30 });
  });

  it('lets expertise win over proficiency in any order', () => {
    const host = testHost({ extra: [boon] });

    const { values } = deriveStats(fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id: boon.id }] }), host);

    expect(values['skill.stealth']).toBe(4 + 2 * 2);
    expect(values['skill.arcana']).toBe(-1 + 2 * 2);
  });

  it('takes progression values up to the character level', () => {
    const host = testHost({ extra: [boon] });
    const entries = [{ id: 'dnd-2024:class:fighter' }, { id: boon.id }];

    expect(deriveStats(fighter({ level: 2, entries }), host).values.rage).toBe(2);
    expect(deriveStats(fighter({ level: 3, entries }), host).values.rage).toBe(3);
  });

  it('follows choices granted by an entry', () => {
    const host = testHost({ extra: [chooser] });

    const { values } = deriveStats(
      fighter({
        entries: [{ id: 'dnd-2024:class:fighter' }, { id: chooser.id }],
        choices: { 'dnd-2024:feat:test-chooser#skill': { options: ['history'] } },
      }),
      host,
    );

    expect(values['skill.history']).toBe(-1 + 2);
  });

  it('ignores progression choices above the character level', () => {
    const host = testHost();
    const choices = {
      'dnd-2024:class:wizard#feat-4': { entries: ['dnd-2024:feat:ability-score-improvement'] },
      'dnd-2024:feat:ability-score-improvement#abilities': { assign: { int: 2 } },
    };
    const entries = [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:feat:ability-score-improvement' }];

    expect(deriveStats(wizard({ level: 4, entries, choices }), host).values.int).toBe(19);
  });

  it('gives spellcasting values only to casters', () => {
    const host = testHost();

    expect(deriveStats(wizard(), host).values).toMatchObject({ spellSaveDc: 13, spellAttack: 5 });
    expect(deriveStats(fighter(), host).values).not.toHaveProperty('spellSaveDc');
  });

  it('derives passive perception after value grants on the skill', () => {
    const keen: Entry = {
      id: 'dnd-2024:feat:test-keen',
      type: 'feat',
      name: { en: 'Test Keen' },
      grants: [
        { type: 'value', target: 'skill.perception', amount: 2 },
        { type: 'value', target: 'passive.perception', amount: 5 },
      ],
    };
    const host = testHost({ extra: [keen] });

    const { values } = deriveStats(fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id: keen.id }] }), host);

    expect(values['skill.perception']).toBe(2);
    expect(values['passive.perception']).toBe(10 + 2 + 5);
  });

  it('needs a class', () => {
    expect(() => deriveStats(fighter({ entries: [] }), testHost())).toThrow('The character has no class.');
  });
});

describe('the spellcasting ability', () => {
  const id = (local: string) => `dnd-2024:${local}`;
  const name = (en: string) => ({ en, de: `${en} (de)` });
  const gift = (slug: string, spell: string, rest: Partial<Entry> = {}): Entry => ({
    id: id(`feature:${slug}`),
    type: 'feature',
    name: name(slug),
    grants: [{ type: 'entry', entry: id(`spell:${spell}`), as: 'prepared' }],
    ...rest,
  });
  const ownAbility = gift('glass-gift', 'poison-spray', {
    grants: [
      { type: 'entry', entry: id('spell:poison-spray'), as: 'cantrip' },
      {
        type: 'choice',
        choice: { id: 'spellcasting-ability', type: 'pick', count: 1, options: [{ id: 'cha' }] },
      },
    ],
  });
  const glassmage: Entry = {
    id: id('class:glassmage'),
    type: 'class',
    name: name('Glassmage'),
    data: { hitDie: 8, savingThrows: ['int', 'wis'] },
  };
  const school: Entry = {
    id: id('subclass:glass-school'),
    type: 'subclass',
    name: name('Glass School'),
    grants: [{ type: 'entry', entry: id('feature:glass-lore') }],
  };
  const lore = gift('glass-lore', 'fire-bolt', { data: { spellcastingAbility: 'int' } });

  function attacksOf(draft: CharacterDraft, extra: Entry[]) {
    const rolls = describeRolls({ character: draft }, testHost({ extra }));
    return Object.fromEntries(rolls.map((roll) => [roll.id, roll.modifier]));
  }

  it('of a feature of its own counts for its spell, next to the class', () => {
    const draft = wizard({
      values: { str: 8, dex: 12, con: 13, int: 17, wis: 10, cha: 13 },
      choices: { [`${ownAbility.id}#spellcasting-ability`]: { options: ['cha'] } },
      entries: [{ id: id('class:wizard') }, { id: ownAbility.id }, { id: id('spell:fire-bolt'), as: 'cantrip' }],
    });

    expect(attacksOf(draft, [ownAbility])).toMatchObject({
      'fire-bolt-attack': 5,
      'spell-attack': 5,
    });
    expect(describeRolls({ character: draft }, testHost({ extra: [ownAbility] }))).toContainEqual(
      expect.objectContaining({ id: 'poison-spray-attack', modifier: 3 }),
    );
  });

  it('that a feature or a subclass names goes to its spells and to the sheet of a class without one', () => {
    const draft = wizard({ entries: [{ id: glassmage.id }, { id: school.id }] });
    const host = testHost({ extra: [glassmage, school, lore] });

    expect(deriveStats(draft, host).values).toMatchObject({ spellcastingModifier: 3, spellAttack: 5, spellSaveDc: 13 });
    expect(deriveStats(draft, host).texts!.spellcastingModifier).toEqual({ en: '+3 (INT)', de: '+3 (INT)' });
    expect(attacksOf(draft, [glassmage, school, lore])).toMatchObject({ 'fire-bolt-attack': 5, 'spell-attack': 5 });
  });

  it('goes from a subclass to a spell of its feature', () => {
    const named: Entry = { ...school, data: { spellcastingAbility: 'int' } };
    const plain = gift('glass-lore', 'fire-bolt');
    const draft = wizard({ entries: [{ id: id('class:cleric') }, { id: named.id }] });

    expect(attacksOf(draft, [named, plain])).toMatchObject({ 'fire-bolt-attack': 5, 'spell-attack': 4 });
  });

  it('keeps a spell attack changed by hand in the value and in the roll', () => {
    const draft = wizard({ play: { overrides: { spellAttack: 9 } } });
    const host = testHost();

    expect(deriveStats(draft, host).values.spellAttack).toBe(9);
    expect(attacksOf(draft, [])).toMatchObject({ 'spell-attack': 9 });
  });
});

describe('the origin of a spell that a linked choice gives', () => {
  const id = (local: string) => `dnd-2024:${local}`;
  const rolesOf = (draft: CharacterDraft, spell: string) =>
    deriveStats(draft, testHost()).entries!.find((entry) => entry.id === id(`spell:${spell}`))?.roles;
  const highElf = fighter({
    level: 5,
    entries: [{ id: id('class:fighter') }, { id: id('species:elf') }],
    choices: { [id('species:elf#lineage')]: { options: ['high-elf'] } },
  });

  it('is a role, because the app finds no stored pick for it', () => {
    expect(rolesOf(highElf, 'detect-magic')).toEqual(['from-species', 'always-prepared']);
  });

  it('is no role when a source of its own gives the spell too', () => {
    const picked = { ...highElf, entries: [...highElf.entries, { id: id('spell:detect-magic'), as: 'prepared' }] };

    expect(rolesOf(picked, 'detect-magic')).not.toContain('from-species');
  });

  it.each([
    { given: ['spellbook'], roles: ['spellbook'] },
    { given: ['spellbook', 'prepared'], roles: ['from-species', 'spellbook', 'prepared'] },
  ])('is a role next to $given only when the spell is more than listed in the spellbook', ({ given, roles }) => {
    const chime: Entry = { id: id('spell:chime'), type: 'spell', name: { en: 'Chime' }, data: { level: 1 } };
    const glassfolk: Entry = {
      id: id('species:glassfolk'),
      type: 'species',
      name: { en: 'Glassfolk' },
      data: { linkedChoices: [{ choice: 'kin-spells', sameAs: 'kin' }] },
      choices: [
        { id: 'kin', type: 'pick', count: 1, options: [{ id: 'clear', label: { en: 'Clear' } }] },
        {
          id: 'kin-spells',
          type: 'pick',
          count: 1,
          options: [
            {
              id: 'clear',
              label: { en: 'Clear' },
              grants: given.map((as) => ({ type: 'entry' as const, entry: chime.id, as })),
            },
          ],
        },
      ],
    };
    const draft = fighter({
      entries: [{ id: id('class:fighter') }, { id: glassfolk.id }],
      choices: { [`${glassfolk.id}#kin`]: { options: ['clear'] } },
    });
    const { entries } = deriveStats(draft, testHost({ extra: [glassfolk, chime] }));

    expect(entries!.find((entry) => entry.id === chime.id)?.roles).toEqual(roles);
  });

  it('has a label in the table for every kind of origin', () => {
    const table = pack.sheet!.sections!.flatMap(({ fields }) => fields).find((field) => field.table);

    expect(Object.keys(table!.roleLabels!)).toEqual(expect.arrayContaining(originKinds.map((kind) => `from-${kind}`)));
  });
});
