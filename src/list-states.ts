import { changesOf, type Entry, type HostApiV1, type StepOptions } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, entriesById } from './character';
import { type Kept, listPicks, type OfferedChoice, rememberedByFilter } from './choices';
import { fitsFilter } from './entry-filter';
import { informationId } from './known-spells';
import { originOf } from './origins';

type Mark = NonNullable<NonNullable<StepOptions['states']>[string]['owned']>[number];

type ListMark = { key: string; mark: Mark };

function marksOfList(active: ActiveCharacter, list: string, host: HostApiV1): (ListMark & { entry: Entry })[] {
  const byId = entriesById(active.entries);
  const made = new Map<string, Mark>();
  return listPicks(active, list).flatMap(({ id, key }) => {
    const found = byId.get(id);
    const source = found?.sources.find((candidate) => candidate.from === key);
    if (!found || !source) {
      return [];
    }
    const mark = made.get(id) ?? { id, label: host.localize(found.entry.name), origin: originOf(source, active, host) };
    made.set(id, mark);
    return [{ key, mark, entry: found.entry }];
  });
}

// Why: loops without callbacks, because this runs for every pick of a list at every field and the engine pays for each.
function marksOutside(
  marks: readonly ListMark[],
  key: string,
  fields: ReadonlyMap<string, string>,
  occasions: readonly string[] | undefined,
): Mark[] {
  const outside: Mark[] = [];
  for (let index = 0; index < marks.length; index++) {
    const pick = marks[index]!;
    const isInField = occasions ? holdsAll(fields.get(pick.key), occasions) : pick.key === key;
    if (!isInField && !outside.includes(pick.mark)) {
      outside.push(pick.mark);
    }
  }
  return outside;
}

function holdsAll(field: string | undefined, occasions: readonly string[]): boolean {
  for (let index = 0; index < occasions.length; index++) {
    if (!field?.includes(occasions[index]!)) {
      return false;
    }
  }
  return true;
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

// Why: the choices of a list whose highest spell level differs are fields of their own.
function occasionsOf({ choice, maxSpellLevel = 0 }: Pick<OfferedChoice, 'choice' | 'maxSpellLevel'>): string {
  const occasions = choice.type === 'pick' ? changesOf(choice).map(({ at }) => at) : [];
  return occasions.concat(`spell-level-${maxSpellLevel}`).join(' ');
}

// Why: the app drops the marks of picks in a joined field, and the engine pays for each. An earlier choice and a gap of a
// finished character stand alone, and after a rest the field holds only the choices that change then.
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
  // Why: the fields of a list have filters of their own, and the engine pays for each mark.
  const marksByList = new Map<string, ReturnType<typeof marksOfList>>();
  const markedFields = new Map<ListMark[], Set<string>>();
  for (const offer of offers) {
    const { key, choice, wholeFilter } = offer;
    const list = choice.type === 'pick' ? choice.list : undefined;
    if (list === undefined) {
      continue;
    }
    const all = marksByFilter(offer, () => {
      const marks = marksByList.get(list) ?? marksOfList(active, list, host);
      marksByList.set(list, marks);
      return marks.filter(({ entry }) => fitsFilter(entry, wholeFilter));
    });
    const occasions = fields.get(key);
    const marked = markedFields.get(all) ?? new Set<string>();
    markedFields.set(all, marked);
    // Why: the app shows the marks of all choices of a field together, so the first choice has them for the others.
    const isMarked = occasions !== undefined && marked.has(occasions);
    const others = isMarked ? [] : marksOutside(all, key, fields, occasions?.trim().split(' ').map((at) => ` ${at} `));
    if (occasions !== undefined) {
      marked.add(occasions);
    }
    const known = states[key]?.owned ?? [];
    if (others.length > 0 || known.length > 0) {
      states[key] = { ...states[key], owned: known.length > 0 ? joined(known, others, all) : others };
    }
  }
  return Object.keys(states).length > 0 ? { ...options, states } : options;
}
