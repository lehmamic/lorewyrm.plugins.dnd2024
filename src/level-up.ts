import {
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type HostApiV1,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, activeCharacter, type ClassData } from './character';
import { type OfferedChoice, offeredChoices } from './choices';
import { withFeatChoices } from './feat-choices';
import {
  averageHitPoints,
  hitPointMethodId,
  hitPointRollId,
  isHitDieRoll,
  levelUpWorkflow,
  rollMethod,
} from './hit-points';
import { isItem } from './inventory';
import { teachesSpells, withKnownSpells } from './known-spells';
import { type LanguageOffer, type LanguageRules, levelUpLanguages, withLanguages } from './languages';
import { choiceStates } from './species-options';

type StepChoice = NonNullable<StepOptions['choices']>[number];

const methodKey = choiceKey(levelUpWorkflow, hitPointMethodId);
const rollKey = choiceKey(levelUpWorkflow, hitPointRollId);

export const LevelUpStep = {
  HitPoints: 'hit-points' as LevelUpStep,
  Features: 'features' as LevelUpStep,
  Spells: 'spells' as LevelUpStep,
};
export type LevelUpStep = 'hit-points' | 'features' | 'spells';

export function isLevelUpStep(step: string): step is LevelUpStep {
  return (Object.values(LevelUpStep) as string[]).includes(step);
}

function hitDieOf({ entries }: ActiveCharacter): number | undefined {
  return (entries.find(({ entry }) => entry.type === 'class')?.entry.data as ClassData | undefined)?.hitDie;
}

export function hitPointChoices(active: ActiveCharacter): StepChoice[] {
  const hitDie = hitDieOf(active);
  if (hitDie === undefined) {
    return [];
  }
  const average = averageHitPoints(hitDie);
  const roll: Choice = {
    id: hitPointRollId,
    type: 'roll',
    label: { en: 'Hit die', de: 'Trefferwürfel' },
    dice: `1d${hitDie}`,
    targets: ['hitPointRoll'],
    arrange: 'in-order',
  };
  const method: Choice = {
    id: hitPointMethodId,
    type: 'pick',
    label: { en: 'Hit Points', de: 'Trefferpunkte' },
    count: 1,
    options: [
      { id: 'average', label: { en: `Average (${average})`, de: `Durchschnitt (${average})` } },
      {
        id: rollMethod,
        label: { en: `Roll (1d${hitDie})`, de: `Würfeln (1W${hitDie})` },
        grants: [{ type: 'choice', choice: roll }],
      },
    ],
  };
  const isRolling = active.character.choices[methodKey]?.options?.includes(rollMethod);
  return [{ key: methodKey, choice: method }, ...(isRolling ? [{ key: rollKey, choice: roll }] : [])];
}

export function hitPointIssues(active: ActiveCharacter): ChoiceIssue[] {
  const { choices } = active.character;
  const options = choices[methodKey]?.options ?? [];
  if (options.length !== 1 || !['average', rollMethod].includes(options[0]!)) {
    return [{ choice: methodKey, code: 'missing' }];
  }
  if (options[0] !== rollMethod) {
    return [];
  }
  const rolls = choices[rollKey]?.rolls ?? [];
  return rolls.length === 1 && isHitDieRoll(rolls[0], hitDieOf(active) ?? 0)
    ? []
    : [{ choice: rollKey, code: 'missing' }];
}

function before({ character, level }: ActiveCharacter, host: HostApiV1): ActiveCharacter {
  return activeCharacter({ ...character, level: level - 1 }, host, { isTolerant: true });
}

export function newChoices(active: ActiveCharacter, step: LevelUpStep, host: HostApiV1): OfferedChoice[] {
  const known = new Set(before(active, host).entries.flatMap(({ choices }) => choices.map(({ key }) => key)));
  const isOfSpells = (offer: OfferedChoice) => offer.step === 'spells';
  return offeredChoices(active, (pick, offer) => isOfSpells(pick) === isOfSpells(offer))
    .filter((offer) => isOfSpells(offer) === (step === LevelUpStep.Spells))
    .filter(({ key }) => !known.has(key) || !active.character.choices[key]);
}

function gains(active: ActiveCharacter, host: HostApiV1): string[] {
  const known = new Set(before(active, host).entries.map(({ entry }) => entry.id));
  return active.entries
    .filter(
      ({ entry, sources }) => !isItem(entry) && !known.has(entry.id) && sources.some(({ from }) => !from.includes('#')),
    )
    .map(({ entry }) => entry.id);
}

export function newLanguages(
  active: ActiveCharacter,
  step: LevelUpStep,
  rules: LanguageRules,
  host: HostApiV1,
): LanguageOffer | undefined {
  return step === LevelUpStep.Features ? levelUpLanguages(active, before(active, host), rules, host) : undefined;
}

export function levelUpOptions(request: StepRequest, active: ActiveCharacter, host: HostApiV1): StepOptions {
  const { step } = request;
  if (step === LevelUpStep.HitPoints) {
    return { choices: hitPointChoices(active) };
  }
  if (!isLevelUpStep(step)) {
    return {};
  }
  const offers = newChoices(active, step, host).filter(({ isBlocked }) => !isBlocked);
  const shown = {
    choices: offers.map(({ key, choice }) => ({ key, choice })),
    ...choiceStates(active, offers, host),
    ...(step === LevelUpStep.Features ? { gains: gains(active, host) } : {}),
  };
  const listsSpells = (step === LevelUpStep.Spells && offers.length > 0) || offers.some(teachesSpells);
  const listed = listsSpells ? withKnownSpells(shown, active, offers, host) : shown;
  return withFeatChoices(withLanguages(listed, newLanguages(active, step, request, host)), active, offers, host);
}
