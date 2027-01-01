import {
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type HostApiV1,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, isCopiedSpell } from './character';
import { isHidden } from './choices';
import { classOptions, lacksClassOfLevel } from './class-choice';
import { levelUpWorkflow } from './class-levels';
import { withFeatChoices, withHeldPicks, withProficiencies } from './feat-choices';
import { averageHitPoints, hitDiceOf, hitPointMethodId, hitPointRollId, isHitDieRoll, rollMethod } from './hit-points';
import { isItem } from './inventory';
import { withoutLeftovers } from './kept-choices';
import { teachesSpells, withCastingAbility, withKnownSpells } from './known-spells';
import { type LanguageOffer, type LanguageRules, levelUpLanguages, withLanguages } from './languages';
import { withListPicks } from './list-states';
import { withLocks } from './lock-states';
import { arrivalLevel } from './origins';
import { choiceStates } from './species-options';
import { levelBefore, levelUpOffers, stepCharacter } from './step-character';
import { withRepeats } from './repeat-states';
import { withInitialSuggestions } from './suggestions';
import { withSwaps } from './swaps';

type StepChoice = NonNullable<StepOptions['choices']>[number];

const methodKey = choiceKey(levelUpWorkflow, hitPointMethodId);

export const LevelUpStep = {
  Class: 'class' as LevelUpStep,
  HitPoints: 'hit-points' as LevelUpStep,
  Features: 'features' as LevelUpStep,
  Spells: 'spells' as LevelUpStep,
};
export type LevelUpStep = 'class' | 'hit-points' | 'features' | 'spells';

export function isLevelUpStep(step: string): step is LevelUpStep {
  return (Object.values(LevelUpStep) as string[]).includes(step);
}

export function hitPointChoices(active: ActiveCharacter): StepChoice[] {
  const hitDice = hitDiceOf(active);
  const hitDie = hitDice.at(-1);
  if (hitDie === undefined) {
    return [];
  }
  const average = averageHitPoints(hitDie);
  const roll: Choice = {
    id: hitPointRollId(hitDie, hitDice[0]),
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
      {
        id: 'average',
        label: { en: `Average (${average})`, de: `Durchschnitt (${average})` },
        summary: {
          en: `Take the fixed value ${average} and add your Constitution modifier.`,
          de: `Nimm den fixen Wert ${average} und addiere deinen Konstitutionsmodifikator.`,
        },
        description: {
          en: 'Instead of rolling, you can use the fixed value shown in the Fixed Hit Points by Class table. Add your Constitution modifier to it, and add the total (minimum of 1) to your Hit Point maximum.',
          de: 'Anstatt zu würfeln, kannst du auch den fixen Wert verwenden, den du in der Tabelle „Fixe Trefferpunkte nach Klassen“ findest. Füge ihm deinen Konstitutionsmodifikator hinzu und addiere die Summe (mindestens 1) zu deinem Trefferpunktemaximum.',
        },
      },
      {
        id: rollMethod,
        label: { en: `Roll (1d${hitDie})`, de: `Würfeln (1W${hitDie})` },
        summary: {
          en: `Roll 1d${hitDie} and add your Constitution modifier.`,
          de: `Würfle 1W${hitDie} und addiere deinen Konstitutionsmodifikator.`,
        },
        description: {
          en: 'Roll your Hit Die, add your Constitution modifier to the roll, and add the total (minimum of 1) to your Hit Point maximum.',
          de: 'Würfle mit deinem Trefferwürfel, füge dem Ergebnis deinen Konstitutionsmodifikator hinzu und addiere die Summe (mindestens 1) zu deinem Trefferpunktemaximum.',
        },
        grants: [{ type: 'choice', choice: roll }],
      },
    ],
  };
  const isRolling = active.character.choices[methodKey]?.options?.includes(rollMethod);
  return [{ key: methodKey, choice: method }, ...(isRolling ? [{ key: choiceKey(levelUpWorkflow, roll.id), choice: roll }] : [])];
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
  const hitDice = hitDiceOf(active);
  const hitDie = hitDice.at(-1) ?? 0;
  const rollKey = choiceKey(levelUpWorkflow, hitPointRollId(hitDie, hitDice[0]));
  const rolls = choices[rollKey]?.rolls ?? [];
  return rolls.length === 1 && isHitDieRoll(rolls[0], hitDie)
    ? []
    : [{ choice: rollKey, code: 'missing' }];
}

function gains(active: ActiveCharacter): string[] {
  return active.entries
    .filter(
      ({ entry, sources }) =>
        !isItem(entry) &&
        !(entry.type === 'feature' && entry.data?.prerequisiteOnly) &&
        arrivalLevel(entry.id, active) >= active.level &&
        sources.some((source) => !source.from.includes('#') && !isCopiedSpell(source)),
    )
    .map(({ entry }) => entry.id);
}

export function newLanguages(
  active: ActiveCharacter,
  step: LevelUpStep,
  rules: LanguageRules,
  host: HostApiV1,
): LanguageOffer[] {
  return step === LevelUpStep.Features ? levelUpLanguages(active, () => levelBefore(active), rules, host) : [];
}

export function levelUpOptions(request: StepRequest, host: HostApiV1): StepOptions {
  const { step } = request;
  if (step === LevelUpStep.Class) {
    return classOptions(request, host);
  }
  const active = stepCharacter(request, host);
  if (lacksClassOfLevel(active)) {
    return {};
  }
  if (step === LevelUpStep.HitPoints) {
    return { choices: hitPointChoices(active) };
  }
  if (!isLevelUpStep(step)) {
    return {};
  }
  const kept = request.kept && withoutLeftovers(active, request.kept.choices);
  const offers = levelUpOffers(active, step, kept).filter((offer) => !isHidden(offer, active, kept));
  const shown = {
    choices: offers.map(({ key, choice }) => ({ key, choice })),
    ...choiceStates(active, offers, host),
    ...(step === LevelUpStep.Features ? { gains: gains(active) } : {}),
  };
  const listsSpells = (step === LevelUpStep.Spells && offers.length > 0) || offers.some(teachesSpells);
  const known = listsSpells ? withKnownSpells(shown, active, offers, host) : shown;
  // Why: a step that only offers earlier choices still shows what the level brings.
  const onlyEarlier = step === LevelUpStep.Spells && offers.length > 0 && offers.every(({ earlier }) => earlier);
  const listed = {
    ...withListPicks(known, active, offers, host, { isJoined: true }),
    ...(onlyEarlier ? withKnownSpells({}, active, [], host) : {}),
  };
  const spoken = withLanguages(listed, newLanguages(active, step, request, host));
  const withFeats = withFeatChoices(withProficiencies(spoken, active, offers, host), active, offers, host);
  const repeated = withRepeats(withHeldPicks(withFeats, active, offers, host), active, offers, host, { isJoined: true });
  const locked = withLocks(repeated, active, offers, host, kept);
  const cast = withCastingAbility(locked, active, offers, host);
  return withSwaps(withInitialSuggestions(cast, active, offers), active, offers, host);
}
