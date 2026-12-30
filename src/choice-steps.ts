import { type Choice, type Entry, type EntryFilter } from '@lorewyrm/plugin-api';

import { fitsFilter } from './entry-filter';
import { castingAbilityChoice } from './repeated-entries';
import { isAbility } from './tables';

export type PickChoice = Extract<Choice, { type: 'pick' }>;

export type ChoiceStep = 'class' | 'background' | 'species' | 'abilities' | 'equipment' | 'spells';

export const choiceSteps: readonly ChoiceStep[] = ['class', 'background', 'species', 'abilities', 'equipment', 'spells'];

export function isChoiceStep(step: string): step is ChoiceStep {
  return (choiceSteps as readonly string[]).includes(step);
}

export const pickableLanguages: EntryFilter = { types: ['language'], anyTags: ['standard', 'rare'] };

export function isUnpickableLanguage(entry: Entry): boolean {
  return entry.type === 'language' && !fitsFilter(entry, pickableLanguages);
}

export function isFreeLanguageChoice(choice: Choice): choice is PickChoice {
  const types = choice.type === 'pick' && !choice.grantAs && !choice.options ? (choice.from?.types ?? []) : [];
  return types.length === 1 && types[0] === 'language';
}

export function isBackgroundBonus(choice: Choice, ownerType: string): boolean {
  return ownerType === 'background' && choice.type === 'assign' && choice.mode !== 'set' && choice.targets.every(isAbility);
}

export function stepOfChoice(choice: Choice, ownerType: string, rootType: string | undefined): ChoiceStep {
  if (choice.id === 'equipment' || choice.id.startsWith('equipment-')) {
    return 'equipment';
  }
  if (isBackgroundBonus(choice, ownerType)) {
    return 'abilities';
  }
  const types = choice.type === 'pick' ? (choice.from?.types ?? []) : [];
  if (types.includes('spell') || choice.id === castingAbilityChoice) {
    return 'spells';
  }
  if (isFreeLanguageChoice(choice)) {
    return 'species';
  }
  return rootType === 'background' || rootType === 'species' ? rootType : 'class';
}
