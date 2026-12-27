import { type EntryFilter, type HostApiV1, matchesFilter, type StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, entriesById } from './character';
import { listPicks, type OfferedChoice, rememberedByFilter } from './choices';
import { originOf } from './origins';

type Mark = NonNullable<NonNullable<StepOptions['states']>[string]['owned']>[number];

type ListMarks = { byMember: [key: string, marks: Mark[]][]; hasDoubles: boolean };

function marksOfList(
  active: ActiveCharacter,
  list: string,
  filter: EntryFilter | undefined,
  host: HostApiV1,
): ListMarks {
  const byId = entriesById(active.entries);
  const byMember = new Map<string, Mark[]>();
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
      const marks = byMember.get(key) ?? [];
      marks.push(mark);
      byMember.set(key, marks);
    }
  }
  return { byMember: [...byMember], hasDoubles };
}

function marksOfOtherMembers({ byMember, hasDoubles }: ListMarks, key: string): Mark[] {
  const marks: Mark[] = [];
  for (const [member, ofMember] of byMember) {
    if (member !== key) {
      marks.push(...ofMember);
    }
  }
  return hasDoubles ? [...new Set(marks)] : marks;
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
    const known = states[key]?.owned ?? [];
    let others = marksOfOtherMembers(found, key);
    if (known.length > 0) {
      const knownIds = known.map(({ id }) => id);
      others = others.filter(({ id }) => !knownIds.includes(id));
    }
    if (others.length > 0) {
      states[key] = { ...states[key], owned: known.length > 0 ? known.concat(others) : others };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
