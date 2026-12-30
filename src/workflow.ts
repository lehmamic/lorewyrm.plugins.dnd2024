import {
  type ChoiceIssue,
  type HostApiV1,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { abilityChoices, abilityIssues, createWorkflow } from './ability-methods';
import { alignmentChoice, alignmentIssues, alignmentKey } from './alignments';
import type { ActiveCharacter } from './character';
import { choiceLabel } from './choice-labels';
import { type ChoiceStep, isChoiceStep } from './choice-steps';
import { choiceIssues, isHidden, type Kept, type OfferedChoice } from './choices';
import { classIssues, firstClassIssues, firstClassOffer, lacksClassIssue, lacksClassOfLevel } from './class-choice';
import { levelUpWorkflow } from './class-levels';
import { withFeatChoices, withHeldPicks, withProficiencies } from './feat-choices';
import { higherStartIssues, higherStartOffers } from './higher-start';
import { withoutLeftovers } from './kept-choices';
import { teachesSpells, withCastingAbility, withKnownSpells } from './known-spells';
import {
  creationLanguages,
  type LanguageOffer,
  type LanguageRules,
  offeredLanguages,
  withLanguages,
} from './languages';
import {
  hitPointChoices,
  hitPointIssues,
  isLevelUpStep,
  levelUpOptions,
  LevelUpStep,
  newLanguages,
} from './level-up';
import { withListPicks } from './list-states';
import { withLocks } from './lock-states';
import { shopOf } from './shop';
import { choiceStates } from './species-options';
import { changeWorkflow, levelUpOffers, type OfferScope, stepCharacter, stepOffers } from './step-character';
import { abilityStates, withInitialSuggestions } from './suggestions';
import { swapIssues, withLostPicks } from './swaps';
import { withMasteryTexts } from './weapon-masteries';

type StepChoice = NonNullable<StepOptions['choices']>[number];

const messages = {
  en: {
    class: 'Choose a class.',
    background: 'Choose a background.',
    species: 'Choose a species.',
    missing: (label: string) => `${label}: make your choice.`,
    blocked: (label: string) =>
      `${label}: no option is left, because you already have all of them or an earlier pick is missing. Change another pick.`,
    'count-mismatch': (label: string) => `${label}: the number of picks does not fit.`,
    'pattern-mismatch': (label: string) => `${label}: assign every bonus of one pattern.`,
    'not-allowed': (label: string) => `${label}: one of the picks is not available or you already have it.`,
    'twice-in-choice': (label: string) =>
      `${label}: you can take the same option only once in the same choice. Take another one here, and this one again at a later level.`,
    'too-many-changes': (label: string) => `${label}: you replace more picks than this level allows.`,
    'prerequisite-unmet': (label: string) => `${label}: you do not meet the prerequisites of one of the picks.`,
    'points-mismatch': (label: string) => `${label}: spend exactly 27 points on scores from 8 to 15.`,
    'scores-unassigned': (label: string) => `${label}: assign every number to one ability.`,
    'score-too-high': (label: string) => `${label}: this would raise a score above its maximum.`,
    unavailable: 'One of the chosen items is not available. Remove it.',
  },
  de: {
    class: 'Wähle eine Klasse.',
    background: 'Wähle einen Hintergrund.',
    species: 'Wähle eine Spezies.',
    missing: (label: string) => `${label}: Triff deine Wahl.`,
    blocked: (label: string) =>
      `${label}: Keine Option ist mehr frei, weil du schon alle hast oder eine frühere Auswahl fehlt. Ändere eine andere Auswahl.`,
    'count-mismatch': (label: string) => `${label}: Die Anzahl der Auswahlen passt nicht.`,
    'pattern-mismatch': (label: string) => `${label}: Verteile alle Boni eines Musters.`,
    'not-allowed': (label: string) => `${label}: Eine der Auswahlen ist nicht verfügbar oder du hast sie schon.`,
    'twice-in-choice': (label: string) =>
      `${label}: Du kannst dieselbe Option nur einmal in derselben Wahl nehmen. Nimm hier eine andere und diese auf einer späteren Stufe noch einmal.`,
    'too-many-changes': (label: string) => `${label}: Du ersetzt mehr Auswahlen, als diese Stufe erlaubt.`,
    'prerequisite-unmet': (label: string) => `${label}: Du erfüllst die Voraussetzungen einer der Auswahlen nicht.`,
    'points-mismatch': (label: string) => `${label}: Gib genau 27 Punkte für Werte von 8 bis 15 aus.`,
    'scores-unassigned': (label: string) => `${label}: Verteile jede Zahl auf ein Attribut.`,
    'score-too-high': (label: string) => `${label}: Damit läge ein Wert über seinem Höchstwert.`,
    unavailable: 'Einer der gewählten Gegenstände ist nicht verfügbar. Entferne ihn.',
  },
};

type RequiredType = 'class' | 'background' | 'species';

const alignmentStep = 'details';
const offeredAlignment: StepChoice = { key: alignmentKey, choice: alignmentChoice };

const requiredTypes: readonly string[] = ['class', 'background', 'species'] satisfies RequiredType[];

function messagesFor(locale: string) {
  return locale.split('-')[0] === 'de' ? messages.de : messages.en;
}

function scopeOf(workflow: string, step: ChoiceStep): OfferScope {
  return { workflow: workflow === changeWorkflow ? changeWorkflow : createWorkflow, step };
}

function offersOf(
  scope: OfferScope,
  active: ActiveCharacter,
  languages: LanguageOffer[],
  kept: Kept | undefined,
): OfferedChoice[] {
  return [...withLostPicks(active, stepOffers(active, scope), kept), ...offeredLanguages(languages)];
}

function languagesOf(
  step: string,
  active: ActiveCharacter,
  rules: LanguageRules,
  host: HostApiV1,
): LanguageOffer[] {
  return step === 'species' ? creationLanguages(active, rules, host) : [];
}

export function options(request: StepRequest, host: HostApiV1): StepOptions {
  const { workflow, step, character } = request;
  if (workflow === levelUpWorkflow) {
    return levelUpOptions(request, host);
  }
  if (step === alignmentStep) {
    return { choices: [offeredAlignment] };
  }
  if (!isChoiceStep(step)) {
    return {};
  }
  const active = stepCharacter(character, host);
  const scope = scopeOf(workflow, step);
  const kept = request.kept?.choices;
  const offers = withLostPicks(active, stepOffers(active, scope), kept).filter((offer) => !isHidden(offer, active, kept));
  if (step === 'abilities') {
    const methods = abilityChoices(character);
    return {
      choices: methods.concat(offers.map(({ key, choice }) => ({ key, choice }))),
      ...abilityStates(active, methods, offers),
    };
  }
  const shown = { choices: offers.map(({ key, choice }) => ({ key, choice })), ...choiceStates(active, offers, host) };
  const listed = step === 'spells' || offers.some(teachesSpells) ? withKnownSpells(shown, active, offers, host) : shown;
  const withFeats = withFeatChoices(
    withProficiencies(withLanguages(listed, languagesOf(step, active, request, host)), active, offers, host),
    active,
    offers,
    host,
  );
  const held = withHeldPicks(withFeats, active, offers, host);
  const marked = withListPicks(held, active, offers, host, { kept, isJoined: !requiredTypes.includes(step) });
  const locked = withLocks(withMasteryTexts(marked, active, offers, host), active, offers, host, kept);
  const offered = withInitialSuggestions(withCastingAbility(locked, active, offers, host), active, offers);
  if (step === 'equipment') {
    return equipmentOptions(offered, active, request, host);
  }
  return step === 'class' ? { ...offered, ...firstClassOffer(request, active, host) } : offered;
}

function equipmentOptions(
  offered: StepOptions,
  active: ActiveCharacter,
  request: StepRequest,
  host: HostApiV1,
): StepOptions {
  const equipment = { ...offered, entries: [], shop: shopOf(active) };
  const higher = higherStartOffers(active, request, host);
  return higher.length === 0
    ? equipment
    : {
        ...equipment,
        choices: [...(offered.choices ?? []), ...higher.map(({ key, choice }) => ({ key, choice }))],
        states: { ...offered.states, ...Object.fromEntries(higher.map(({ key, state }) => [key, state])) },
      };
}

function toStepIssues(issues: ChoiceIssue[], choices: readonly StepChoice[], host: HostApiV1): StepIssue[] {
  const texts = messagesFor(host.locale);
  return issues.map(({ choice: key, code }) => {
    const { choice } = choices.find((offered) => offered.key === key)!;
    return { code, choice: key, message: texts[code as 'missing'](host.localize(choiceLabel(choice))) };
  });
}

function requiredEntry(type: RequiredType, active: ActiveCharacter, host: HostApiV1): StepIssue[] {
  return active.entries.some(({ entry }) => entry.type === type)
    ? []
    : [{ code: `missing-${type}`, message: messagesFor(host.locale)[type] }];
}

function unavailableItems(active: ActiveCharacter, host: HostApiV1): StepIssue[] {
  return active.unknownIds.some((id) => !requiredTypes.includes(id.split(':')[1]!))
    ? [{ code: 'unavailable', message: messagesFor(host.locale).unavailable }]
    : [];
}

function levelUpIssues(request: StepRequest, host: HostApiV1): StepIssue[] {
  const { step, character, kept: sent, ...rules } = request;
  if (step === LevelUpStep.Class) {
    return classIssues(request, host);
  }
  const active = stepCharacter(character, host);
  if (lacksClassOfLevel(active)) {
    // Why: the app hides the step of the spells while it offers nothing, and nobody sees a problem of a hidden step.
    return step === LevelUpStep.Spells ? [] : [lacksClassIssue(host)];
  }
  if (step === LevelUpStep.HitPoints) {
    const missing = requiredEntry('class', active, host);
    return missing.length > 0 ? missing : toStepIssues(hitPointIssues(active), hitPointChoices(active), host);
  }
  if (!isLevelUpStep(step)) {
    return [];
  }
  const kept = sent && withoutLeftovers(active, sent.choices);
  const offers = [
    ...levelUpOffers(active, step, kept),
    ...offeredLanguages(newLanguages(active, step, rules, host)),
  ];
  const issues = choiceIssues(active, offers, { kept, isStep: true });
  return toStepIssues(issues.concat(swapIssues(active, offers)), offers, host);
}

export function validateStep(request: StepRequest, host: HostApiV1): StepIssue[] {
  const { workflow, step, character } = request;
  if (workflow === levelUpWorkflow) {
    return levelUpIssues(request, host);
  }
  if (step === alignmentStep) {
    return toStepIssues(alignmentIssues(character, request.kept?.choices), [offeredAlignment], host);
  }
  if (!isChoiceStep(step)) {
    return [];
  }
  const active = stepCharacter(character, host);
  const kept = request.kept?.choices;
  const offers = offersOf(scopeOf(workflow, step), active, languagesOf(step, active, request, host), kept);
  const ofMethod = step === 'abilities' ? toStepIssues(abilityIssues(character), abilityChoices(character), host) : [];
  const higher = step === 'equipment' ? higherStartOffers(active, request, host) : [];
  return [
    ...ofMethod,
    ...(requiredTypes.includes(step) ? requiredEntry(step as RequiredType, active, host) : []),
    ...(step === 'class' ? firstClassIssues(request, active, host) : []),
    ...(step === 'equipment' ? unavailableItems(active, host) : []),
    ...toStepIssues(choiceIssues(active, offers, { kept, isStep: true }), offers, host),
    ...toStepIssues(higherStartIssues(active, higher, kept), higher, host),
  ];
}
