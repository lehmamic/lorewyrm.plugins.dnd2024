import { type HostApiV1, type RollRequest, type RollResult, sum } from '@lorewyrm/plugin-api';

import { d20Expression, d20State, damageExpression, minimumDamageDie, rollContext } from './expressions';

export function resolveRoll(request: RollRequest, host: HostApiV1): RollResult {
  const roll = request.roll;
  const context = rollContext(request.character, request.options, host);

  if (roll.type === 'damage') {
    const expression = damageExpression(roll, context);
    const { count, sides, modifier } = expression;
    const result = sides > 1 ? host.dice.roll({ count, sides, bonus: modifier }) : { total: count + modifier, dice: [] };
    const minimum = context.sheet ? minimumDamageDie(roll, context.sheet) : 0;
    const raised = sum(result.dice.map(({ value }) => Math.max(0, minimum - value)));
    return {
      type: 'damage',
      total: Math.max(0, result.total + raised),
      dice: result.dice,
      outcome: null,
      ...(context.options.critical === true ? { details: { critical: true } } : {}),
    };
  }

  const expression = d20Expression(roll, context);
  const state = d20State(expression, context.sheet, context.options);
  if (state.failures) {
    return { type: roll.type, total: null, dice: [], outcome: 'failure' };
  }
  if (roll.type === 'attack' && state.tone === 'impossible') {
    return { type: roll.type, total: null, dice: [], outcome: null };
  }
  const result = host.dice.roll(state.dice);
  const natural = result.kept[0]!;
  const extra = state.extraDice.map(({ count, sides }) => host.dice.roll({ count, sides }));
  const counted = Math.max(natural, state.minimum?.minimum ?? 0);
  const total = counted + expression.modifier + sum(extra.map((rolled) => rolled.total));
  const difficulty =
    roll.type === 'attack' ? request.target?.armorClass : (expression.difficulty ?? request.target?.difficulty);
  let outcome: RollResult['outcome'] = difficulty === undefined ? null : total >= difficulty ? 'success' : 'failure';
  if (roll.type === 'attack' && natural === 20) {
    outcome = 'critical-success';
  } else if (roll.type === 'attack' && natural === 1) {
    outcome = 'critical-failure';
  } else if (state.criticalFrom && natural >= state.criticalFrom.lowest && outcome !== 'failure') {
    outcome = 'critical-success';
  }
  const details: Record<string, string | number | boolean> = { natural };
  if (roll.type === 'save' && roll.onSuccess === 'half') {
    details.onSuccess = 'half';
  }
  return { type: roll.type, total, dice: [result, ...extra].flatMap(({ dice }) => dice), outcome, details };
}
