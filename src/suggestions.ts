import { type Choice, matchesFilter, type StepOptions } from '@lorewyrm/plugin-api';

import {
  costOf,
  isFullRoll,
  pointBuyKey,
  rolledKey,
  standardArray,
  standardArrayKey,
} from './ability-methods';
import type { ActiveCharacter, ClassData } from './character';
import { applicableChoices, type OfferedChoice } from './choices';
import { rulesOf } from './choice-rules';
import { assignedScores } from './stats';
import { type Ability, abilityKeys } from './tables';

type ChoiceState = NonNullable<StepOptions['states']>[string];
type StepChoice = NonNullable<StepOptions['choices']>[number];
type Scores = Record<Ability, number>;
type AssignChoice = Extract<Choice, { type: 'assign' }>;

const highestScore = 20;

function classOf({ entries }: ActiveCharacter) {
  return entries.find(({ entry }) => entry.type === 'class')?.entry;
}

function scoreTable(data: ClassData | undefined): Scores | undefined {
  const table = data?.standardArray;
  return table && abilityKeys.every((ability) => Number.isInteger(table[ability])) ? (table as Scores) : undefined;
}

// Why: the numbers go to the abilities in the order of the table of the class, the highest number first.
function byRank(numbers: readonly number[], table: Scores): Scores {
  const ranked = [...abilityKeys].sort((a, b) => table[b] - table[a]);
  const sorted = [...numbers].sort((a, b) => b - a);
  return Object.fromEntries(ranked.map((ability, index) => [ability, sorted[index]!])) as Scores;
}

function methodSuggestion(key: string, active: ActiveCharacter, table: Scores) {
  if (key === standardArrayKey) {
    return { assign: byRank(standardArray, table) };
  }
  if (key === pointBuyKey) {
    const scores = byRank(standardArray, table);
    return { spend: Object.fromEntries(abilityKeys.map((ability) => [ability, costOf(scores[ability])])) };
  }
  const rolls = active.character.choices[key]?.rolls;
  return key === rolledKey && isFullRoll(rolls) ? { rolls, assign: byRank(rolls, table) } : undefined;
}

function distributions(amounts: readonly number[], targets: readonly string[]): Record<string, number>[] {
  const [amount, ...rest] = amounts;
  if (amount === undefined) {
    return [{}];
  }
  return targets.flatMap((target) =>
    distributions(
      rest,
      targets.filter((other) => other !== target),
    ).map((others) => ({ [target]: amount, ...others })),
  );
}

// Why: of all bonuses that the caps allow, the one that adds the most where the class wants high scores.
function bonusSuggestion(
  active: ActiveCharacter,
  { key, maxScore = highestScore }: OfferedChoice,
  { patterns, targets }: AssignChoice,
  table: Scores,
) {
  const own = active.character.choices[key]?.assign ?? {};
  const scores = assignedScores(active, maxScore);
  const worth = (bonus: Record<string, number>) =>
    Object.entries(bonus).reduce((total, [target, amount]) => total + amount * table[target as Ability], 0);
  const allowed = patterns
    .flatMap((pattern) => distributions(pattern, targets))
    .filter((bonus) =>
      Object.entries(bonus).every(
        ([target, amount]) => scores[target]! - (own[target] ?? 0) + amount <= maxScore,
      ),
    );
  const [best] = allowed.sort((a, b) => worth(b) - worth(a));
  return best && { assign: best };
}

export function abilityStates(
  active: ActiveCharacter,
  methodChoices: readonly StepChoice[],
  offers: readonly OfferedChoice[],
): Pick<StepOptions, 'states'> {
  const owner = classOf(active);
  const data = owner?.data as ClassData | undefined;
  const table = scoreTable(data);
  const primary = data?.primaryAbilities ?? [];
  const stateOf = (
    targets: readonly string[],
    selection: NonNullable<ChoiceState['suggestion']>['selection'] | undefined,
  ): ChoiceState | undefined => {
    const marked = targets.filter((target) => primary.includes(target));
    if (!selection && marked.length === 0) {
      return undefined;
    }
    return {
      ...(selection ? { suggestion: { selection, from: owner!.id } } : {}),
      ...(marked.length > 0
        ? { options: Object.fromEntries(marked.map((target) => [target, { recommended: true }])) }
        : {}),
    };
  };
  const ofMethods = methodChoices.flatMap(({ key, choice }) => {
    const state =
      choice.type === 'pick'
        ? undefined
        : stateOf(abilityKeys, table && methodSuggestion(key, active, table));
    return state ? [[key, state] as const] : [];
  });
  const ofBonuses = offers.flatMap((offer) => {
    const { key, choice } = offer;
    const state =
      choice.type === 'assign'
        ? stateOf(choice.targets, table && bonusSuggestion(active, offer, choice, table))
        : undefined;
    return state ? [[key, state] as const] : [];
  });
  const states = [...ofMethods, ...ofBonuses];
  return states.length > 0 ? { states: Object.fromEntries(states) } : {};
}

export function withInitialSuggestions(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
): StepOptions {
  const owners = new Map(applicableChoices(active).map(({ key, found }) => [key, found.entry]));
  const states = { ...options.states };
  let isSuggesting = false;
  for (const { key, choice, locks = [] } of offers) {
    const owner = owners.get(key);
    const initial = owner && rulesOf(owner, choice.id).find((rule) => rule.initial !== undefined)?.initial;
    const entry = initial === undefined ? null : active.find(initial);
    if (
      entry &&
      choice.type === 'pick' &&
      matchesFilter(entry, choice.from) &&
      !locks.some(({ ids }) => ids.includes(entry.id))
    ) {
      states[key] = { ...states[key], suggestion: { selection: { entries: [entry.id] }, from: owner!.id } };
      isSuggesting = true;
    }
  }
  return isSuggesting ? { ...options, states } : options;
}
