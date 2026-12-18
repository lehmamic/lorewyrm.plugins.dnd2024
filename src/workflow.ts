import {
  type CharacterDraft,
  type Choice,
  type ChoiceIssue,
  type Entry,
  type HostApiV1,
  openChoices,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@dm-tool/system-api';

import { characterEntries, collectGrants } from './character';
import { validateChoices } from './choices';
import { abilityKeys, textsFor } from './tables';

type PickChoice = Extract<Choice, { type: 'pick' }>;

type StepChoice = NonNullable<StepOptions['choices']>[number];

const lowestScore = 3;
const highestScore = 20;

const messages = {
  en: {
    class: 'Choose a class.',
    background: 'Choose a background.',
    ability: (name: string) => `${name} must be between ${lowestScore} and ${highestScore}.`,
    missing: (label: string) => `${label}: make your choice.`,
    'count-mismatch': (label: string) => `${label}: the number of picks does not fit.`,
    'pattern-mismatch': (label: string) => `${label}: assign every bonus of one pattern.`,
    'not-allowed': (label: string) => `${label}: one of the picks is not available.`,
  },
  de: {
    class: 'Wähle eine Klasse.',
    background: 'Wähle einen Hintergrund.',
    ability: (name: string) => `${name} muss zwischen ${lowestScore} und ${highestScore} liegen.`,
    missing: (label: string) => `${label}: Triff deine Wahl.`,
    'count-mismatch': (label: string) => `${label}: Die Anzahl der Auswahlen passt nicht.`,
    'pattern-mismatch': (label: string) => `${label}: Verteile alle Boni eines Musters.`,
    'not-allowed': (label: string) => `${label}: Eine der Auswahlen ist nicht verfügbar.`,
  },
};

function messagesFor(locale: string) {
  return locale.split('-')[0] === 'de' ? messages.de : messages.en;
}

function grantedElsewhere(character: CharacterDraft, key: string, host: HostApiV1): (id: string) => boolean {
  const { [key]: _, ...choices } = character.choices;
  const others = { ...character, choices };
  const { roles } = collectGrants(others, characterEntries(others, host));
  return (id) => roles.has(id);
}

function withoutGranted(choice: PickChoice, key: string, character: CharacterDraft, host: HostApiV1): PickChoice {
  const ids = choice.from?.ids;
  if (!ids || choice.grantAs !== 'proficiency') {
    return choice;
  }
  const isGranted = grantedElsewhere(character, key, host);
  const left = ids.filter((id) => !isGranted(id));
  return left.length > 0 ? { ...choice, from: { ...choice.from, ids: left } } : choice;
}

function offeredChoices(character: CharacterDraft, host: HostApiV1): StepChoice[] {
  return openChoices(character, (id) => host.entries.get<Entry>(id)).map(({ key, choice }) => ({
    key,
    choice: choice.type === 'pick' ? withoutGranted(choice, key, character, host) : choice,
  }));
}

export function options({ step, character }: StepRequest, host: HostApiV1): StepOptions {
  return step === 'choices' ? { choices: offeredChoices(character, host) } : {};
}

function choiceLabel(key: string, host: HostApiV1, choices: StepChoice[]): string {
  const choice: Choice | undefined = choices.find((offered) => offered.key === key)?.choice;
  return choice?.label ? host.localize(choice.label) : key.split('#').pop()!;
}

function unavailablePicks(character: CharacterDraft, choices: StepChoice[]): ChoiceIssue[] {
  return choices.flatMap(({ key, choice }) => {
    const offered = choice.type === 'pick' ? choice.from?.ids : undefined;
    const picked = character.choices[key]?.entries ?? [];
    return offered && picked.some((id) => !offered.includes(id)) ? [{ choice: key, code: 'not-allowed' }] : [];
  });
}

function choiceIssues(character: CharacterDraft, host: HostApiV1): StepIssue[] {
  const choices = offeredChoices(character, host);
  const issues = validateChoices(character, host);
  const unavailable = unavailablePicks(character, choices).filter(
    (found) => !issues.some((issue) => issue.choice === found.choice && issue.code === found.code),
  );
  const texts = messagesFor(host.locale);
  return [...issues, ...unavailable].map(({ choice, code }) => ({
    code,
    choice,
    message: texts[code as 'missing'](choiceLabel(choice, host, choices)),
  }));
}

function abilityIssues(character: CharacterDraft, host: HostApiV1): StepIssue[] {
  return abilityKeys
    .filter((key) => {
      const score = character.values[key];
      return score === undefined || score < lowestScore || score > highestScore;
    })
    .map((key) => ({
      code: 'out-of-range',
      value: key,
      message: messagesFor(host.locale).ability(textsFor(host.locale).abilities[key].name),
    }));
}

function requiredEntry(type: 'class' | 'background', character: CharacterDraft, host: HostApiV1): StepIssue[] {
  return characterEntries(character, host).some(({ entry }) => entry.type === type)
    ? []
    : [{ code: `missing-${type}`, message: messagesFor(host.locale)[type] }];
}

export function validateStep({ step, character }: StepRequest, host: HostApiV1): StepIssue[] {
  switch (step) {
    case 'class':
    case 'background':
      return requiredEntry(step, character, host);
    case 'abilities':
      return abilityIssues(character, host);
    case 'choices':
      return choiceIssues(character, host);
    default:
      return [];
  }
}
