import { type CharacterDraft, type ChoiceIssue, choiceKey, countRange, type HostApiV1 } from '@dm-tool/system-api';

import { characterEntries, characterLevel, entryChoices } from './character';

export function validateChoices(draft: CharacterDraft, host: HostApiV1): ChoiceIssue[] {
  const issues: ChoiceIssue[] = [];
  const level = characterLevel(draft);
  for (const { entry } of characterEntries(draft, host)) {
    for (const choice of entryChoices(entry, level)) {
      const key = choiceKey(entry.id, choice.id);
      const selection = draft.choices[key];
      if (!selection) {
        if (!('optional' in choice && choice.optional)) {
          issues.push({ choice: key, code: 'missing' });
        }
        continue;
      }
      if (choice.type === 'assign') {
        const assigned = Object.entries(selection.assign ?? {});
        const outside = assigned.filter(([target]) => !choice.targets.includes(target));
        const amounts = assigned.map(([, amount]) => amount).sort((a, b) => b - a);
        const fits = choice.patterns.some(
          (pattern) =>
            pattern.length === amounts.length &&
            [...pattern].sort((a, b) => b - a).every((amount, index) => amount === amounts[index]),
        );
        if (outside.length > 0 || !fits) {
          issues.push({ choice: key, code: 'pattern-mismatch' });
        }
      }
      if (choice.type === 'pick') {
        const picked = (selection.options ?? []).length + (selection.entries ?? []).length;
        const range = countRange(choice.count);
        if (picked < range.min || picked > range.max) {
          issues.push({ choice: key, code: 'count-mismatch', params: { min: range.min, max: range.max } });
        }
        const allowed = choice.from?.ids;
        const outside = allowed ? (selection.entries ?? []).filter((id) => !allowed.includes(id)) : [];
        if (outside.length > 0) {
          issues.push({ choice: key, code: 'not-allowed', params: { entries: outside.join(',') } });
        }
      }
    }
  }
  return issues;
}
