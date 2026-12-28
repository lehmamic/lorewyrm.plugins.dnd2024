import { type CharacterDraft, type Choice, type ChoiceIssue, choiceKey, sum } from '@lorewyrm/plugin-api';

import { type Ability, abilityKeys } from './tables';

export const createWorkflow = 'create';

export const methodKey = choiceKey(createWorkflow, 'ability-method');
export const standardArrayKey = choiceKey(createWorkflow, 'standard-array');
export const pointBuyKey = choiceKey(createWorkflow, 'point-buy');
export const rolledKey = choiceKey(createWorkflow, 'rolled-scores');

export const standardArray: readonly number[] = [15, 14, 13, 12, 10, 8];
const pointBudget = 27;
const lowestBought = 8;
const pointCosts = [0, 1, 2, 3, 4, 5, 7, 9];
const lowestRoll = 3;
const highestRoll = 18;

const targets = [...abilityKeys];

const standardArrayChoice: Choice = {
  id: 'standard-array',
  type: 'assign',
  label: { en: 'Standard array', de: 'Standardwerte' },
  targets,
  patterns: [[...standardArray]],
  mode: 'set',
};

const pointBuyChoice: Choice = {
  id: 'point-buy',
  type: 'budget',
  label: { en: 'Point buy', de: 'Punktekauf' },
  budget: pointBudget,
  mustSpendAll: true,
  items: targets.map((target) => ({ target, min: lowestBought, costs: pointCosts })),
};

const rolledChoice: Choice = {
  id: 'rolled-scores',
  type: 'roll',
  label: { en: 'Rolled scores', de: 'Gewürfelte Werte' },
  dice: '4d6kh3',
  targets,
  arrange: 'free',
};

const methods: Record<string, { key: string; choice: Choice }> = {
  'standard-array': { key: standardArrayKey, choice: standardArrayChoice },
  'point-buy': { key: pointBuyKey, choice: pointBuyChoice },
  roll: { key: rolledKey, choice: rolledChoice },
};

const methodChoice: Choice = {
  id: 'ability-method',
  type: 'pick',
  label: { en: 'Method', de: 'Methode' },
  count: 1,
  options: [
    {
      id: 'standard-array',
      label: { en: 'Standard array', de: 'Standardwerte' },
      summary: { en: 'Assign the scores 15, 14, 13, 12, 10, and 8.', de: 'Verteile die Werte 15, 14, 13, 12, 10 und 8.' },
      description: {
        en: 'Use the following six scores for your abilities: 15, 14, 13, 12, 10, 8.',
        de: 'Verwende die folgenden sechs Werte für deine Attribute: 15, 14, 13, 12, 10, 8.',
      },
      grants: [{ type: 'choice', choice: standardArrayChoice }],
    },
    {
      id: 'point-buy',
      label: { en: 'Point buy', de: 'Punktekauf' },
      summary: {
        en: 'Spend 27 points on scores from 8 to 15.',
        de: 'Gib 27 Punkte für Werte von 8 bis 15 aus.',
      },
      description: {
        en: 'You have 27 points to spend on your ability scores. A higher score costs more points. For example, a score of 14 costs 7 of your 27 points.',
        de: 'Du hast 27 Punkte, die du für deine Attributswerte verbrauchen kannst. Ein höherer Wert kostet mehr Punkte. Beispiel: Ein Wert von 14 kostet 7 deiner 27 Punkte.',
      },
      grants: [{ type: 'choice', choice: pointBuyChoice }],
    },
    {
      id: 'roll',
      label: { en: 'Roll', de: 'Würfeln' },
      summary: {
        en: 'Roll four d6s six times and add the three highest dice each time.',
        de: 'Würfle sechsmal mit 4W6 und addiere jeweils die drei höchsten Würfel.',
      },
      description: {
        en: 'Roll four d6s and record the total of the highest three dice. Do this five more times, so you have six numbers.',
        de: 'Würfle mit 4W6 und notiere die Summe der drei höchsten Ergebnisse. Wiederhole dies fünfmal, sodass du sechs Zahlen erhältst.',
      },
      grants: [{ type: 'choice', choice: rolledChoice }],
    },
  ],
};

function methodOf(character: CharacterDraft) {
  const id = character.choices[methodKey]?.options?.[0];
  return id === undefined ? undefined : methods[id];
}

export function abilityChoices(character: CharacterDraft) {
  const method = methodOf(character);
  return [{ key: methodKey, choice: methodChoice }, ...(method ? [method] : [])];
}

export function baseScore(character: CharacterDraft, ability: Ability): number {
  const method = methodOf(character);
  if (!method) {
    return character.values[ability] ?? 10;
  }
  if (method.key === pointBuyKey) {
    return character.values[ability] ?? lowestBought;
  }
  return character.choices[method.key]?.assign?.[ability] ?? lowestBought;
}

function isSame(left: readonly number[], right: readonly number[]): boolean {
  const sorted = (numbers: readonly number[]) => [...numbers].sort((a, b) => a - b).join();
  return sorted(left) === sorted(right);
}

export function costOf(score: number): number {
  return pointCosts[score - lowestBought] ?? Number.POSITIVE_INFINITY;
}

export function isFullRoll(rolls: readonly number[] | undefined): rolls is number[] {
  return rolls?.length === abilityKeys.length && rolls.every((roll) => roll >= lowestRoll && roll <= highestRoll);
}

export function abilityIssues(character: CharacterDraft): ChoiceIssue[] {
  const method = methodOf(character);
  if (!method) {
    return [{ choice: methodKey, code: 'missing' }];
  }
  const { key } = method;
  const { assign, rolls } = character.choices[key] ?? {};
  const assigned = abilityKeys.flatMap((ability) => assign?.[ability] ?? []);

  if (key === pointBuyKey) {
    const spent = sum(abilityKeys.map((ability) => costOf(character.values[ability] ?? lowestBought)));
    return spent === pointBudget ? [] : [{ choice: key, code: 'points-mismatch', params: { budget: pointBudget } }];
  }
  if (key === standardArrayKey) {
    return isSame(assigned, standardArray) ? [] : [{ choice: key, code: 'scores-unassigned' }];
  }
  if (!isFullRoll(rolls)) {
    return [{ choice: key, code: 'missing' }];
  }
  return isSame(assigned, rolls) ? [] : [{ choice: key, code: 'scores-unassigned' }];
}
