import { type EntryFilter, type HostApiV1, matchesFilter, type StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, entriesById } from './character';
import { listPicks, type OfferedChoice, rememberedByFilter } from './choices';
import { informationId } from './known-spells';
import { originOf } from './origins';

type Mark = NonNullable<NonNullable<StepOptions['states']>[string]['owned']>[number];

type ListMarks = { marks: Mark[]; rangeOf: Map<string, [start: number, end: number]>; hasDoubles: boolean };

function marksOfList(
  active: ActiveCharacter,
  list: string,
  filter: EntryFilter | undefined,
  host: HostApiV1,
): ListMarks {
  const byId = entriesById(active.entries);
  const marks: Mark[] = [];
  const rangeOf: ListMarks['rangeOf'] = new Map();
  const made = new Map<string, Mark>();
  let hasDoubles = false;
  for (const { id, key } of listPicks(active, list)) {
    const found = byId.get(id);
    const source = found?.sources.find((candidate) => candidate.from === key);
    if (found && source && matchesFilter(found.entry, filter)) {
      hasDoubles ||= made.has(id);
      const mark = made.get(id) ?? {
        id,
        label: host.localize(found.entry.name),
        origin: originOf(source, active, host),
      };
      made.set(id, mark);
      marks.push(mark);
      rangeOf.set(key, [rangeOf.get(key)?.[0] ?? marks.length - 1, marks.length]);
    }
  }
  return { marks, rangeOf, hasDoubles };
}

function marksOfOtherMembers({ marks, rangeOf, hasDoubles }: ListMarks, key: string): Mark[] {
  const range = rangeOf.get(key);
  if (!range && !hasDoubles) {
    return marks;
  }
  const [start, end] = range ?? [0, 0];
  const others = marks.slice(0, start).concat(marks.slice(end));
  return hasDoubles ? [...new Set(others)] : others;
}

function joined(known: readonly Mark[], marks: readonly Mark[]): Mark[] {
  const marked = new Map(marks.map((mark) => [informationId(mark.id), mark.id]));
  const rows = known.map((row) => ({ ...row, id: marked.get(row.id) ?? row.id }));
  const shown = new Set(rows.map(({ id }) => id));
  return rows.concat(marks.filter(({ id }) => !shown.has(id)));
}

export function withListPicks(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const marksByFilter = rememberedByFilter<ListMarks>();
  for (const offer of offers) {
    const { key, choice, wholeFilter } = offer;
    const list = choice.type === 'pick' ? choice.list : undefined;
    if (list === undefined) {
      continue;
    }
    const found = marksByFilter(offer, () => marksOfList(active, list, wholeFilter, host));
    const others = marksOfOtherMembers(found, key);
    if (others.length > 0) {
      const known = states[key]?.owned ?? [];
      states[key] = { ...states[key], owned: known.length > 0 ? joined(known, others) : others };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
