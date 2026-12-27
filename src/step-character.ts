import type { CharacterDraft, HostApiV1 } from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';
import { type ActiveCharacter, activeCharacter, atLevel } from './character';
import type { ChoiceStep } from './choice-steps';
import { type Kept, type OfferedChoice, offeredChoices } from './choices';
import { levelUpWorkflow } from './hit-points';
import type { LevelUpStep } from './level-up';
import { earlierOffers } from './swaps';

export const changeWorkflow = 'change-choices';

export type OfferScope =
  | { workflow: typeof createWorkflow | typeof changeWorkflow; step: ChoiceStep }
  | { workflow: typeof levelUpWorkflow; step: LevelUpStep };

const characters = new WeakMap<HostApiV1, WeakMap<CharacterDraft, ActiveCharacter>>();
const charactersBefore = new WeakMap<ActiveCharacter, ActiveCharacter>();
const offers = new WeakMap<ActiveCharacter, Map<string, OfferedChoice[]>>();
// Why: kept picks belong to a request, so the offers of a level-up are remembered per kept and not per character.
const levelUpOffersOf = new WeakMap<Kept, WeakMap<ActiveCharacter, Map<LevelUpStep, OfferedChoice[]>>>();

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

const isOfSpells = (offer: Pick<OfferedChoice, 'step'>) => offer.step === 'spells';

function newOffers(active: ActiveCharacter, step: LevelUpStep, isNew: (key: string) => boolean): OfferedChoice[] {
  return offeredChoices(active, {
    isInStep: (offer) => isOfSpells(offer) === (step === 'spells'),
    isShownTogether: () => true,
    isOpen: ({ key }) => isNew(key),
  });
}

function newWithoutKept(active: ActiveCharacter, step: LevelUpStep): OfferedChoice[] {
  const known = new Set(levelBefore(active).entries.flatMap(({ choices }) => choices.map(({ key }) => key)));
  return newOffers(active, step, (key) => !known.has(key) || !active.character.choices[key]);
}

export function levelUpOffers(active: ActiveCharacter, step: LevelUpStep, kept: Kept | undefined): OfferedChoice[] {
  if (!kept) {
    return stepOffers(active, { workflow: levelUpWorkflow, step });
  }
  const ofKept = remembered(
    levelUpOffersOf,
    kept,
    () => new WeakMap<ActiveCharacter, Map<LevelUpStep, OfferedChoice[]>>(),
  );
  const ofCharacter = remembered(ofKept, active, () => new Map<LevelUpStep, OfferedChoice[]>());
  return remembered(ofCharacter, step, () => {
    const isInStep = (offer: Pick<OfferedChoice, 'step'>) => isOfSpells(offer) === (step === 'spells');
    // Why: kept names what the character had before, so the level before is not calculated, which the engine pays for.
    // What a replaced pick brings can be new although the character shows it already.
    return newOffers(active, step, (key) => !kept[key]).concat(earlierOffers(active, kept, isInStep));
  });
}

export function stepOffers(active: ActiveCharacter, scope: OfferScope): OfferedChoice[] {
  const ofCharacter = remembered(offers, active, () => new Map<string, OfferedChoice[]>());
  return remembered(ofCharacter, `${scope.workflow} ${scope.step}`, () =>
    scope.workflow === levelUpWorkflow
      ? newWithoutKept(active, scope.step)
      : offeredChoices(active, {
          isInStep: ({ step }) => step === scope.step,
          sharesLists: scope.workflow === createWorkflow,
        }),
  );
}
