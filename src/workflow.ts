import {
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type HostApiV1,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@dm-tool/system-api';

import { abilityChoices, abilityIssues, createWorkflow } from './ability-methods';
import { type ActiveCharacter, activeCharacter } from './character';
import { choiceLabel } from './choice-labels';
import { choiceSteps } from './choice-steps';
import { choiceIssues, offeredChoices } from './choices';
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

export function options({ step, character }: StepRequest, host: HostApiV1): StepOptions {
  if (step === 'abilities') {
    return { choices: abilityChoices(character) };
  }
  if (!(choiceSteps as readonly string[]).includes(step)) {
    return {};
  }
  const offers = offersOf(step, activeCharacter(character, host)).filter(({ isBlocked }) => !isBlocked);
  return { choices: offers.map(({ key, choice }) => ({ key, choice })) };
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

export function validateStep({ step, character }: StepRequest, host: HostApiV1): StepIssue[] {
  if (step === 'abilities') {
    return toStepIssues(abilityIssues(character), abilityChoices(character), host);
  }
  if (!(choiceSteps as readonly string[]).includes(step)) {
    return [];
  }
  const active = activeCharacter(character, host);
  const offers = offersOf(step, active) as Parameters<typeof choiceIssues>[1];
  return [
    ...(requiredTypes.includes(step) ? requiredEntry(step as RequiredType, active, host) : []),
    ...toStepIssues(choiceIssues(active, offers), offers, host),
  ];
}
