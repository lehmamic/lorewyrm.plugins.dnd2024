import { type Choice, type Entry, type EntryFilter, matchesFilter } from '@lorewyrm/plugin-api';

export type PickChoice = Extract<Choice, { type: 'pick' }>;

export type ChoiceStep = 'class' | 'background' | 'species' | 'skills' | 'equipment' | 'spells';

export const choiceSteps: readonly ChoiceStep[] = ['class', 'background', 'species', 'skills', 'equipment', 'spells'];

export function isChoiceStep(step: string): step is ChoiceStep {
  return (choiceSteps as readonly string[]).includes(step);
}

const skillTypes = ['skill', 'tool', 'language'];

export const pickableLanguages: EntryFilter = { types: ['language'], anyTags: ['standard', 'rare'] };

export function isUnpickableLanguage(entry: Entry): boolean {
  return entry.type === 'language' && !matchesFilter(entry, pickableLanguages);
}

export function isFreeLanguageChoice(choice: Choice): choice is PickChoice {
  const types = choice.type === 'pick' && !choice.grantAs && !choice.options ? (choice.from?.types ?? []) : [];
  return types.length === 1 && types[0] === 'language';
}

export function stepOfChoice(
  choice: Choice,
  ownerType: string,
  rootType: string | undefined,
  dependsOnProficiencies = false,
): ChoiceStep {
  if (/^equipment(-|$)/.test(choice.id)) {
    return 'equipment';
  }
  const types = choice.type === 'pick' ? (choice.from?.types ?? []) : [];
  const isOfSkills = types.length > 0 && types.every((type) => skillTypes.includes(type));
  const isAtFeat = ownerType === 'feat' && !(isOfSkills && dependsOnProficiencies);
  if (isAtFeat && (rootType === 'background' || rootType === 'species' || rootType === 'class')) {
    return rootType;
  }
  if (types.includes('spell') || (choice.id === 'spellcasting-ability' && ownerType === 'feat')) {
    return 'spells';
  }
  if (isOfSkills) {
    return 'skills';
  }
  return rootType === 'background' || rootType === 'species' ? rootType : 'class';
}
