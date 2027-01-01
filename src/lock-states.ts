import type { HostApiV1, OptionLimit, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { type Kept, type OfferedChoice, storedPicks } from './choices';

export function withLocks(
  options: StepOptions,
  { character }: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
  kept: Kept | undefined,
): StepOptions {
  const states = { ...options.states };
  const made = new Map<NonNullable<OfferedChoice['locks']>[number], OptionLimit>();
  let isLocking = false;
  // Why: the callbacks of the loop make the engine pay for each offer, also for one without a lock.
  for (const { key, locks = [], lost } of offers.filter((offer) => offer.locks?.length)) {
    const stored = kept ? [] : storedPicks(character, key);
    // Why: the host still holds a selection whose entry is gone, and it must not spare that one.
    const sparesKept = !kept || !!kept[key];
    const limits = locks.map((lock) => {
      const limit = made.get(lock) ?? {
        options: lock.ids,
        max: 0,
        sparesKept: true,
        reason: host.localize(lock.reason),
      };
      made.set(lock, limit);
      if (!sparesKept) {
        return { ...limit, sparesKept };
      }
      return stored.some((id) => lock.ids.includes(id))
        ? { ...limit, options: lock.ids.filter((id) => !stored.includes(id)) }
        : limit;
    });
    // Why: the locks of rules spare kept picks, but a pick that the player took the ground from has to go.
    const refused = lost ? locks.map(({ ids, reason }) => ({ ids: ids.filter((id) => lost.has(id)), reason })) : [];
    for (const { ids, reason } of refused) {
      if (ids.length > 0) {
        limits.push({ options: ids, max: 0, sparesKept: false, reason: host.localize(reason) });
      }
    }
    isLocking = true;
    states[key] = { ...states[key], limits: (states[key]?.limits ?? []).concat(limits) };
  }
  return isLocking ? { ...options, states } : options;
}
