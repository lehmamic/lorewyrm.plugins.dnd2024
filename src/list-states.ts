import { changesOf, type EntryFilter, type HostApiV1, matchesFilter, type StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, entriesById } from './character';
import { type Kept, listPicks, type OfferedChoice, rememberedByFilter } from './choices';
import { informationId } from './known-spells';
import { originOf } from './origins';

type Mark = NonNullable<NonNullable<StepOptions['states']>[string]['owned']>[number];

type ListMark = { key: string; mark: Mark };

function marksOfList(
  active: ActiveCharacter,
  list: string,
  filter: EntryFilter | undefined,
  host: HostApiV1,
): ListMark[] {
  const byId = entriesById(active.entries);
  const made = new Map<string, Mark>();
  return listPicks(active, list).flatMap(({ id, key }) => {
    const found = byId.get(id);
    const source = found?.sources.find((candidate) => candidate.from === key);
    if (!found || !source || !matchesFilter(found.entry, filter)) {
      return [];
    }
    const mark = made.get(id) ?? { id, label: host.localize(found.entry.name), origin: originOf(source, active, host) };
    made.set(id, mark);
    return [{ key, mark }];
  });
}

function marksOutside(marks: readonly ListMark[], isField: (key: string) => boolean): Mark[] {
  const outside: Mark[] = [];
  for (const { key, mark } of marks) {
    if (!isField(key) && !outside.includes(mark)) {
      outside.push(mark);
    }
  }
  return outside;
}

// Why: no map, set, or copied string per choice, because the engine pays for them and a wizard has dozens of choices.
function joined(known: readonly Mark[], marks: readonly Mark[], all: readonly ListMark[]): Mark[] {
  const prefix = informationId('');
  const rows = known.slice();
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]!;
    // Why: a row of a spell that the field also picked gets its id, so that the app does not show the spell twice.
    for (const {
      mark: { id },
    } of all) {
      if (row.id.length === prefix.length + id.length && row.id.startsWith(prefix) && row.id.endsWith(id)) {
        rows[index] = { ...row, id };
        break;
      }
    }
  }
  const replaced = rows.length;
  for (const mark of marks) {
    let isShown = false;
    for (let index = 0; index < replaced && !isShown; index++) {
      isShown = rows[index]!.id === mark.id;
    }
    if (!isShown) {
      rows.push(mark);
    }
  }
  return rows;
}

function occasionsOf({ choice }: Pick<OfferedChoice, 'choice'>): string {
  return choice.type === 'pick' ? changesOf(choice).map(({ at }) => at).join(' ') : '';
}

// Why: in a step that does not pick an entry, the app shows the choices of one list as one field and drops the marks of
// the picks in it, and the engine pays for each of them. A choice of an earlier level or a gap of a finished character is
// a field of its own, and after a rest the field holds only the choices that change then.
function fieldsOf(offers: readonly OfferedChoice[], kept: Kept | undefined): Map<string, string> {
  return new Map(
    offers
      .filter(({ key, earlier }) => !earlier && (!kept || !!kept[key]))
      .map((offer) => [offer.key, ` ${occasionsOf(offer)} `]),
  );
}

export function withListPicks(
  options: StepOptions,
  active: ActiveCharacter,
  offers: readonly OfferedChoice[],
  host: HostApiV1,
  { kept, isJoined }: { kept?: Kept; isJoined: boolean },
): StepOptions {
  const states = { ...options.states };
  const fields = isJoined ? fieldsOf(offers, kept) : new Map<string, string>();
  const marksByFilter = rememberedByFilter<ListMark[]>();
  const byOccasions = new Map<ListMark[], Map<string, Mark[]>>();
  for (const offer of offers) {
    const { key, choice, wholeFilter } = offer;
    const list = choice.type === 'pick' ? choice.list : undefined;
    if (list === undefined) {
      continue;
    }
    const all = marksByFilter(offer, () => marksOfList(active, list, wholeFilter, host));
    const occasions = fields.get(key)?.trim();
    let others: Mark[] | undefined;
    if (occasions === undefined) {
      others = marksOutside(all, (member) => member === key);
    } else {
      const known = byOccasions.get(all) ?? new Map<string, Mark[]>();
      byOccasions.set(all, known);
      others = known.get(occasions);
      if (!others) {
        const needed = occasions.split(' ');
        others = marksOutside(all, (member) => {
          const theirs = fields.get(member);
          return theirs !== undefined && needed.every((at) => !at || theirs.includes(` ${at} `));
        });
        known.set(occasions, others);
      }
    }
    const known = states[key]?.owned ?? [];
    if (others.length > 0 || known.length > 0) {
      states[key] = { ...states[key], owned: known.length > 0 ? joined(known, others, all) : others };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
