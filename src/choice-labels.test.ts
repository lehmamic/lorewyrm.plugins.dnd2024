import { describe, expect, it } from 'vitest';

import type { Choice, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { choiceLabel } from './choice-labels';
import { packEntries } from './test/pack';

const byId = new Map(packEntries.map((entry) => [entry.id, entry]));
const germanNames = new Map<string, Set<string>>();
for (const { name } of packEntries) {
  const { en, de } = name as LocalizedText;
  if (en && de) {
    germanNames.set(en, (germanNames.get(en) ?? new Set()).add(de));
  }
}

function choicesOf({ choices = [], progression }: Entry): Choice[] {
  return [...choices, ...(progression?.steps ?? []).flatMap((step) => step.choices ?? [])];
}

// Why: a linked choice takes the answer of another one, so no player sees its label.
function isLinked({ data }: Entry, { id }: Choice): boolean {
  const { linkedChoices = [] } = (data ?? {}) as { linkedChoices?: { choice: string }[] };
  return linkedChoices.some(({ choice }) => choice === id);
}

const labelled = packEntries.flatMap((entry) =>
  choicesOf(entry).filter((choice) => !isLinked(entry, choice)).map((choice) => {
    const feature = choice.feature ? byId.get(choice.feature) : entry;
    return { where: `${entry.id}#${choice.id}`, label: choiceLabel(choice), feature: feature?.name as LocalizedText };
  }),
);

describe('the label of a choice', () => {
  it('has the German name of what it is called after in English', () => {
    const wrong = labelled.filter(({ label, feature }) => {
      const names = label.en === feature.en ? new Set([feature.de]) : germanNames.get(label.en ?? '');
      return names && !names.has(label.de ?? '');
    });

    expect(labelled.length).toBeGreaterThan(100);
    expect(wrong.map(({ where, label }) => `${where}: ${label.de}`)).toEqual([]);
  });

  it('is there in both languages', () => {
    expect(labelled.filter(({ label }) => !label.en || !label.de).map(({ where }) => where)).toEqual([]);
  });
});
