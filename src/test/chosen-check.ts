import type { Entry } from '@lorewyrm/plugin-api';

import table from '../../action-rules.json';
import { isObject, readChosen } from '../action-rules';

const choiceTypes: readonly unknown[] = ['pick', 'assign', 'roll', 'table', 'budget'];
const speaksOfAChoice = { en: /\b(chose|chosen)\b/i, de: /gewählt/i };

type Unread = Record<string, unknown>;

function choiceIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(choiceIds);
  }
  if (!isObject(value)) {
    return [];
  }
  const own = typeof value.id === 'string' && choiceTypes.includes(value.type) ? [value.id] : [];
  return [...own, ...Object.values(value).flatMap(choiceIds)];
}

const choicesOf = ({ choices, progression, grants }: Entry) => choiceIds([choices, progression, grants]);

function speaks(action: Unread): boolean {
  return [action.text, action.condition].some(
    (written) =>
      isObject(written) &&
      Object.entries(speaksOfAChoice).some(([locale, pattern]) => pattern.test(String(written[locale] ?? ''))),
  );
}

function actionsOfData({ id, data }: Entry): Unread[] {
  const listed = (data as Unread | undefined)?.actions ?? (table as Record<string, Unread>)[id]?.actions;
  return Array.isArray(listed) ? listed.filter(isObject) : [];
}

export function chosenProblems(checked: readonly Entry[], all: readonly Entry[] = checked): string[] {
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  return checked
    .filter(({ type }) => type !== 'monster')
    .flatMap((entry) =>
      actionsOfData(entry).flatMap((action) => {
        const where = `${entry.id}#${String(action.id)}`;
        if (action.chosen === undefined) {
          const dependsOnOne = choicesOf(entry).length > 0 && action.option === undefined;
          return dependsOnOne || speaks(action) ? [`${where}: states no chosen`] : [];
        }
        const references = readChosen(action.chosen);
        if (!references) {
          return [`${where}: chosen is invalid`];
        }
        return references.flatMap(({ choice, entry: other = entry.id }) => {
          const holder = byId.get(other);
          return holder && choicesOf(holder).includes(choice) ? [] : [`${where}: ${other} has no choice ${choice}`];
        });
      }),
    );
}
