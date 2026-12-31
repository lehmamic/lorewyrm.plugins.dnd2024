import {
  type CharacterDraft,
  type Choice,
  type ChoiceSelection,
  countRange,
  type Entry,
  type HostApiV1,
  isLimitBroken,
  matchesFilter,
  meetsPrerequisite,
  type OptionLimit,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { createWorkflow } from '../ability-methods';
import { activeCharacter } from '../character';
import { choiceSteps, stepOfChoice } from '../choice-steps';
import { offeredChoices, ownedOf } from '../choices';
import { classKey } from '../class-choice';
import { levelUpWorkflow } from '../class-levels';
import { LevelUpStep } from '../level-up';
import { abilityKeys } from '../tables';
import { checkedPlugin } from './checked-plugin';
import { keptOfLevelUp } from './kept';
import { randomOf } from './random';

type StepChoice = NonNullable<StepOptions['choices']>[number];
type ChoiceState = NonNullable<StepOptions['states']>[string];

export type AutoPlay = {
  classId: string;
  subclassId: string;
  backgroundId: string;
  speciesId: string;
  turn?: number;
  startLevel?: number;
  /** The class of a level of the character that is not of the first class. */
  classAt?: Readonly<Record<number, string>>;
  everyScore?: number;
  classSeed?: number;
};

export type AutoPlayResult = { draft: CharacterDraft; issues: string[] };

export type PlayedLevel = { draft: CharacterDraft; finished: CharacterDraft };

const creationSteps = ['class', 'background', 'species', 'abilities', 'equipment', 'spells', 'details'];
const levelUpSteps = Object.values(LevelUpStep);
const levelUpStepsAfterClass = levelUpSteps.filter((step) => step !== LevelUpStep.Class);
const highestLevel = 20;
const options = checkedPlugin.options!;
const validateStep = checkedPlugin.validateStep!;
const maxPicksPerStep = 60;

function rotated<T>(items: readonly T[], turn: number): T[] {
  const start = items.length === 0 ? 0 : turn % items.length;
  return [...items.slice(start), ...items.slice(0, start)];
}

export function createAutoPlayer(entries: readonly Entry[], host: HostApiV1) {
  function select(draft: CharacterDraft, key: string, selection: ChoiceSelection): CharacterDraft {
    return { ...draft, choices: { ...draft.choices, [key]: selection } };
  }

  function pickEntries(
    draft: CharacterDraft,
    choice: Extract<Choice, { type: 'pick' }>,
    { limits = [], owned: marked = [] }: ChoiceState,
    before: readonly string[],
    inField: readonly string[],
    preferred: string,
    turn: number,
  ): string[] {
    const active = activeCharacter(draft, host);
    const owned = ownedOf(active, active.level);
    const locked = limits.filter(({ max }) => max === 0).flatMap(({ options }) => options);
    const offered = entries.filter(
      (entry) =>
        matchesFilter(entry, choice.from) &&
        !locked.includes(entry.id) &&
        !inField.includes(entry.id) &&
        !before.includes(entry.id) &&
        !marked.some(({ id, repeatable }) => id === entry.id && !repeatable),
    );
    if (offered.some(({ id }) => id === preferred)) {
      return [preferred];
    }
    const allowed = offered.filter(({ prerequisites }) => !prerequisites || meetsPrerequisite(prerequisites, owned));
    const { max } = countRange(choice.count);
    return rotated(allowed, turn).reduce<string[]>((picked, { id }) => {
      const next = [...picked, id];
      return picked.length >= max || limits.some((limit) => isLimitBroken(limit, [...inField, ...next]))
        ? picked
        : next;
    }, [...before]);
  }

  function assignments(choice: Extract<Choice, { type: 'assign' }>, turn: number): ChoiceSelection[] {
    return rotated(choice.patterns, turn).flatMap((pattern) =>
      choice.targets.map((_, start) => ({
        assign: Object.fromEntries(
          pattern.map((amount, index) => [choice.targets[(start + index) % choice.targets.length]!, amount]),
        ),
      })),
    );
  }

  function selectionFor(
    draft: CharacterDraft,
    { key, choice }: StepChoice,
    state: ChoiceState,
    inField: readonly string[],
    issuesOf: (candidate: CharacterDraft) => (string | undefined)[],
    { subclassId, turn = 0 }: AutoPlay,
  ): ChoiceSelection {
    switch (choice.type) {
      case 'pick': {
        const before = draft.choices[key]?.entries ?? [];
        const picked = choice.from ? pickEntries(draft, choice, state, before, inField, subclassId, turn) : [];
        return picked.length > 0 || !choice.options
          ? { entries: picked }
          : {
              options: rotated(choice.options, turn)
                .slice(0, countRange(choice.count).max)
                .map(({ id }) => id),
            };
      }
      case 'assign': {
        const candidates = assignments(choice, turn);
        return candidates.find((candidate) => !issuesOf(select(draft, key, candidate)).includes(key)) ?? candidates[0]!;
      }
      case 'roll':
        return { rolls: [1 + (turn % 6)] };
      case 'table':
        return { options: [choice.rows[turn % choice.rows.length]!.result.id] };
      case 'budget':
        return { spend: {} };
    }
  }

  function featKeys(draft: CharacterDraft): Set<string> {
    const offers = offeredChoices(activeCharacter(draft, host, { isTolerant: true }));
    return new Set(offers.filter(({ pickedIn }) => pickedIn !== undefined).map(({ key }) => key));
  }

  // Why: the app joins the choices of a list, so a pick counts once and the limits of each count for all.
  function fieldOf(
    draft: CharacterDraft,
    { key, choice }: StepChoice,
    offered: readonly StepChoice[],
    states: NonNullable<StepOptions['states']>,
  ): { state: ChoiceState; inField: string[] } {
    const listOf = (found: Choice) => (found.type === 'pick' ? found.list : undefined);
    const list = listOf(choice);
    if (list === undefined) {
      return { state: states[key] ?? {}, inField: [] };
    }
    const members = offered.filter((other) => listOf(other.choice) === list);
    return {
      state: {
        ...states[key],
        limits: members.flatMap((member) => states[member.key]?.limits ?? []),
      },
      inField: members.flatMap((member) => draft.choices[member.key]?.entries ?? []),
    };
  }

  // Why: feat choices are picked after the others, and their spells after the step of the spells, so the level 20
  // characters that the server tests calculate stay the same.
  function playStep(
    start: CharacterDraft,
    workflow: string,
    step: string,
    plan: AutoPlay,
    { isLeavingFeatSpells = false } = {},
  ): CharacterDraft {
    let draft = start;
    const issuesOf = (character: CharacterDraft) =>
      validateStep({ workflow, step, character }, host).map(({ choice }) => choice);
    // Why: a feat that is taken again asks for more picks in the choice that has the earlier ones.
    const tried = new Set<string>();
    const amountOf = ({ key }: StepChoice) => draft.choices[key]?.entries?.length ?? 0;
    const isOpen = (offered: StepChoice) =>
      !draft.choices[offered.key] ||
      (offered.choice.type === 'pick' &&
        amountOf(offered) > 0 &&
        amountOf(offered) < countRange(offered.choice.count).min &&
        !tried.has(`${offered.key} ${amountOf(offered)}`));
    for (let round = 0; round < maxPicksPerStep; round++) {
      const { choices, states } = options({ workflow, step, character: draft }, host);
      const unpicked = choices?.filter(isOpen) ?? [];
      const feats = featKeys(draft);
      const open =
        unpicked.find(({ key }) => !feats.has(key)) ??
        unpicked.find(({ choice }) => !isLeavingFeatSpells || stepOfChoice(choice, 'feat', undefined) !== 'spells');
      if (!open) {
        return draft;
      }
      const { state, inField } = fieldOf(draft, open, choices!, states ?? {});
      tried.add(`${open.key} ${amountOf(open)}`);
      draft = select(draft, open.key, selectionFor(draft, open, state, inField, issuesOf, plan));
    }
    return draft;
  }

  function brokenLimits(character: CharacterDraft, workflow: string, step: string) {
    const { states = {} } = options({ workflow, step, character }, host);
    return Object.entries(states).flatMap(([choice, { limits = [] }]) =>
      limits
        .filter((limit) => isLimitBroken(limit, character.choices[choice]?.entries ?? []))
        .map(({ reason }) => ({ code: 'limit-exceeded', choice, message: reason })),
    );
  }

  function problems(character: CharacterDraft, workflow: string, steps: readonly string[]): string[] {
    return steps.flatMap((step) =>
      [...validateStep({ workflow, step, character }, host), ...brokenLimits(character, workflow, step)].map(
        ({ code, choice, message }) => `level ${character.level} ${step}: ${choice ?? ''} ${code} (${message})`,
      ),
    );
  }

  function replaceRefused(draft: CharacterDraft, workflow: string, steps: readonly string[], plan: AutoPlay) {
    return steps.reduce((current, step) => {
      const refused = validateStep({ workflow, step, character: current }, host)
        .filter(({ code }) => code === 'not-allowed')
        .map(({ choice }) => choice);
      const choices = Object.fromEntries(Object.entries(current.choices).filter(([key]) => !refused.includes(key)));
      return refused.length === 0 ? current : playStep({ ...current, choices }, workflow, step, plan);
    }, draft);
  }

  function playSteps(start: CharacterDraft, workflow: string, steps: readonly string[], plan: AutoPlay) {
    const early = steps.reduce(
      (draft, step) => playStep(draft, workflow, step, plan, { isLeavingFeatSpells: true }),
      start,
    );
    return steps.reduce((draft, step) => playStep(draft, workflow, step, plan), early);
  }

  function allowedClasses(character: CharacterDraft, kept: StepRequest['kept']): string[] {
    const offered = entries.filter(({ type }) => type === 'class').map(({ id }) => id);
    const { states } = options({ workflow: levelUpWorkflow, step: LevelUpStep.Class, character, kept }, host);
    const limits = states?.[classKey]?.limits ?? [];
    return offered.filter((id) => !limits.some((limit) => isLimitBroken(limit, [id])));
  }

  function scoresOf({ everyScore }: AutoPlay): CharacterDraft['choices'] {
    return everyScore === undefined
      ? {
          [`${createWorkflow}#ability-method`]: { options: ['standard-array'] },
          [`${createWorkflow}#standard-array`]: {
            assign: { str: 13, dex: 14, con: 12, int: 10, wis: 15, cha: 8 },
          },
        }
      : {
          [`${createWorkflow}#ability-method`]: { options: ['roll'] },
          [`${createWorkflow}#rolled-scores`]: {
            rolls: abilityKeys.map(() => everyScore),
            assign: Object.fromEntries(abilityKeys.map((ability) => [ability, everyScore])),
          },
        };
  }

  function finishLevel(draft: CharacterDraft): CharacterDraft {
    const taken = draft.choices[classKey]?.entries?.[0];
    const isNew = taken !== undefined && !draft.entries.some(({ id }) => id === taken);
    const choices = Object.fromEntries(
      Object.entries(draft.choices).map(([key, selection]) => [
        key.replace(/^level-up#/, `${levelUpWorkflow}@${draft.level}#`),
        selection,
      ]),
    );
    return { ...draft, choices, entries: isNew ? [...draft.entries, { id: taken }] : draft.entries };
  }

  function* playLevels(plan: AutoPlay): Generator<PlayedLevel, void, undefined> {
    let draft: CharacterDraft = {
      systemId: 'dnd-2024',
      level: 1,
      ...(plan.startLevel ? { startLevel: plan.startLevel } : {}),
      values: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      choices: scoresOf(plan),
      entries: [{ id: plan.classId }, { id: plan.backgroundId }, { id: plan.speciesId }],
    };
    const turn = plan.turn ?? 0;
    const random = plan.classSeed === undefined ? undefined : randomOf(plan.classSeed);
    draft = playSteps(draft, createWorkflow, creationSteps, plan);
    draft = replaceRefused(draft, createWorkflow, creationSteps, plan);
    yield { draft, finished: draft };

    for (let level = 2; level <= highestLevel; level++) {
      const kept = keptOfLevelUp(draft);
      draft = { ...draft, level };
      const isLater = draft.entries.filter(({ id }) => host.entries.get<Entry>(id)?.type === 'class').length > 1;
      const classId =
        random?.one(allowedClasses(draft, kept)) ?? plan.classAt?.[level] ?? (isLater ? plan.classId : undefined);
      if (classId) {
        draft = select(draft, classKey, { entries: [classId] });
      }
      draft = playSteps(draft, levelUpWorkflow, levelUpStepsAfterClass, { ...plan, turn: turn + level });
      draft = replaceRefused(draft, levelUpWorkflow, levelUpStepsAfterClass, plan);
      const finished = finishLevel(draft);
      yield { draft, finished };
      draft = finished;
    }
  }

  function playToLevel(plan: AutoPlay, target: number): AutoPlayResult {
    const levels: PlayedLevel[] = [];
    for (const played of playLevels(plan)) {
      levels.push(played);
      if (played.draft.level === target) {
        break;
      }
    }
    const issues = levels.flatMap(({ draft }) =>
      draft.level === 1
        ? problems(draft, createWorkflow, creationSteps)
        : problems(draft, levelUpWorkflow, levelUpSteps),
    );
    const draft = replaceRefused(levels.at(-1)!.finished, createWorkflow, choiceSteps, plan);
    issues.push(...problems(draft, createWorkflow, choiceSteps));
    return { draft, issues };
  }

  const playToLevel20 = (plan: AutoPlay) => playToLevel(plan, highestLevel);

  return { playLevels, playToLevel, playToLevel20 };
}
