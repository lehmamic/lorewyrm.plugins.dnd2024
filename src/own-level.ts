import { changesOf, type Choice, type OpenChoice } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, type ActiveEntry, entriesById } from './character';
import { isRestrictable, locksOptions, rulesOf } from './choice-rules';
import type { PickChoice } from './choice-steps';
import { applicableChoices, changesAtRest, isOfLeveledSpells, requiredRoles } from './choices';
import { levelOf, ownerOf } from './origins';
import { isRepeatable, sourcesOfChoice } from './repeated-entries';
import { levelOfChoice } from './scores-before';

function canChange(active: ActiveCharacter, { entry }: ActiveEntry, choice: Choice): boolean {
  return (
    rulesOf(entry, choice.id).some(({ option, change }) => option === undefined && change !== undefined) ||
    changesOf(choice).length > 0 ||
    changesAtRest(active, choice, entry).changes !== undefined
  );
}

const changingEntries = new WeakMap<ActiveCharacter, Map<ActiveEntry, boolean>>();

function isFromChange(active: ActiveCharacter, found: ActiveEntry): boolean {
  const known = changingEntries.get(active) ?? new Map<ActiveEntry, boolean>();
  changingEntries.set(active, known);
  const comes = known.get(found) ?? comesFromChange(active, found);
  known.set(found, comes);
  return comes;
}

function comesFromChange(active: ActiveCharacter, found: ActiveEntry, below: readonly ActiveEntry[] = []): boolean {
  return found.sources.some(({ from }) => {
    const owner = entriesById(active.entries).get(ownerOf({ from }));
    if (!owner || below.includes(owner)) {
      return false;
    }
    const pick = owner.choices.find(({ key }) => key === from);
    return (!!pick && canChange(active, owner, pick.choice)) || comesFromChange(active, owner, [...below, found]);
  });
}

// Why: a pick that the character replaces takes along what builds on it, and the player then picks that anew.
function buildsOnChange(active: ActiveCharacter, { entry }: ActiveEntry, { id, from }: PickChoice): boolean {
  const roles = requiredRoles(rulesOf(entry, id));
  const gives = (choice: Choice) =>
    choice.type === 'pick' &&
    roles.includes(choice.grantAs ?? '') &&
    (!from?.types || !choice.from?.types || choice.from.types.some((type) => from.types!.includes(type)));
  return (
    roles.length > 0 &&
    applicableChoices(active).some((open) => gives(open.choice) && canChange(active, open.found, open.choice))
  );
}

/**
 * The level of the character that a choice belongs to. Undefined when the current level counts: for a choice of this level,
 * and for one whose picks can change at a later level or after a rest, because nothing tells when the player picked them.
 */
export function ownLevelOf(
  active: ActiveCharacter,
  found: ActiveEntry,
  { key, choice }: OpenChoice,
): number | undefined {
  const isJudged =
    choice.type === 'pick' &&
    (isRestrictable(choice.from?.types ?? []) ||
      isOfLeveledSpells(choice) ||
      locksOptions(rulesOf(found.entry, choice.id)));
  if (
    !isJudged ||
    canChange(active, found, choice) ||
    isFromChange(active, found) ||
    buildsOnChange(active, found, choice)
  ) {
    return undefined;
  }
  const arrivals = isRepeatable(found.entry) ? sourcesOfChoice(found, key).map((source) => levelOf(source, active)) : [];
  const level = Math.max(levelOfChoice(active, key), ...arrivals);
  return level < active.level ? level : undefined;
}
