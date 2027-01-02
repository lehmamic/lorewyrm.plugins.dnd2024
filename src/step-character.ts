import { type CharacterDraft, countRange, type HostApiV1, type StepRequest } from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';
import { type ActiveCharacter, activeCharacter, atLevel, characterLevel } from './character';
import type { ChoiceStep } from './choice-steps';
import { type Kept, type LocatedChoice, type OfferedChoice, offeredChoices, selectedIds } from './choices';
import { levelUpWorkflow, withClassPicks, withoutRunningClass } from './class-levels';
import type { LevelUpStep } from './level-up';
import { isRepeatable } from './repeated-entries';
import { earlierOffers } from './swaps';

export const changeWorkflow = 'change-choices';

export type OfferScope =
  | { workflow: typeof createWorkflow | typeof changeWorkflow; step: ChoiceStep }
  | { workflow: typeof levelUpWorkflow; step: LevelUpStep };

const characters = new WeakMap<HostApiV1, WeakMap<CharacterDraft, ActiveCharacter>>();
const formerCharacters: typeof characters = new WeakMap();
const charactersBefore = new WeakMap<ActiveCharacter, ActiveCharacter>();
const offers = new WeakMap<ActiveCharacter, Map<string, OfferedChoice[]>>();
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
export function stepCharacter(
  { character, offered }: Pick<StepRequest, 'character' | 'offered'>,
  host: HostApiV1,
): ActiveCharacter {
  const ofHost = remembered(characters, host, () => new WeakMap<CharacterDraft, ActiveCharacter>());
  const found = ofHost.get(character);
  if (found && found.offered === offered) {
    return found;
  }
  const active = { ...(found ?? activeCharacter(character, host, { isTolerant: true })), offered };
  ofHost.set(character, active);
  return active;
}

/** The character before the open level-up. */
export function characterBefore({ character, kept }: StepRequest, host: HostApiV1): ActiveCharacter {
  const ofHost = remembered(formerCharacters, host, () => new WeakMap<CharacterDraft, ActiveCharacter>());
  return remembered(ofHost, character, () => {
    const choices = kept ? withClassPicks(kept.choices, character) : character.choices;
    const former = withoutRunningClass({ ...character, choices });
    return activeCharacter({ ...former, level: characterLevel(character) - 1 }, host, { isTolerant: true });
  });
}

export function levelBefore(active: ActiveCharacter): ActiveCharacter {
  return remembered(charactersBefore, active, () => atLevel(active, active.level - 1));
}

const isOfSpells = (offer: Pick<OfferedChoice, 'step'>) => offer.step === 'spells';

function newOffers(
  active: ActiveCharacter,
  step: LevelUpStep,
  isNew: (offer: LocatedChoice) => boolean,
): OfferedChoice[] {
  return offeredChoices(active, {
    isInStep: (offer) => isOfSpells(offer) === (step === 'spells'),
    isShownTogether: () => true,
    isOpen: isNew,
    sharesLists: true,
    isAtOwnLevel: true,
  });
}

function newWithoutKept(active: ActiveCharacter, step: LevelUpStep): OfferedChoice[] {
  const known = new Set(levelBefore(active).entries.flatMap(({ choices }) => choices.map(({ key }) => key)));
  // Why: a repeatable entry that is taken again asks for more picks in the choice that has the earlier ones.
  const isShort = ({ found, key, choice }: LocatedChoice) =>
    choice.type === 'pick' &&
    isRepeatable(found.entry) &&
    selectedIds(active.character.choices[key]).length < countRange(choice.count).min;
  return newOffers(
    active,
    step,
    (offer) => !known.has(offer.key) || !active.character.choices[offer.key] || isShort(offer),
  );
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
    return newOffers(active, step, ({ key }) => !kept[key]).concat(earlierOffers(active, kept, isInStep));
  });
}

export function stepOffers(active: ActiveCharacter, scope: OfferScope): OfferedChoice[] {
  const ofCharacter = remembered(offers, active, () => new Map<string, OfferedChoice[]>());
  return remembered(ofCharacter, `${scope.workflow} ${scope.step}`, () =>
    scope.workflow === levelUpWorkflow
      ? newWithoutKept(active, scope.step)
      : offeredChoices(active, {
          isInStep: ({ step }) => step === scope.step,
          sharesLists: true,
          isAtOwnLevel: true,
        }),
  );
}
