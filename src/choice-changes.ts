import type { ChoiceChange } from '@lorewyrm/plugin-api';

export type ChangeRule = { option?: string; change?: string; changeCount?: number };

const restsOf: Record<string, readonly string[]> = {
  'short-rest': ['short-rest', 'long-rest'],
  'long-rest': ['long-rest'],
};

export function changesOfRules(rules: readonly ChangeRule[]): ChoiceChange[] {
  const rule = rules.find(({ option, change }) => option === undefined && Object.hasOwn(restsOf, change ?? ''));
  if (!rule) {
    return [];
  }
  const count = rule.changeCount === undefined ? {} : { count: rule.changeCount };
  return restsOf[rule.change!]!.map((at) => ({ at, ...count }));
}
