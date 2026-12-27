import type { HostApiV1, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { admits, listPicks, type OfferedChoice } from './choices';
import { originOf } from './origins';

type Mark = NonNullable<NonNullable<StepOptions['states']>[string]['owned']>[number];

type ListMarks = { byMember: [key: string, marks: Mark[]][]; hasDoubles: boolean };

function marksOfList(active: ActiveCharacter, list: string, host: HostApiV1): ListMarks {
  const byId = new Map(active.entries.map((found) => [found.entry.id, found]));
  const byMember = new Map<string, Mark[]>();
  const made = new Map<string, Mark>();
  let hasDoubles = false;
  for (const { id, key } of listPicks(active, list)) {
    const found = byId.get(id);
    const source = found?.sources.find((candidate) => candidate.from === key);
    if (found && source) {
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
  const none: Mark[] = [];
  const marks = none.concat(...byMember.filter(([member]) => member !== key).map(([, ofMember]) => ofMember));
  return hasDoubles ? [...new Set(marks)] : marks;
}

export function withListPicks(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
): StepOptions {
  const states = { ...options.states };
  const lists = new Map<string, ListMarks>();
  for (const offer of offers) {
    const { key, choice } = offer;
    const list = choice.type === 'pick' ? choice.list : undefined;
    if (list === undefined) {
      continue;
    }
    const found = lists.get(list) ?? marksOfList(active, list, host);
    lists.set(list, found);
    const known = states[key]?.owned ?? [];
    let others = marksOfOtherMembers(found, key).filter(({ id }) => {
      const entry = active.find(id);
      return !!entry && admits(offer, entry);
    });
    if (known.length > 0) {
      const knownIds = known.map(({ id }) => id);
      others = others.filter(({ id }) => !knownIds.includes(id));
    }
    if (others.length > 0) {
      states[key] = { ...states[key], owned: known.concat(others) };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
