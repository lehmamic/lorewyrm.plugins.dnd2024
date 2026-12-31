import { isObject, isWhole } from './action-rules';

export type DiceScaling =
  | { kind: 'cantrip'; dice: string; levels: readonly number[] }
  | { kind: 'slot-levels'; dice: string; levels: readonly number[] }
  | { kind: 'slot'; dice: string; baseLevel: number };

const plainDice = /^\s*\d+\s*d\s*\d+\s*$/;

export function readScaling(value: unknown): DiceScaling | undefined {
  if (!isObject(value) || typeof value.dice !== 'string' || !plainDice.test(value.dice)) {
    return undefined;
  }
  const { kind, dice, levels, baseLevel } = value;
  switch (kind) {
    case 'cantrip':
    case 'slot-levels':
      return Array.isArray(levels) && levels.length > 0 && levels.every(isWhole) ? { kind, dice, levels } : undefined;
    case 'slot':
      return isWhole(baseLevel) ? { kind, dice, baseLevel } : undefined;
    default:
      return undefined;
  }
}

export function slotSteps(scaling: DiceScaling, slotLevel: number | undefined): number {
  switch (scaling.kind) {
    case 'cantrip':
      return 0;
    case 'slot-levels':
      return scaling.levels.filter((level) => (slotLevel ?? 0) >= level).length;
    case 'slot':
      return Math.max(0, (slotLevel ?? scaling.baseLevel) - scaling.baseLevel);
  }
}
