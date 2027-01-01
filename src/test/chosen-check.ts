import type { Entry } from '@lorewyrm/plugin-api';

import table from '../../action-rules.json';
import { isObject, readChosen, readOption } from '../action-rules';

const choiceTypes: readonly unknown[] = ['pick', 'assign', 'roll', 'table', 'budget'];
const nameable: readonly unknown[] = ['pick', 'assign', 'table'];
const speaksOfAChoice = { en: /\b(chose|chosen|picked|selected)\b/i, de: /gewählt/i };

type Unread = Record<string, unknown>;

function choicesIn(value: unknown): Unread[] {
  if (Array.isArray(value)) {
    return value.flatMap(choicesIn);
  }
  if (!isObject(value)) {
    return [];
  }
  const own = typeof value.id === 'string' && choiceTypes.includes(value.type) ? [value] : [];
  return [...own, ...Object.values(value).flatMap(choicesIn)];
}

const choicesOf = ({ choices, progression, grants }: Entry) => choicesIn([choices, progression, grants]);

function hasNameable(entry: Entry, choiceId: string): boolean {
  return choicesOf(entry).some(({ id, type }) => id === choiceId && nameable.includes(type));
}

function dependsOnChoice(entry: Entry, action: Unread): boolean {
  const choices = choicesOf(entry);
  const option = readOption(action.option);
  if (!option) {
    return choices.length > 0;
  }
  const options = choices.flatMap(({ id, options }) => (id === option.choice && Array.isArray(options) ? options : []));
  return choicesIn(options.filter((found) => isObject(found) && found.id === option.option)).length > 0;
}

function speaks(action: Unread): boolean {
  return [action.text, action.condition].some(
    (written) =>
      isObject(written) &&
      Object.entries(speaksOfAChoice).some(([locale, pattern]) => pattern.test(String(written[locale] ?? ''))),
  );
}

function dataOf({ id, data }: Entry, field: 'actions' | 'chosen'): unknown {
  return (data as Unread | undefined)?.[field] ?? (table as Record<string, Unread>)[id]?.[field];
}

export function chosenProblems(checked: readonly Entry[], all: readonly Entry[] = checked): string[] {
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const referenceProblems = (entry: Entry, chosen: unknown, where: string) => {
    const references = readChosen(chosen);
    if (!references) {
      return [`${where}: chosen is invalid`];
    }
    return references.flatMap(({ choice, entry: other = entry.id }) => {
      const holder = byId.get(other);
      return holder && hasNameable(holder, choice) ? [] : [`${where}: ${other} has no choice ${choice}`];
    });
  };
  return checked
    .filter(({ type }) => type !== 'monster')
    .flatMap((entry) => {
      const listed = dataOf(entry, 'actions');
      const ofActions = (Array.isArray(listed) ? listed.filter(isObject) : []).flatMap((action) => {
        const where = `${entry.id}#${String(action.id)}`;
        if (action.chosen === undefined) {
          return dependsOnChoice(entry, action) || speaks(action) ? [`${where}: states no chosen`] : [];
        }
        return referenceProblems(entry, action.chosen, where);
      });
      const ofEntry = dataOf(entry, 'chosen');
      return [...ofActions, ...(ofEntry === undefined ? [] : referenceProblems(entry, ofEntry, entry.id))];
    });
}
