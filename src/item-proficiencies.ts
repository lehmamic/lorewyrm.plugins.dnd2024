import type { Entry, EntryOrigin } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById, proficiencyFactor } from './character';
import { ruleEntryIds } from './tables';
import type { ActiveValueRule } from './value-rules';

export type Lent = { kind: 'proficiency' | 'language'; entry: Entry; source: Entry };

function isKnown(kind: Lent['kind'], id: string, entries: readonly ActiveEntry[]): boolean {
  return kind === 'proficiency'
    ? proficiencyFactor(entries, id) > 0
    : id === ruleEntryIds.common || entriesById(entries).has(id);
}

/** What the items give that the character does not have without them. */
export function lentBy(rules: readonly ActiveValueRule[], entries: readonly ActiveEntry[], { find }: ActiveCharacter): Lent[] {
  const lent = new Map<string, Lent>();
  for (const { rule, source } of rules) {
    if (rule.kind === 'proficiency' || rule.kind === 'language') {
      for (const id of rule.entries) {
        const entry = lent.has(id) || isKnown(rule.kind, id, entries) ? null : find(id);
        if (entry) {
          lent.set(id, { kind: rule.kind, entry, source: source.entry });
        }
      }
    }
  }
  return [...lent.values()];
}

export function withLent(entries: ActiveEntry[], lent: readonly Lent[], level: number): ActiveEntry[] {
  if (lent.length === 0) {
    return entries;
  }
  const originOf = ({ kind, source: { id } }: Lent): EntryOrigin => ({
    from: id,
    root: id,
    ...(kind === 'proficiency' ? { role: 'proficiency' } : {}),
  });
  const byId = new Map(lent.map((found) => [found.entry.id, found]));
  const known = entriesById(entries);
  const joined = entries.map((active) => {
    const found = byId.get(active.entry.id);
    return found ? { ...active, sources: [...active.sources, originOf(found)] } : active;
  });
  const added = lent
    .filter(({ entry }) => !known.has(entry.id))
    .map((found) => ({
      entry: found.entry,
      sources: [originOf(found)],
      grants: [],
      choices: [],
      equipped: false,
      level,
    }));
  return [...joined, ...added];
}

export function withoutUnpairedGrants(entries: ActiveEntry[], unpaired: readonly ActiveValueRule[]): ActiveEntry[] {
  const off = unpaired.flatMap(({ rule, source }) =>
    rule.kind === 'grants' ? [{ source, targets: rule.targets }] : [],
  );
  if (off.length === 0) {
    return entries;
  }
  return entries.map((active) => {
    const targets = off.flatMap((found) => (found.source === active ? found.targets : []));
    return targets.length > 0
      ? { ...active, grants: active.grants.filter((grant) => grant.type !== 'value' || !targets.includes(grant.target)) }
      : active;
  });
}
