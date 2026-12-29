import type { HostApiV1, LocalizedText } from '@lorewyrm/plugin-api';

import type { ActiveCharacter, ActiveEntry } from './character';
import { ownerOf } from './origins';
import type { CharacterSheet } from './stats';
import { type Ability, abilityKeys, textsFor } from './tables';

type BackgroundTextKey = 'backgroundScores' | 'backgroundFeat' | 'backgroundSkills' | 'backgroundTools';

const proficient = ['proficiency', 'expertise'];

function inBothLanguages(text: (locale: string) => string): LocalizedText {
  return { en: text('en'), de: text('de') };
}

function raisedScores({ choices }: ActiveEntry, { character }: ActiveCharacter): [Ability, number][] {
  const assigned = choices.flatMap(({ key, choice }) =>
    choice.type === 'assign' ? Object.entries(character.choices[key]?.assign ?? {}) : [],
  );
  return abilityKeys.flatMap((ability) => {
    const amount = assigned.reduce((sum, [target, value]) => (target === ability ? sum + value : sum), 0);
    return amount > 0 ? [[ability, amount]] : [];
  });
}

function givenBy(background: ActiveEntry, active: ActiveCharacter, type: 'feat' | 'skill' | 'tool') {
  return active.entries
    .filter(
      ({ entry, sources }) =>
        entry.type === type &&
        sources.some(
          (source) =>
            ownerOf(source, active) === background.entry.id &&
            (type === 'feat' || (source.role !== undefined && proficient.includes(source.role))),
        ),
    )
    .map(({ entry }) => entry.name);
}

export function backgroundTexts(
  { active }: CharacterSheet,
  host: HostApiV1,
): Partial<Record<BackgroundTextKey, LocalizedText>> {
  const background = active.entries.find(({ entry }) => entry.type === 'background');
  if (!background) {
    return {};
  }
  const scores = raisedScores(background, active);
  const feats = givenBy(background, active, 'feat');
  const skills = givenBy(background, active, 'skill');
  const tools = givenBy(background, active, 'tool');
  const names = (given: LocalizedText[]) =>
    inBothLanguages((locale) => given.map((name) => host.localize(name, locale)).join(', '));
  return {
    ...(scores.length > 0
      ? {
          backgroundScores: inBothLanguages((locale) =>
            scores.map(([ability, amount]) => `${textsFor(locale).abilities[ability].name} +${amount}`).join(', '),
          ),
        }
      : {}),
    ...(feats.length > 0 ? { backgroundFeat: names(feats) } : {}),
    ...(skills.length > 0 ? { backgroundSkills: names(skills) } : {}),
    ...(tools.length > 0 ? { backgroundTools: names(tools) } : {}),
  };
}
