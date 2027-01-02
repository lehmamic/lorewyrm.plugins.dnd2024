import type { LocalizedText } from '@lorewyrm/plugin-api';

import { actionId, damageKey, shownEntry } from './action-damage';
import { type Abilities, type ActionSave, offeredActions } from './action-rules';
import type { ActiveEntry } from './character';
import { takenRollIds, uniqueId } from './entry-rolls';
import { type CharacterSheet, spellValueOf } from './stats';

export type ActionSaveRoll = {
  id: string;
  label: LocalizedText;
  abilities: Abilities;
  difficulty?: number;
  onSuccess?: 'half';
  entry: string;
  isSpell: boolean;
};

function difficultyOf({ dc }: ActionSave, { entry }: ActiveEntry, sheet: CharacterSheet): number | undefined {
  if (dc === 'spellcasting') {
    return spellValueOf(sheet, entry.id, 'spellSaveDc');
  }
  const modifiers = dc.map((ability) => sheet.values[`${ability}Modifier`]!);
  return 8 + Math.max(...modifiers) + sheet.values.proficiencyBonus!;
}

export function actionSaves(sheet: CharacterSheet): Map<string, ActionSaveRoll> {
  const offers = offeredActions(sheet);
  const taken = takenRollIds(sheet, offers.map(({ active, rule }) => actionId(active.entry.id, rule.id)));
  const found = new Map<string, ActionSaveRoll>();
  for (const offered of offers) {
    const { active, rule } = offered;
    if (!rule.save) {
      continue;
    }
    const { abilities, onSuccess } = rule.save;
    const difficulty = difficultyOf(rule.save, active, sheet);
    found.set(damageKey(offered), {
      id: uniqueId(`${actionId(active.entry.id, rule.id)}-save`, taken),
      label: rule.label ?? active.entry.name,
      abilities,
      ...(difficulty !== undefined ? { difficulty } : {}),
      ...(onSuccess ? { onSuccess } : {}),
      entry: shownEntry(active.entry.id, rule, sheet),
      isSpell: active.entry.type === 'spell',
    });
  }
  return found;
}
