import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost, wizard } from './test/characters';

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
