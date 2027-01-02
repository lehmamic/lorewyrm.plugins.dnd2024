import type { DamageRoll, Entry, EntryOrigin } from '@lorewyrm/plugin-api';

import { actionsOf, offeredActions } from './action-rules';
import { itemTypes } from './inventory';
import { ownerWhere } from './origins';
import { type DiceScaling, readScaling, slotSteps } from './scaling';
import { spellLevelOf } from './spell-groups';
import type { CharacterSheet } from './stats';
import { slotHealingRule } from './value-rules';

export type CastLevel = { level: number; isNamed: boolean; place: 'only' | 'first' | 'later' };

const slotLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const rolesWithoutSlot = ['at-will', 'arcanum'];
const typesWithFreeCasting = ['species', 'feat'];

function damageRollsOf({ rolls = [] }: Entry): DamageRoll[] {
  return rolls.flatMap((roll): DamageRoll[] =>
    roll.type === 'attack' ? (roll.damage ?? []) : roll.type === 'damage' ? [roll] : [],
  );
}

function scalingsOf(entry: Entry): DiceScaling[] {
  const damage = damageRollsOf(entry);
  const ofRolls = damage.map(({ data }) => data?.scaling);
  const ofActions = actionsOf(entry).actions.flatMap((rule) => [rule.damage?.scaling, rule.withWeapon?.damage?.scaling]);
  return [...ofRolls, ...ofActions].flatMap((scaling) => readScaling(scaling) ?? []);
}

function waysToCast(source: EntryOrigin, { active }: CharacterSheet): { free: boolean; withSlot: boolean } {
  const types = ['class', ...typesWithFreeCasting, ...itemTypes];
  const type = ownerWhere(source, active, ({ entry }) => types.includes(entry.type))?.entry.type ?? 'class';
  if (rolesWithoutSlot.includes(source.role ?? '') || itemTypes.includes(type)) {
    return { free: true, withSlot: false };
  }
  return { free: typesWithFreeCasting.includes(type), withSlot: true };
}

function isNamedByAction(sheet: CharacterSheet, { id }: Entry): boolean {
  return offeredActions(sheet).some(({ rule }) => rule.spell === id);
}

function hasSlotFor({ values }: CharacterSheet, level: number): boolean {
  const slotsAt = (at: number) => values[`spellSlots.level${at}`] ?? 0;
  if ((values.pactSlots ?? 0) > 0) {
    return slotsAt(level) > 0 || values.pactSlotLevel === level;
  }
  return slotLevels.some((at) => at >= level && slotsAt(at) > 0);
}

export function castWays(sheet: CharacterSheet, entry: Entry, sources: readonly EntryOrigin[], level: number) {
  const ways = sources.map((source) => waysToCast(source, sheet));
  const isAtOwnLevel = level === spellLevelOf(entry);
  return {
    free: isAtOwnLevel && (ways.some(({ free }) => free) || isNamedByAction(sheet, entry)),
    withSlot: ways.some(({ withSlot }) => withSlot) && hasSlotFor(sheet, level),
  };
}

export function castLevels(sheet: CharacterSheet, entry: Entry, sources: readonly EntryOrigin[]): CastLevel[] {
  const { values } = sheet;
  const { pactSlots = 0, pactSlotLevel = 0 } = values;
  const own = spellLevelOf(entry);
  if (!own || pactSlots <= 0) {
    return [];
  }
  const scalings = scalingsOf(entry);
  const isLevelHealed =
    slotHealingRule(sheet.valueRules) !== undefined &&
    damageRollsOf(entry).some(({ damageType }) => damageType === 'healing');
  if (scalings.length === 0 && !isLevelHealed) {
    return [];
  }
  const ways = sources.map((source) => waysToCast(source, sheet));
  const isFree = ways.some(({ free }) => free) || isNamedByAction(sheet, entry);
  const otherSlots = slotLevels.filter((level) => (values[`spellSlots.level${level}`] ?? 0) > 0);
  const ofSlots = [
    ...otherSlots.filter((level) => level >= own).slice(0, 1),
    ...(pactSlotLevel >= own ? [pactSlotLevel] : []),
  ];
  const isWithSlot = ofSlots.length > 0 && ways.some(({ withSlot }) => withSlot);
  const possible = [...(isFree || !isWithSlot ? [own] : []), ...(isWithSlot ? ofSlots : [])];

  const diceAt = (level: number) =>
    [...scalings.map((scaling) => slotSteps(scaling, level)), ...(isLevelHealed ? [level] : [])].join();
  const byDice = new Map<string, number>();
  for (const level of possible.sort((left, right) => left - right)) {
    const dice = diceAt(level);
    byDice.set(dice, byDice.get(dice) ?? (dice === diceAt(own) ? own : level));
  }
  const levels = [...byDice.values()];
  return levels.length === 1
    ? levels.map((level) => ({ level, isNamed: level !== own || otherSlots.length > 0, place: 'only' }))
    : levels.map((level, index) => ({ level, isNamed: true, place: index === 0 ? 'first' : 'later' }));
}
