import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Choice, Entry } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { options, validateStep } from './workflow';

type Pick = Extract<Choice, { type: 'pick' }>;

const tinker = 'dnd-2024:class:tinker';
const arcana = 'dnd-2024:skill:arcana';
const key = (choice: string) => `${tinker}#${choice}`;

const cantrip = (id: string, more: Partial<Pick> = {}): Pick => ({
  id,
  type: 'pick',
  list: 'tinker-list',
  count: 1,
  grantAs: 'cantrip',
  label: { en: 'Tricks' },
  from: { types: ['spell'], tags: ['cantrip', 'wizard'] },
  ...more,
});
const skill = (id: string): Pick => cantrip(id, { grantAs: 'proficiency', from: { types: ['skill'] } });

const classWith = (entry: Partial<Entry>): Entry => ({
  id: tinker,
  type: 'class',
  name: { en: 'Tinker' },
  data: { hitDie: 8 },
  ...entry,
});

const character: CharacterDraft = {
  systemId: 'dnd-2024',
  level: 1,
  values: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  entries: [{ id: tinker }],
  choices: {},
};

function offered(entry: Entry, step: string, choice: string): Pick {
  const request = { workflow: 'create', step, character };
  const found = options(request, testHost({ extra: [entry] })).choices?.find((open) => open.key === key(choice));
  return found!.choice as Pick;
}

describe('choices of one list that differ', () => {
  it('asks for a choice after an optional one', () => {
    const entry = classWith({ choices: [cantrip('first', { optional: true }), cantrip('second')] });
    const issues = validateStep({ workflow: 'create', step: 'spells', character }, testHost({ extra: [entry] }));

    expect(offered(entry, 'spells', 'second').optional).toBeUndefined();
    expect(issues).toContainEqual(expect.objectContaining({ code: 'missing', choice: key('second') }));
  });

  it('keeps the changes of each choice', () => {
    const changes: Pick['changes'] = [{ at: 'long-rest', count: 1 }];
    const entry = classWith({ choices: [cantrip('first', { changes }), cantrip('second')] });

    expect(offered(entry, 'spells', 'first').changes).toEqual(changes);
    expect(offered(entry, 'spells', 'second').changes).toBeUndefined();
  });

  it('leaves out a skill that the character has where only the other choice allows it', () => {
    const entry = classWith({
      grants: [{ type: 'entry', entry: arcana, as: 'proficiency' }],
      choices: [skill('first'), skill('second')],
      data: {
        hitDie: 8,
        choiceRules: [
          { choice: 'first', ifAlready: true },
          { choice: 'second', onlyIf: { value: 'level', min: 1 } },
        ],
      },
    });

    expect(offered(entry, 'class', 'first').from?.exceptIds ?? []).not.toContain(arcana);
    expect(offered(entry, 'class', 'second').from?.exceptIds).toContain(arcana);
  });
});

it('reads what a further class gives in its data', () => {
  const grants = [{ type: 'entry', entry: arcana, as: 'proficiency' }];
  const statsWith = (multiclass: object) =>
    deriveStats(
      {
        ...character,
        level: 2,
        entries: [{ id: 'dnd-2024:class:fighter' }],
        choices: { 'level-up@2#class': { entries: [tinker] } },
      },
      testHost({ extra: [classWith({ data: { hitDie: 8, multiclass } })] }),
    ).values['skill.arcana'];

  expect(Number(statsWith({ grants })) - Number(statsWith({}))).toBe(2);
});
