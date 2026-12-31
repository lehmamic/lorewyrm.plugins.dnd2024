import type { DamageRoll, Entry, EntryOrigin, Roll } from '@lorewyrm/plugin-api';

import { type ActionRule, actionsOf, isOffered } from './action-rules';
import { type CastLevel, castLevels, castWays } from './cast-levels';
import type { ActiveEntry } from './character';
import { isWeapon } from './item-kinds';
import { spellLevelOf } from './spell-groups';
import { type CharacterSheet, sheetForEntry, spellCastings } from './stats';
import { type InitiativeDie, initiativeDice, slotHealingRule } from './value-rules';

export type EntryRolls = {
  active: ActiveEntry;
  sheet: CharacterSheet;
  caster?: Entry;
  castLevel?: CastLevel;
  /** The casting with a spell slot, when the spell can also heal without the bonus of it. */
  withSlot?: WithSlot;
  rolls: readonly AvailableRoll[];
};

export type WithSlot = { sheet: CharacterSheet; feature: Entry };

export type Casting = Pick<EntryRolls, 'sheet' | 'caster' | 'castLevel' | 'withSlot'>;

type AvailableRoll = {
  id: string;
  roll: Roll;
  namedBy?: readonly ActionRule[];
  damage?: readonly DamageRoll[];
  isAlternative?: boolean;
  variant?: WithSlot;
};

export function slugOf(entryId: string): string {
  return entryId.split(':').pop()!;
}

export function uniqueId(wanted: string, taken: Set<string>): string {
  let id = wanted;
  for (let count = 2; taken.has(id); count++) {
    id = `${wanted}-${count}`;
  }
  taken.add(id);
  return id;
}

export function initiativeDieRolls({ valueRules }: Pick<CharacterSheet, 'valueRules'>): (InitiativeDie & { id: string })[] {
  const taken = new Set<string>();
  return initiativeDice(valueRules).map((die) => ({
    ...die,
    id: uniqueId(`initiative-die-${slugOf(die.source.id)}`, taken),
  }));
}

export function idOfCaster(id: string, caster: Entry | undefined): string {
  return caster ? `${id}-${slugOf(caster.id)}` : id;
}

export function idAtLevel(id: string, castLevel: CastLevel | undefined): string {
  return castLevel?.place === 'later' ? `${id}-level-${castLevel.level}` : id;
}

const saveOf = ({ roll }: AvailableRoll) => (roll.type === 'damage' ? roll.data?.save : undefined);

// Why: a save without a damage of its own, also an empty one, shows all damage of the entry in the app.
function withDamageAtSaves(rolls: readonly AvailableRoll[]): readonly AvailableRoll[] {
  if (!rolls.some(saveOf)) {
    return rolls;
  }
  return rolls
    .filter((found) => !saveOf(found))
    .map((found) =>
      found.roll.type === 'save'
        ? { ...found, damage: rolls.flatMap((other) => (saveOf(other) === found.roll.id ? [other.roll as DamageRoll] : [])) }
        : found,
    );
}

// Why: the app adds up all damage of an entry and shows it at each save, but each casting rolls only its own.
function rollsOfCasting(rolls: readonly AvailableRoll[], { caster, castLevel }: Casting, isLater: boolean): AvailableRoll[] {
  const damage = rolls.flatMap(({ roll }) => (roll.type === 'damage' ? [roll] : []));
  const save = rolls.some((found) => found.damage) ? undefined : rolls.findLast(({ roll }) => roll.type === 'save');
  const shown = save ? rolls.filter(({ roll }) => roll.type !== 'damage') : rolls;
  const firstDamage = shown.find(({ roll }) => roll.type === 'damage');
  return shown.map((found) => ({
    ...found,
    id: idAtLevel(idOfCaster(found.id, caster), castLevel),
    ...(found === save && damage.length > 0 ? { damage } : {}),
    ...(found === firstDamage && isLater ? { isAlternative: true } : {}),
  }));
}

function withSlotHealing(
  sheet: CharacterSheet,
  entry: Entry,
  sources: readonly EntryOrigin[],
  casting: Casting,
): Casting {
  const rule = slotHealingRule(sheet.valueRules);
  const level = casting.castLevel?.level ?? spellLevelOf(entry);
  if (!rule || !level) {
    return casting;
  }
  const { free, withSlot } = castWays(sheet, entry, sources, level);
  if (!withSlot) {
    return casting;
  }
  const counted = { ...casting.sheet, slotHealing: { plus: rule.plus, level } };
  // Why: the bonus counts only in the turn of the casting, and a spell with concentration can heal later.
  const isOptional = free || entry.data?.concentration === true;
  return isOptional ? { ...casting, withSlot: { sheet: counted, feature: rule.source } } : { ...casting, sheet: counted };
}

function withVariants(rolls: readonly AvailableRoll[], { withSlot }: Casting): readonly AvailableRoll[] {
  if (!withSlot) {
    return rolls;
  }
  return rolls.flatMap((found) =>
    found.roll.type === 'damage' && found.roll.damageType === 'healing'
      ? [found, { ...found, id: `${found.id}-${slugOf(withSlot.feature.id)}`, isAlternative: true, variant: withSlot }]
      : [found],
  );
}

export function castingsOf(sheet: CharacterSheet, active: ActiveEntry): Casting[] {
  const { entry } = active;
  if (entry.type !== 'spell') {
    return [{ sheet: sheetForEntry(sheet, active) }];
  }
  return spellCastings(sheet, active).flatMap(({ sheet: own, caster, sources }): Casting[] => {
    const levels = castLevels(sheet, entry, sources);
    const castings =
      levels.length > 0
        ? levels.map((castLevel) => ({ sheet: { ...own, castLevel: castLevel.level }, caster, castLevel }))
        : [{ sheet: own, caster }];
    return castings.map((casting) => withSlotHealing(sheet, entry, sources, casting));
  });
}

export function availableRolls(active: ActiveEntry, sheet: CharacterSheet): AvailableRoll[] {
  const { entry } = active;
  const naming = actionsOf(entry).actions.filter(({ rolls }) => rolls);
  return (entry.rolls ?? []).flatMap((roll) => {
    const id = `${slugOf(entry.id)}-${roll.id}`;
    const all = naming.filter(({ rolls }) => rolls!.includes(roll.id));
    if (all.length === 0) {
      return [{ id, roll }];
    }
    const namedBy = all.filter((rule) => isOffered(rule, active, sheet));
    return namedBy.length > 0 ? [{ id, roll, namedBy }] : [];
  });
}

export function entryRolls(sheet: CharacterSheet): EntryRolls[] {
  return sheet.entries.flatMap((active) => {
    const { entry } = active;
    if (!entry.rolls?.length || (isWeapon(entry) && !active.equipped)) {
      return [];
    }
    const rolls = withDamageAtSaves(availableRolls(active, sheet));
    if (rolls.length === 0) {
      return [];
    }
    const castings = castingsOf(sheet, active);
    return castings.map((casting, index) => ({
      active,
      ...casting,
      rolls: withVariants(castings.length > 1 ? rollsOfCasting(rolls, casting, index > 0) : rolls, casting),
    }));
  });
}
