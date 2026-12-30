import type { Entry, EntryFilter } from '@lorewyrm/plugin-api';

function hasEvery(own: readonly string[], tags: readonly string[]): boolean {
  for (let index = 0; index < tags.length; index++) {
    if (!own.includes(tags[index]!)) {
      return false;
    }
  }
  return true;
}

function hasAny(own: readonly string[], tags: readonly string[]): boolean {
  for (let index = 0; index < tags.length; index++) {
    if (own.includes(tags[index]!)) {
      return true;
    }
  }
  return false;
}

const noTags: readonly string[] = [];

// Why: matchesFilter of the API makes an object and callbacks, and the engine of the server pays for them at each of the
// thousand entries that a step looks at.
export function fitsFilter(entry: Entry, filter: EntryFilter | undefined): boolean {
  if (!filter) {
    return true;
  }
  const own = entry.tags ?? noTags;
  return (
    (!filter.types || filter.types.includes(entry.type)) &&
    (!filter.tags || (filter.tags.length === 1 ? own.includes(filter.tags[0]!) : hasEvery(own, filter.tags))) &&
    (!filter.anyTags || hasAny(own, filter.anyTags)) &&
    (!filter.ids || filter.ids.includes(entry.id)) &&
    !filter.exceptIds?.includes(entry.id)
  );
}
