import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { type CharacterDraft, countRange, type Entry, type HostApiV1, type OpenChoice } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { choiceSteps } from './choice-steps';
import { type OfferedChoice, offeredChoices } from './choices';
import { LevelUpStep } from './level-up';
import { levelBefore, stepOffers } from './step-character';
import { fighter, testHost } from './test/characters';
import { packEntries } from './test/pack';
import { options, validateStep } from './workflow';

const highest = JSON.parse(
  readFileSync(`${import.meta.dirname}/test/level-20-characters.snap.json`, 'utf8'),
) as CharacterDraft[];
const spells = packEntries.filter(({ type }) => type === 'spell').map(({ id }) => id);

describe('the offers of a step', () => {
  const comparable = ({ isTaken, ...offer }: OfferedChoice) => ({
    ...offer,
    taken: isTaken && spells.filter((id) => isTaken(id)),
  });

  it.each([1, 5, 20])('are those of all offers that belong to it, in the same order, at level %i', (level) => {
    const host = testHost();
    for (const draft of highest) {
      const active = activeCharacter({ ...draft, level }, host);
      const all = offeredChoices(active);
      for (const step of choiceSteps) {
        const ofStep = offeredChoices(active, { isInStep: (offer) => offer.step === step });

        expect(ofStep.map(comparable)).toEqual(all.filter((offer) => offer.step === step).map(comparable));
      }
    }
  });

  it('are in the step of the spells for a feat of the background', () => {
    const sages = highest.filter(({ entries }) => entries.some(({ id }) => id === 'dnd-2024:background:sage'));
    const active = activeCharacter(sages[0]!, testHost());
    const keys = offeredChoices(active, { isInStep: ({ step }) => step === 'spells' }).map(({ key }) => key);

    expect(keys).toContain('dnd-2024:feat:magic-initiate-wizard#cantrips');
  });

  it.each([4, 8, 12, 19])('are those that are new or open at a level-up to level %i, in the order of all', (level) => {
    const host = testHost();
    const steps = [LevelUpStep.Features, LevelUpStep.Spells];
    const isOfSpells = (offer: { step: string }) => offer.step === 'spells';
    for (const draft of highest) {
      const picks = Object.entries(draft.choices);
      for (const choices of [draft.choices, Object.fromEntries(picks.filter((_, index) => index % 3 > 0))]) {
        const active = activeCharacter({ ...draft, level, choices }, host);
        const known = levelBefore(active).entries.flatMap((found) => found.choices.map(({ key }) => key));
        const isShort = ({ key, choice }: OpenChoice) =>
          choice.type === 'pick' &&
          key === 'dnd-2024:feat:skilled#skills-or-tools' &&
          (active.character.choices[key]?.entries?.length ?? 0) < countRange(choice.count).min;
        const isNew = (offer: OpenChoice) =>
          !known.includes(offer.key) || !active.character.choices[offer.key] || isShort(offer);
        const all = offeredChoices(active, {
          isShownTogether: (pick, offer) => isOfSpells(pick) === isOfSpells(offer),
          isOpen: isNew,
          sharesLists: true,
          isAtOwnLevel: true,
        });
        for (const step of steps) {
          const expected = all.filter((offer) => isOfSpells(offer) === (step === LevelUpStep.Spells));

          expect(stepOffers(active, { workflow: 'level-up', step }).map(comparable)).toEqual(expected.map(comparable));
        }
      }
    }
  });

  it('keep an open choice of a feat at its pick when the pick itself is not shown again', () => {
    const local = (slug: string) => `dnd-2024:${slug}`;
    const draft = fighter({
      level: 6,
      choices: { [local('class:fighter#feat-4')]: { entries: [local('feat:ability-score-improvement')] } },
    });
    const { choices = [] } = options({ workflow: 'level-up', step: 'features', character: draft }, testHost());
    const keys = choices.map(({ key }) => key);

    expect(keys).not.toContain(local('class:fighter#feat-4'));
    expect(keys).toContain(local('class:fighter#feat-6'));
    expect(keys.indexOf(local('feat:ability-score-improvement#abilities'))).toBeLessThan(
      keys.indexOf(local('class:fighter#feat-6')),
    );
    expect(keys).toContain(local('feat:ability-score-improvement#abilities'));
  });
});

describe('a linked choice that already has the linked selection', () => {
  it('is still not offered', () => {
    const host = testHost();
    const draft = fighter({
      level: 5,
      entries: ['class:sorcerer', 'species:tiefling'].map((local) => ({ id: `dnd-2024:${local}` })),
      choices: { 'dnd-2024:species:tiefling#legacy': { options: ['abyssal'] } },
    });
    const { character } = activeCharacter(draft, host);
    const keysOf = (found: CharacterDraft) => offeredChoices(activeCharacter(found, host)).map(({ key }) => key);

    expect(Object.keys(character.choices).length).toBeGreaterThan(1);
    expect(keysOf(character)).toEqual(keysOf(draft));
  });
});

describe('two calls with the same draft', () => {
  const tiefling = (): CharacterDraft =>
    fighter({
      entries: ['class:sorcerer', 'species:tiefling'].map((local) => ({ id: `dnd-2024:${local}` })),
      choices: { 'dnd-2024:species:tiefling#legacy': { options: ['abyssal'] } },
    });
  const request = (character: CharacterDraft) => ({ workflow: 'create', step: 'spells', character });

  function countingHost() {
    const read: string[] = [];
    const host = testHost();
    const get: HostApiV1['entries']['get'] = <T = unknown>(id: string) => {
      read.push(id);
      return host.entries.get<T>(id);
    };
    return { read, host: { ...host, entries: { ...host.entries, get } } };
  }

  it('read each entry once', () => {
    const { read, host } = countingHost();
    const draft = tiefling();

    validateStep(request(draft), host);
    options(request(draft), host);

    expect(read.length).toBeGreaterThan(0);
    expect(read.filter((id, index) => read.indexOf(id) !== index)).toEqual([]);
  });

  it('answer in the locale of each host', () => {
    const draft = tiefling();
    const english = options(request(draft), testHost());
    const german = options(request(draft), testHost({ locale: 'de' }));

    expect(german).not.toEqual(english);
    expect(german).toEqual(options(request(tiefling()), testHost({ locale: 'de' })));
  });

  it('use the entries of each host', () => {
    const feat: Entry = {
      id: 'dnd-2024:feat:glass-gift',
      type: 'feat',
      name: { en: 'glass-gift' },
      grants: [{ type: 'entry', entry: 'dnd-2024:spell:light', as: 'cantrip' }],
    };
    const draft = tiefling();
    draft.entries.push({ id: feat.id });
    const originsWith = (extra: Entry[]) =>
      Object.values(options(request(draft), testHost({ extra })).states ?? {}).flatMap(({ owned = [] }) =>
        owned.map(({ origin }) => origin),
      );

    expect(originsWith([])).not.toContain('Feat glass-gift');
    expect(originsWith([feat])).toContain('Feat glass-gift');
  });
});
