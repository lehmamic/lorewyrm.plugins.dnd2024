import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceOption,
  type LocalizedText,
  matchesFilter,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { describeOptions } from './describe-options';
import { statblockChoices } from './statblock-choices';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { pack, packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { options } from './workflow';

const host = testHost();
const germanHost = testHost({ locale: 'de' });
const { playLevels } = createAutoPlayer(packEntries, host);
const species = ofType(packEntries, 'species');
const backgrounds = ofType(packEntries, 'background');
const plans = ofType(packEntries, 'subclass').map((subclass, index) => ({
  classId: classOf(subclass),
  subclassId: subclass.id,
  speciesId: species[index % species.length]!.id,
  backgroundId: backgrounds[index % backgrounds.length]!.id,
  turn: index,
}));

const comparedLevels = [1, 3, 5, 11, 19];

function isComplete(text: LocalizedText | undefined): boolean {
  return !!text?.en?.trim() && !!text.de?.trim();
}

function withoutText(
  request: { workflow: string; step: string; character: CharacterDraft },
  found: StepOptions,
  german: StepOptions,
): string[] {
  return (found.choices ?? []).flatMap(({ key, choice }) => {
    if (choice.type !== 'pick') {
      return [];
    }
    const isExplained = (option: ChoiceOption) =>
      isComplete(option.summary) &&
      (isComplete(option.description) ||
        (!!found.states?.[key]?.options?.[option.id]?.description &&
          !!german.states?.[key]?.options?.[option.id]?.description));
    const offeredEntries = choice.from ? packEntries.filter((entry) => matchesFilter(entry, choice.from)) : [];
    return [
      ...(choice.options ?? []).filter((option) => !isExplained(option)).map(({ id }) => id),
      ...offeredEntries
        .filter((entry) => !isComplete(entry.summary) || !isComplete(entry.description))
        .map(({ id }) => id),
    ].map((id) => `${request.workflow} ${request.step} ${key} ${id}`);
  });
}

function missingTexts(workflow: string, step: string, character: CharacterDraft): string[] {
  const request = { workflow, step, character };
  return withoutText(request, options(request, host), options(request, germanHost));
}

describe('every option of a choice', () => {
  const steps = (kind: string) => pack.workflows!.find((workflow) => workflow.kind === kind)!;

  it.each(plans)('is explained in both languages for $subclassId and $speciesId', (plan) => {
    const found = new Set<string>();
    let before: CharacterDraft | undefined;
    for (const { draft, finished } of playLevels(plan)) {
      if (!before) {
        for (const { id } of steps('create').steps) {
          missingTexts('create', id, draft).forEach((missing) => found.add(missing));
        }
      } else if (comparedLevels.includes(draft.level!)) {
        for (const { id } of steps('advance').steps) {
          missingTexts('level-up', id, draft).forEach((missing) => found.add(missing));
        }
        for (const { id } of steps('custom').steps) {
          missingTexts('change-choices', id, finished).forEach((missing) => found.add(missing));
        }
      }
      before = finished;
    }

    expect([...found]).toEqual([]);
  });

  it('of a stat block is explained in both languages', () => {
    const sizes = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
    const requests = [
      ...ofType(packEntries, 'monster').map(({ id, name, data }) => ({ id, name: name.en!, data })),
      { id: 'every size', name: 'Blob', data: { size: sizes } },
    ];
    const offered = requests.flatMap(({ id, ...request }) =>
      statblockChoices(request, host).flatMap((choice) =>
        choice.options.map((option) => ({ place: `${id} ${choice.id} ${option.id}`, option })),
      ),
    );

    expect(offered.length).toBeGreaterThan(sizes.length);
    expect(offered.filter(({ option }) => !isComplete(option.description)).map(({ place }) => place)).toEqual([]);
  });

  it.each(['en', 'de'])('names the ability of a skill once on its card in %s', (locale) => {
    const cards = testHost({ locale });
    const skills = packEntries.filter(({ type }) => type === 'skill');
    const described = describeOptions({ entries: skills.map(({ id }) => id) }, cards);

    expect(skills.map(({ id }) => described[id]?.subtitle)).toEqual(skills.map(() => undefined));
  });

  it('names the ability of an invented skill that has no summary', () => {
    const skill = { id: 'dnd-2024:skill:glass-singing', type: 'skill', name: { en: 'Glass Singing' }, data: { ability: 'cha' } };
    const described = describeOptions({ entries: [skill.id] }, testHost({ extra: [skill] }));

    expect(described[skill.id]?.subtitle).toBe('Charisma');
  });

  it('names the ability and an example use of every skill', () => {
    const skills = packEntries.filter(({ type }) => type === 'skill');
    const abilities = { str: ['Strength', 'Stärke'], dex: ['Dexterity', 'Geschicklichkeit'], int: ['Intelligence', 'Intelligenz'], wis: ['Wisdom', 'Weisheit'], cha: ['Charisma', 'Charisma'] };

    expect(skills).toHaveLength(18);
    for (const { data, summary } of skills) {
      const [en, de] = abilities[(data as { ability: keyof typeof abilities }).ability];

      expect(summary!.en).toMatch(new RegExp(`^${en}: \\w.+`));
      expect(summary!.de).toMatch(new RegExp(`^${de}: \\S.+`));
    }
  });
});
