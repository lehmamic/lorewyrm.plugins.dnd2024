import type { Entry, EntryOrigin } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById, proficiencyFactor } from './character';
import { weaponTags } from './stats';
import { ruleEntryIds } from './tables';
import type { ActiveValueRule } from './value-rules';

export type Lent = { kind: 'proficiency' | 'language'; entry: Entry; source: Entry };

function isKnown(kind: Lent['kind'], { id, type, tags = [] }: Entry, active: ActiveCharacter): boolean {
  if (kind === 'language') {
    return id === ruleEntryIds.common || entriesById(active.entries).has(id);
  }
  const isOfKnownCategory = type === 'weapon' && weaponTags(active).some((tag) => tags.includes(tag));
  return isOfKnownCategory || proficiencyFactor(active.entries, id) > 0;
}

export function lentBy(rules: readonly ActiveValueRule[], active: ActiveCharacter): Lent[] {
  const lent = new Map<string, Lent>();
  for (const { rule, source } of rules) {
    if (rule.kind === 'proficiency' || rule.kind === 'language') {
      for (const id of rule.entries) {
        const entry = lent.has(id) ? null : active.find(id);
        if (entry && !isKnown(rule.kind, entry, active)) {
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
