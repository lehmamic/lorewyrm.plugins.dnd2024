import {
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type HostApiV1,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { abilityChoices, abilityIssues, createWorkflow } from './ability-methods';
import { type ActiveCharacter, activeCharacter } from './character';
import { choiceLabel } from './choice-labels';
import { choiceSteps } from './choice-steps';
import { choiceIssues, offeredChoices } from './choices';
import { levelUpWorkflow } from './hit-points';
import { hitPointChoices, hitPointIssues, isLevelUpStep, levelUpOptions, LevelUpStep, newChoices } from './level-up';
import { choiceStates } from './species-options';
import { languages, systemId } from './tables';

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
    'prerequisite-unmet': (label: string) => `${label}: Du erfüllst die Voraussetzungen einer der Auswahlen nicht.`,
    'points-mismatch': (label: string) => `${label}: Gib genau 27 Punkte für Werte von 8 bis 15 aus.`,
    'scores-unassigned': (label: string) => `${label}: Verteile jede Zahl auf ein Attribut.`,
    'score-too-high': (label: string) => `${label}: Damit läge ein Wert über seinem Höchstwert.`,
    unavailable: 'Einer der gewählten Gegenstände ist nicht verfügbar. Entferne ihn.',
  },
};

type RequiredType = 'class' | 'background' | 'species';

const requiredTypes: readonly string[] = ['class', 'background', 'species'] satisfies RequiredType[];

const languagesChoice: Choice = {
  id: 'languages',
  type: 'pick',
  label: { en: 'Languages besides Common', de: 'Sprachen neben der Gemeinsprache' },
  count: 2,
  from: { types: ['language'], ids: languages.map((slug) => `${systemId}:language:${slug}`) },
};
const languagesKey = choiceKey(createWorkflow, languagesChoice.id);

function messagesFor(locale: string) {
  return locale.split('-')[0] === 'de' ? messages.de : messages.en;
}

function languageChoice(active: ActiveCharacter): StepChoice {
  const taken = active.entries.flatMap(({ entry, sources }) =>
    sources.some(({ from }) => from !== languagesKey) ? [entry.id] : [],
  );
  const from = languagesChoice.type === 'pick' ? languagesChoice.from : undefined;
  const ids = from?.ids?.filter((id) => !taken.includes(id));
  return { key: languagesKey, choice: { ...languagesChoice, from: { ...from, ids } } as Choice };
}

function offersOf(step: string, active: ActiveCharacter) {
  const offers = offeredChoices(active).filter((offer) => offer.step === step);
  return step === 'skills' ? [...offers, { ...languageChoice(active), step, isBlocked: false }] : offers;
}

export function options(request: StepRequest, host: HostApiV1): StepOptions {
  const { workflow, step, character } = request;
  if (workflow === levelUpWorkflow) {
    return levelUpOptions(request, activeCharacter(character, host, { isTolerant: true }), host);
  }
  if (step === 'abilities') {
    return { choices: abilityChoices(character) };
  }
  if (!(choiceSteps as readonly string[]).includes(step)) {
    return {};
  }
  const active = activeCharacter(character, host, { isTolerant: true });
  const offers = offersOf(step, active).filter(({ isBlocked }) => !isBlocked);
  return { choices: offers.map(({ key, choice }) => ({ key, choice })), ...choiceStates(active, offers, host) };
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

function levelUpIssues(step: string, active: ActiveCharacter, host: HostApiV1): StepIssue[] {
  if (step === LevelUpStep.HitPoints) {
    const missing = requiredEntry('class', active, host);
    return missing.length > 0 ? missing : toStepIssues(hitPointIssues(active), hitPointChoices(active), host);
  }
  if (!isLevelUpStep(step)) {
    return [];
  }
  const offers = newChoices(active, step, host);
  return toStepIssues(choiceIssues(active, offers), offers, host);
}

export function validateStep({ workflow, step, character }: StepRequest, host: HostApiV1): StepIssue[] {
  if (workflow === levelUpWorkflow) {
    return levelUpIssues(step, activeCharacter(character, host, { isTolerant: true }), host);
  }
  if (step === 'abilities') {
    return toStepIssues(abilityIssues(character), abilityChoices(character), host);
  }
  if (!(choiceSteps as readonly string[]).includes(step)) {
    return [];
  }
  const active = activeCharacter(character, host, { isTolerant: true });
  const offers = offersOf(step, active) as Parameters<typeof choiceIssues>[1];
  return [
    ...(requiredTypes.includes(step) ? requiredEntry(step as RequiredType, active, host) : []),
    ...(step === 'equipment' ? unavailableItems(active, host) : []),
    ...toStepIssues(choiceIssues(active, offers), offers, host),
  ];
}
