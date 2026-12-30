import { type CharacterDraft, choiceKey, sum } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ClassData } from './character';
import { levelUpWorkflow } from './class-levels';

export const hitPointMethodId = 'hit-points';
export const rollMethod = 'roll';

const rollId = 'hit-points-roll';

// Why: a roll counts only for the die that it was made with, so it does not stay when the open level-up goes to a class
// with another die. The id without a die is the one that characters with one class have stored.
export function hitPointRollId(hitDie: number, firstHitDie: number | undefined): string {
  return hitDie === firstHitDie ? rollId : `${rollId}-d${hitDie}`;
}

export function averageHitPoints(hitDie: number): number {
  return hitDie / 2 + 1;
}

export function isHitDieRoll(roll: number | undefined, hitDie: number): roll is number {
  return roll !== undefined && roll >= 1 && roll <= hitDie;
}

function rolledHitPoints(
  character: CharacterDraft,
  level: number,
  hitDie: number,
  firstHitDie: number | undefined,
): number | undefined {
  const current = level === (character.level ?? 1) ? [levelUpWorkflow] : [];
  const owner = [...current, `${levelUpWorkflow}@${level}`].find(
    (candidate) => character.choices[choiceKey(candidate, hitPointMethodId)],
  );
  if (!owner || !character.choices[choiceKey(owner, hitPointMethodId)]?.options?.includes(rollMethod)) {
    return undefined;
  }
  const roll = character.choices[choiceKey(owner, hitPointRollId(hitDie, firstHitDie))]?.rolls?.[0];
  return isHitDieRoll(roll, hitDie) ? roll : undefined;
}

export function hitDiceOf({ classByLevel }: ActiveCharacter): number[] {
  return classByLevel.map(({ data }) => (data as ClassData).hitDie);
}

type HitDice = { resource: string; sidesKey: string; sides: number; count: number };

export function hitDiceKinds(active: ActiveCharacter): HitDice[] {
  const dice = hitDiceOf(active);
  const kinds = [...new Set(dice)];
  return kinds.map((sides) => ({
    resource: kinds.length > 1 ? `hitDice.d${sides}` : 'hitDice',
    sidesKey: kinds.length > 1 ? `hitDie.d${sides}` : 'hitDie.sides',
    sides,
    count: dice.filter((other) => other === sides).length,
  }));
}

export function hitPointMaximum(active: ActiveCharacter, conModifier: number): number {
  const hitDice = hitDiceOf(active);
  return sum(
    hitDice.map((hitDie, index) => {
      const gained =
        index === 0 ? hitDie : (rolledHitPoints(active.character, index + 1, hitDie, hitDice[0]) ?? averageHitPoints(hitDie));
      return Math.max(1, gained + conModifier);
    }),
  );
}
