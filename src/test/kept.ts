import type { CharacterDraft, StepRequest } from '@lorewyrm/plugin-api';

import { levelUpWorkflow } from '../class-levels';

type Kept = NonNullable<StepRequest['kept']>;

export function keptOf({ choices, entries }: CharacterDraft): Kept {
  return { choices, entries: entries.map(({ id }) => id) };
}

/** What the app sends in a level-up: without the choices of the steps of the level before, such as its class. */
export function keptOfLevelUp(finished: CharacterDraft): Kept {
  const isOfLastLevel = (key: string) =>
    key.startsWith(`${levelUpWorkflow}#`) || key.startsWith(`${levelUpWorkflow}@${finished.level ?? 1}#`);
  const { choices, entries } = keptOf(finished);
  return { choices: Object.fromEntries(Object.entries(choices).filter(([key]) => !isOfLastLevel(key))), entries };
}
