import type { HostApiV1, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { type OfferedChoice, picksOfOthers } from './choices';
import { originOf } from './origins';

export function withListPicks(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const byId = new Map(active.entries.map((found) => [found.entry.id, found]));
  for (const offer of offers) {
    const known = states[offer.key]?.owned ?? [];
    const marks = [...picksOfOthers(active, offer)].flatMap(([id, from]) => {
      const found = byId.get(id);
      const source = found?.sources.find((candidate) => candidate.from === from);
      return found && source && !known.some((mark) => mark.id === id)
        ? [{ id, label: host.localize(found.entry.name), origin: originOf(source, active, host) }]
        : [];
    });
    if (marks.length > 0) {
      states[offer.key] = { ...states[offer.key], owned: [...known, ...marks] };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
