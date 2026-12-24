import type { Choice } from '@lorewyrm/plugin-api';

export type ChoiceStep = 'class' | 'background' | 'species' | 'skills' | 'equipment' | 'spells';

export const choiceSteps: readonly ChoiceStep[] = ['class', 'background', 'species', 'skills', 'equipment', 'spells'];

const skillTypes = ['skill', 'tool', 'language'];

export function stepOfChoice(choice: Choice, ownerType: string, rootType: string | undefined): ChoiceStep {
  if (/^equipment(-|$)/.test(choice.id)) {
    return 'equipment';
  }
  const types = choice.type === 'pick' ? (choice.from?.types ?? []) : [];
  if (types.includes('spell') || (choice.id === 'spellcasting-ability' && ownerType === 'feat')) {
    return 'spells';
  }
  if (types.length > 0 && types.every((type) => skillTypes.includes(type))) {
    return 'skills';
  }
  return rootType === 'background' || rootType === 'species' ? rootType : 'class';
}
