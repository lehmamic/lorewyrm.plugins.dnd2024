import {
  answeredOfferFilters,
  type Entry,
  type EntryFilter,
  knownOfferFilters,
  matchesFilter,
  type OfferFilters,
  type PluginPack,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

/**
 * Adds the ids that the app offers to a request, as the server and the app do for a plugin with offeredEntries.
 * verifyPluginMigrations can do the same, but it goes through all entries again for each choice, which takes minutes.
 */
export function offeredLists({
  pack,
  entries,
  options,
}: {
  pack: PluginPack;
  entries: readonly Entry[];
  options: (request: StepRequest) => StepOptions;
}): (request: StepRequest) => StepRequest {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const lists = new Map<string, string[]>();
  const listOf = (from: EntryFilter) => {
    const place = JSON.stringify([from.types, from.tags, from.anyTags, from.ids, from.exceptIds]);
    let list = lists.get(place);
    if (!list) {
      list = entries.flatMap((entry) => (matchesFilter(entry, from) ? entry.id : [])).sort();
      lists.set(place, list);
    }
    return list;
  };
  const listsOf = (filters: OfferFilters) =>
    Object.fromEntries([...filters].map(([key, from]) => [key, listOf(from)] as const));
  return (request) => {
    const filters = knownOfferFilters(pack, request, (id) => byId.get(id) ?? null);
    const first = { ...request, offered: listsOf(filters) };
    const answered = answeredOfferFilters(filters, options(first));
    return answered ? { ...request, offered: listsOf(answered) } : first;
  };
}
