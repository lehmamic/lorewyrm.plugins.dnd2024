import { type CharacterDraft, choiceKey, sum } from '@lorewyrm/plugin-api';

import { characterLevel, type ClassData } from './character';

export const levelUpWorkflow = 'level-up';
export const hitPointMethodId = 'hit-points';
export const hitPointRollId = 'hit-points-roll';
export const rollMethod = 'roll';

export function averageHitPoints(hitDie: number): number {
  return hitDie / 2 + 1;
}

export function isHitDieRoll(roll: number | undefined, hitDie: number): roll is number {
  return roll !== undefined && roll >= 1 && roll <= hitDie;
}

function rolledHitPoints(character: CharacterDraft, level: number, hitDie: number): number | undefined {
  const current = level === characterLevel(character) ? [levelUpWorkflow] : [];
  const owner = [...current, `${levelUpWorkflow}@${level}`].find(
    (candidate) => character.choices[choiceKey(candidate, hitPointMethodId)],
  );
  if (!owner || !character.choices[choiceKey(owner, hitPointMethodId)]?.options?.includes(rollMethod)) {
    return undefined;
  }
  const roll = character.choices[choiceKey(owner, hitPointRollId)]?.rolls?.[0];
  return isHitDieRoll(roll, hitDie) ? roll : undefined;
}

export function hitPointMaximum(character: CharacterDraft, { hitDie }: ClassData, conModifier: number): number {
  const later = Array.from({ length: Math.max(0, characterLevel(character) - 1) }, (_, index) => index + 2);
  return sum([
    Math.max(1, hitDie + conModifier),
    ...later.map((level) =>
      Math.max(1, (rolledHitPoints(character, level, hitDie) ?? averageHitPoints(hitDie)) + conModifier),
    ),
  ]);
}
