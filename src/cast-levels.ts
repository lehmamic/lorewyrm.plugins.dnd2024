import type { DamageRoll, Entry, EntryOrigin } from '@lorewyrm/plugin-api';

import { actionsOf, offeredActions } from './action-rules';
import { itemTypes } from './inventory';
import { ownerWhere } from './origins';
import { type DiceScaling, readScaling, slotSteps } from './scaling';
import { spellLevelOf } from './spell-groups';
import type { CharacterSheet } from './stats';

export type CastLevel = { level: number; isNamed: boolean; place: 'only' | 'first' | 'later' };

const slotLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const rolesWithoutSlot = ['at-will', 'arcanum'];
const typesWithFreeCasting = ['species', 'feat'];

function scalingsOf(entry: Entry): DiceScaling[] {
  const damage = (entry.rolls ?? []).flatMap((roll): DamageRoll[] =>
    roll.type === 'attack' ? (roll.damage ?? []) : roll.type === 'damage' ? [roll] : [],
  );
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

/** At which levels a character with pact slots casts a spell, without those that give the same dice. */
export function castLevels(sheet: CharacterSheet, entry: Entry, sources: readonly EntryOrigin[]): CastLevel[] {
  const { pactSlots = 0, pactSlotLevel = 0, ...values } = sheet.values;
  const own = spellLevelOf(entry);
  const scalings = own && pactSlots > 0 ? scalingsOf(entry) : [];
  if (!own || scalings.length === 0) {
    return [];
  }
  const ways = sources.map((source) => waysToCast(source, sheet));
  const isFree = ways.some(({ free }) => free) || offeredActions(sheet).some(({ rule }) => rule.spell === entry.id);
  const otherSlots = slotLevels.filter((level) => (values[`spellSlots.level${level}`] ?? 0) > 0);
  const ofSlots = [
    ...otherSlots.filter((level) => level >= own).slice(0, 1),
    ...(pactSlotLevel >= own ? [pactSlotLevel] : []),
  ];
  const isWithSlot = ofSlots.length > 0 && ways.some(({ withSlot }) => withSlot);
  const possible = [...(isFree || !isWithSlot ? [own] : []), ...(isWithSlot ? ofSlots : [])];

  const diceAt = (level: number) => scalings.map((scaling) => slotSteps(scaling, level)).join();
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
