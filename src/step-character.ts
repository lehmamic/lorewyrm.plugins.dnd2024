import type { CharacterDraft, HostApiV1 } from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';
import { type ActiveCharacter, activeCharacter, atLevel } from './character';
import type { ChoiceStep } from './choice-steps';
import { type OfferedChoice, offeredChoices } from './choices';
import { levelUpWorkflow } from './hit-points';
import type { LevelUpStep } from './level-up';

export const changeWorkflow = 'change-choices';

export type OfferScope =
  | { workflow: typeof createWorkflow | typeof changeWorkflow; step: ChoiceStep }
  | { workflow: typeof levelUpWorkflow; step: LevelUpStep };

const characters = new WeakMap<HostApiV1, WeakMap<CharacterDraft, ActiveCharacter>>();
const charactersBefore = new WeakMap<ActiveCharacter, ActiveCharacter>();
const offers = new WeakMap<ActiveCharacter, Map<string, OfferedChoice[]>>();

function remembered<K, V>(
  known: { get: (key: K) => V | undefined; set: (key: K, value: V) => unknown },
  key: K,
  calculate: () => V,
): V {
  const found = known.get(key);
  if (found !== undefined) {
    return found;
  }
  const value = calculate();
  known.set(key, value);
  return value;
}

// Why: the server calls validateStep and options with the same draft object and limits the memory of both together.
// A draft must not be changed in place between two calls.
export function stepCharacter(draft: CharacterDraft, host: HostApiV1): ActiveCharacter {
  const ofHost = remembered(characters, host, () => new WeakMap<CharacterDraft, ActiveCharacter>());
  return remembered(ofHost, draft, () => activeCharacter(draft, host, { isTolerant: true }));
}

export function levelBefore(active: ActiveCharacter): ActiveCharacter {
  return remembered(charactersBefore, active, () => atLevel(active, active.level - 1));
}

function newOffers(active: ActiveCharacter, step: LevelUpStep): OfferedChoice[] {
  const known = new Set(levelBefore(active).entries.flatMap(({ choices }) => choices.map(({ key }) => key)));
  const isOfSpells = (offer: Pick<OfferedChoice, 'step'>) => offer.step === 'spells';
  return offeredChoices(active, {
    isInStep: (offer) => isOfSpells(offer) === (step === 'spells'),
    isShownTogether: () => true,
    isOpen: ({ key }) => !known.has(key) || !active.character.choices[key],
  });
}

export function stepOffers(active: ActiveCharacter, scope: OfferScope): OfferedChoice[] {
  const ofCharacter = remembered(offers, active, () => new Map<string, OfferedChoice[]>());
  return remembered(ofCharacter, `${scope.workflow} ${scope.step}`, () =>
    scope.workflow === levelUpWorkflow
      ? newOffers(active, scope.step)
      : offeredChoices(active, {
          isInStep: ({ step }) => step === scope.step,
          sharesLists: scope.workflow === createWorkflow,
        }),
  );
}
