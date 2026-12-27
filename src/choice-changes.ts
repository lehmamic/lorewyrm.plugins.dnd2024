import { changesOf, type Choice, type ChoiceChange, type EntryId } from '@lorewyrm/plugin-api';

export type ChangeRule = { option?: string; change?: string; changeCount?: number };

export type ListChange = { list: string; change: string; changeCount?: number };

const restsOf: Record<string, readonly string[]> = {
  'short-rest': ['short-rest', 'long-rest'],
  'long-rest': ['long-rest'],
};

function changesOfRule({ change = '', changeCount }: ChangeRule, by?: EntryId): ChoiceChange[] {
  const rests = Object.hasOwn(restsOf, change) ? restsOf[change]! : [];
  return rests.map((at) => ({
    at,
    ...(changeCount === undefined ? {} : { count: changeCount }),
    ...(by ? { feature: by } : {}),
  }));
}

export const levelUpOccasion = 'level-up';

export function levelRuleOf<R extends ChangeRule>(rules: readonly R[]): R | undefined {
  for (const rule of rules) {
    if (rule.option === undefined && (rule.change === 'level' || rule.change === 'new-picks')) {
      return rule;
    }
  }
  return undefined;
}

// Why: the SRD never allows to replace more than one pick at a level, so a rule needs no changeCount for it.
const noChanges: ChoiceChange[] = [];

export function levelChangesFor(rules: readonly ChangeRule[]): ChoiceChange[] {
  const rule = levelRuleOf(rules);
  return rule ? [{ at: levelUpOccasion, count: rule.changeCount ?? 1 }] : noChanges;
}

export function isChangedAtRest(choice: Choice): boolean {
  return changesOf(choice).some(({ at }) => at !== levelUpOccasion);
}

const amountOf = ({ count = Infinity }: ChoiceChange) => count;

export function changesFor(
  rules: readonly ChangeRule[],
  allowed: readonly { by: EntryId; change: ListChange }[],
): ChoiceChange[] {
  const own = rules.find(({ option, change }) => option === undefined && Object.hasOwn(restsOf, change ?? ''));
  const ofRules = changesOfRule(own ?? {});
  if (allowed.length === 0) {
    return ofRules;
  }
  const changes = new Map<string, ChoiceChange>();
  for (const change of [...ofRules, ...allowed.flatMap(({ by, change }) => changesOfRule(change, by))]) {
    const found = changes.get(change.at);
    if (!found || amountOf(change) > amountOf(found)) {
      changes.set(change.at, change);
    }
  }
  return restsOf['short-rest']!.flatMap((at) => changes.get(at) ?? []);
}
