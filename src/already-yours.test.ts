import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  matchesFilter,
  type StepOptions,
} from '@lorewyrm/plugin-api';

import { applicableChoices } from './choices';
import { stepCharacter } from './step-character';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { options } from './workflow';

type Place = { workflow: string; step: string; character: CharacterDraft; kept?: CharacterDraft };

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const host = testHost();

function shownAt({ kept, ...request }: Place): StepOptions {
  return options({ ...request, ...(kept ? { kept: { choices: kept.choices, entries: [] } } : {}) }, host);
}

function unexplained(place: Place): string[] {
  const { choices = [], states = {} } = shownAt(place);
  const active = stepCharacter(place.character, host);
  const declared = new Map(applicableChoices(active).map(({ key, choice }) => [key, choice]));
  return choices.flatMap(({ key, choice }) => {
    const whole = declared.get(key);
    if (choice.type !== 'pick' || !choice.from || whole?.type !== 'pick' || !whole.from) {
      return [];
    }
    // Why: a prepared spell can also be left out because it is not in the spellbook or above the level of the choice.
    if (choice.from.types?.includes('spell') && choice.grantAs !== 'cantrip') {
      return [];
    }
    const field = choices.filter(
      (other) =>
        other.key === key ||
        (choice.list !== undefined && other.choice.type === 'pick' && other.choice.list === choice.list),
    );
    const explained = new Set([
      ...field.flatMap((other) => place.character.choices[other.key]?.entries ?? []),
      ...field.flatMap((other) => (states[other.key]?.owned ?? []).map((mark) => mark.id.replace(/^owned:/, ''))),
    ]);
    const held = (states[key]?.limits ?? []).filter(({ reason }) => reason?.startsWith('You already'));
    const isLeftOut = (entry: Entry) =>
      !matchesFilter(entry, choice.from!) || held.some((limit) => limit.options.includes(entry.id));
    return active.entries
      .filter(({ entry }) => matchesFilter(entry, whole.from!) && isLeftOut(entry))
      .filter(({ entry }) => !explained.has(entry.id))
      .map(({ entry }) => `${place.workflow} ${place.step} ${key} ${entry.id}`);
  });
}

describe('what a character already has', () => {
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

  it.each(plans)('stands at every choice that leaves it out, for $subclassId', (plan) => {
    let kept: CharacterDraft | undefined;
    const missing: string[] = [];
    const look = (workflow: string, steps: string[], character: CharacterDraft, before?: CharacterDraft) =>
      steps.forEach((step) => missing.push(...unexplained({ workflow, step, character, kept: before })));

    for (const { draft, finished } of playLevels(plan)) {
      if (kept) {
        look('level-up', ['features', 'spells'], draft, kept);
      } else {
        look('create', ['class', 'background', 'species', 'spells'], draft);
      }
      if ([4, 12, 20].includes(finished.level!)) {
        look('change-choices', ['class', 'background', 'species', 'spells'], finished, finished);
      }
      kept = finished;
    }

    expect(missing).toEqual([]);
  });

  const fighter: CharacterDraft = {
    systemId: 'dnd-2024',
    level: 4,
    values: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    choices: {
      [id('species:human#versatile')]: picks('feat:savage-attacker'),
      [id('feature:fighter-fighting-style#fighting-style')]: picks('feat:archery'),
      [id('class:fighter#feat-4')]: picks('feat:grappler'),
    },
    entries: [{ id: id('class:fighter') }, { id: id('species:human') }, { id: id('background:criminal') }],
  };
  const origins = {
    alert: { id: id('feat:alert'), label: 'Alert', origin: 'Background Criminal' },
    versatile: { id: id('feat:savage-attacker'), label: 'Savage Attacker', origin: 'Species Human' },
    style: { id: id('feat:archery'), label: 'Archery', origin: 'Class Fighter' },
    level4: { id: id('feat:grappler'), label: 'Grappler', origin: 'Class Fighter' },
  };
  const ownedAt = (place: Place, key: string) => shownAt(place).states?.[id(key)]?.owned;

  it.each(['create', 'change-choices'])('names the feats of the other choices with their origin in %s', (workflow) => {
    const kept = workflow === 'create' ? undefined : fighter;
    const atClass = { workflow, step: 'class', character: fighter, kept };
    const atSpecies = { workflow, step: 'species', character: fighter, kept };

    expect(ownedAt(atClass, 'class:fighter#feat-4')).toEqual(
      expect.arrayContaining([origins.alert, origins.versatile, origins.style]),
    );
    expect(ownedAt(atSpecies, 'species:human#versatile')).toEqual([origins.alert]);
  });

  it('names the feats of earlier levels in level-up', () => {
    const character = { ...fighter, level: 6 };

    expect(ownedAt({ workflow: 'level-up', step: 'features', character, kept: fighter }, 'class:fighter#feat-6')).toEqual(
      expect.arrayContaining(Object.values(origins)),
    );
  });

  it('names the cantrips of a class at the Pact of the Tome with their origin', () => {
    const warlock: CharacterDraft = {
      ...fighter,
      level: 1,
      choices: {
        [id('class:warlock#eldritch-invocations-1')]: picks('feature:warlock-pact-of-the-tome'),
        [id('class:warlock#cantrips-1')]: picks('spell:eldritch-blast', 'spell:mage-hand'),
      },
      entries: [{ id: id('class:warlock') }],
    };
    const owned = ownedAt(
      { workflow: 'create', step: 'spells', character: warlock },
      'feature:warlock-pact-of-the-tome#tome-cantrips',
    );

    expect(owned).toEqual([
      { id: `owned:${id('spell:eldritch-blast')}`, label: 'Eldritch Blast', origin: 'Class Warlock' },
      { id: `owned:${id('spell:mage-hand')}`, label: 'Mage Hand', origin: 'Class Warlock' },
    ]);
  });

  it('names a feat of a content pack as well', () => {
    const feat: Entry = { id: id('feat:glass-heart'), type: 'feat', name: { en: 'Glass Heart' }, tags: ['origin', 'general'] };
    const withPack = testHost({ extra: [feat] });
    const character = {
      ...fighter,
      choices: { ...fighter.choices, [id('species:human#versatile')]: picks('feat:glass-heart') },
    };
    const { states } = options({ workflow: 'create', step: 'class', character }, withPack);

    expect(states?.[id('class:fighter#feat-4')]?.owned).toContainEqual({
      id: feat.id,
      label: 'Glass Heart',
      origin: 'Species Human',
    });
  });
});
