import type { HostApiV1, OptionLimit, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { type OfferedChoice, storedPicks } from './choices';

export function withLocks(
  options: StepOptions,
  { character }: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const made = new Map<NonNullable<OfferedChoice['locks']>[number], OptionLimit>();
  let isLocking = false;
  for (const { key, locks } of offers) {
    if (!locks?.length) {
      continue;
    }
    const stored = storedPicks(character, key);
    const limits = locks.map((lock) => {
      const limit = made.get(lock) ?? {
        options: lock.ids,
        max: 0,
        sparesKept: true,
        reason: host.localize(lock.reason),
      };
      made.set(lock, limit);
      return stored.some((id) => lock.ids.includes(id))
        ? { ...limit, options: lock.ids.filter((id) => !stored.includes(id)) }
        : limit;
    });
    isLocking = true;
    states[key] = { ...states[key], limits: (states[key]?.limits ?? []).concat(limits) };
  }
  return isLocking ? { ...options, states } : options;
}
