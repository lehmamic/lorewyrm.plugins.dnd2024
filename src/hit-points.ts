import { type CharacterDraft, choiceKey, sum } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ClassData } from './character';
import { levelUpWorkflow } from './class-levels';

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
  const current = level === (character.level ?? 1) ? [levelUpWorkflow] : [];
  const owner = [...current, `${levelUpWorkflow}@${level}`].find(
    (candidate) => character.choices[choiceKey(candidate, hitPointMethodId)],
  );
  if (!owner || !character.choices[choiceKey(owner, hitPointMethodId)]?.options?.includes(rollMethod)) {
    return undefined;
  }
  const roll = character.choices[choiceKey(owner, hitPointRollId)]?.rolls?.[0];
  return isHitDieRoll(roll, hitDie) ? roll : undefined;
}

/** The sides of the hit die that every level of the character brings. */
export function hitDiceOf({ classByLevel }: ActiveCharacter): number[] {
  return classByLevel.map(({ data }) => (data as ClassData).hitDie);
}

type HitDice = { resource: string; sidesKey: string; sides: number; count: number };

/** Dice of the same kind are one pool. Only a character with several kinds has the kind in the name of the pool. */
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
  return sum(
    hitDiceOf(active).map((hitDie, index) => {
      const gained =
        index === 0 ? hitDie : (rolledHitPoints(active.character, index + 1, hitDie) ?? averageHitPoints(hitDie));
      return Math.max(1, gained + conModifier);
    }),
  );
}
