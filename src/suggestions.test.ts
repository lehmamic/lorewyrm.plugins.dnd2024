import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type ChoiceSelection, type Entry, pickedIds } from '@lorewyrm/plugin-api';

import { readFileSync } from 'node:fs';

import classes from '../srd/entries/class.json';
import { fighter, testHost, wizard } from './test/characters';
import { options, validateStep } from './workflow';

const method = 'create#ability-method';
const array = 'create#standard-array';
const pointBuy = 'create#point-buy';
const rolled = 'create#rolled-scores';
const sageBonus = 'dnd-2024:background:sage#ability-scores';
const host = testHost();

function sage(methodId: string, choices: CharacterDraft['choices'] = {}): CharacterDraft {
  return wizard({
    values: {},
    choices: { [method]: { options: [methodId] }, ...choices },
    entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:background:sage' }],
  });
}

const statesOf = (character: CharacterDraft, step = 'abilities', on = host) =>
  options({ workflow: 'create', step, character }, on).states ?? {};

const suggestionOf = (character: CharacterDraft, key: string) => statesOf(character)[key]?.suggestion;

function taken(character: CharacterDraft, key: string): CharacterDraft {
  const selection = suggestionOf(character, key)!.selection as ChoiceSelection;
  return { ...character, choices: { ...character.choices, [key]: selection } };
}

const issuesOf = (character: CharacterDraft, on = host) =>
  validateStep({ workflow: 'create', step: 'abilities', character }, on);

describe('the standard array by class', () => {
  it('matches the table of the book', () => {
    const chapter = readFileSync(`${import.meta.dirname}/../srd/book/en/03-character-creation.md`, 'utf8');
    const rows = chapter.split('**Standard Array by Class**')[1]!.split('\n\n')[1]!.split('\n').slice(2);
    const table = rows.map((row) => {
      const [name, ...numbers] = row.split('|').map((cell) => cell.trim()).filter(Boolean);
      const [str, dex, con, int, wis, cha] = numbers.map(Number);
      return [name, { str, dex, con, int, wis, cha }];
    });

    expect(classes.map(({ name, data }) => [name.en, data.standardArray])).toEqual(table);
  });
});

describe('suggestions at the ability scores', () => {
  const wizardScores = { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 };

  it('hands out the standard array as the table of the class says', () => {
    expect(suggestionOf(sage('standard-array'), array)).toEqual({
      selection: { assign: wizardScores },
      from: 'dnd-2024:class:wizard',
    });
    expect(issuesOf(taken(sage('standard-array'), array)).map(({ choice }) => choice)).toEqual([sageBonus]);
  });

  it('buys the same scores for 27 points', () => {
    const { spend } = suggestionOf(sage('point-buy'), pointBuy)!.selection as ChoiceSelection;

    expect(spend).toEqual({ str: 0, dex: 4, con: 5, int: 9, wis: 7, cha: 2 });
    const bought = { ...sage('point-buy', { [pointBuy]: { spend: spend! } }), values: wizardScores };
    expect(issuesOf(bought).map(({ choice }) => choice)).toEqual([sageBonus]);
  });

  it('hands out the rolled numbers in the order of the table and nothing before the roll', () => {
    expect(suggestionOf(sage('roll'), rolled)).toBeUndefined();
    const character = sage('roll', { [rolled]: { rolls: [9, 17, 11, 6, 14, 14] } });

    expect(suggestionOf(character, rolled)!.selection).toEqual({
      rolls: [9, 17, 11, 6, 14, 14],
      assign: { str: 6, dex: 11, con: 14, int: 17, wis: 14, cha: 9 },
    });
    expect(issuesOf(taken(character, rolled)).map(({ choice }) => choice)).toEqual([sageBonus]);
  });

  it('puts the bonus of the background on the two abilities the class wants most', () => {
    const character = taken(taken(sage('standard-array'), array), sageBonus);

    expect(character.choices[sageBonus]).toEqual({ assign: { int: 2, wis: 1 } });
    expect(issuesOf(character)).toEqual([]);
  });

  it('keeps the bonus below 20', () => {
    const character = sage('roll', {
      [rolled]: { rolls: [18, 18, 18, 18, 18, 18], assign: { str: 18, dex: 18, con: 18, int: 18, wis: 18, cha: 18 } },
      'dnd-2024:feat:ability-score-improvement#abilities': { assign: { int: 2 } },
    });
    character.entries.push({ id: 'dnd-2024:feat:ability-score-improvement' });

    expect(suggestionOf(character, sageBonus)!.selection).toEqual({ assign: { wis: 2, con: 1 } });
  });

  it('marks the primary abilities of the class', () => {
    const states = statesOf(sage('standard-array'));

    expect(states[array]!.options).toEqual({ int: { recommended: true } });
    expect(states[sageBonus]!.options).toEqual({ int: { recommended: true } });
  });

  it.each([
    ['an incomplete table', { int: 15 }],
    ['no table', undefined],
  ])('suggests nothing with %s and still marks the primary abilities', (_, standardArray) => {
    const partial = {
      ...host,
      entries: {
        get: <T>(id: string) => {
          const entry = host.entries.get<Entry>(id);
          const data = entry?.data as { standardArray?: object } | undefined;
          return (
            id === 'dnd-2024:class:wizard' ? { ...entry, data: { ...data, standardArray } } : entry
          ) as T | null;
        },
      },
    };

    const states = statesOf(sage('standard-array'), 'abilities', partial);

    expect(states[array]!.suggestion).toBeUndefined();
    expect(states[sageBonus]!.suggestion).toBeUndefined();
    expect(states[array]!.options).toEqual({ int: { recommended: true } });
    expect(states[sageBonus]!.options).toEqual({ int: { recommended: true } });
  });
});

describe('the cantrip of a High Elf', () => {
  const highElf = (choices: CharacterDraft['choices'] = {}) =>
    fighter({
      entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:species:elf' }],
      choices: { 'dnd-2024:species:elf#lineage': { options: ['high-elf'] }, ...choices },
    });

  it('is suggested in the step Spells', () => {
    const { choices, states } = options({ workflow: 'create', step: 'spells', character: highElf() }, host);
    const key = choices!.find(({ choice }) => choice.type === 'pick' && choice.from?.types?.includes('spell'))!.key;
    const { suggestion } = states![key]!;

    expect(suggestion!.from).toBe('dnd-2024:species:elf');
    expect(pickedIds(suggestion!.selection as ChoiceSelection)).toEqual(['dnd-2024:spell:prestidigitation']);
    const picked = highElf({ [key]: suggestion!.selection as ChoiceSelection });
    const issues = validateStep({ workflow: 'create', step: 'spells', character: picked }, host);
    expect(issues.filter(({ choice }) => choice === key)).toEqual([]);
  });
});
