import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, HostApiV1 } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { choiceSteps } from './choice-steps';
import { type OfferedChoice, offeredChoices } from './choices';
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
        const ofStep = offeredChoices(active, (offer) => offer.step === step);

        expect(ofStep.map(comparable)).toEqual(all.filter((offer) => offer.step === step).map(comparable));
      }
    }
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
