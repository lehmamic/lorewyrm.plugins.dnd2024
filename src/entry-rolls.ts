import type { DamageRoll, Entry, Roll } from '@lorewyrm/plugin-api';

import { type ActionRule, actionsOf, isOffered } from './action-rules';
import type { ActiveEntry } from './character';
import { isWeapon } from './item-kinds';
import { type CharacterSheet, sheetForEntry, type SpellCasting, spellCastings } from './stats';
import { type InitiativeDie, initiativeDice } from './value-rules';

export type EntryRolls = {
  active: ActiveEntry;
  sheet: CharacterSheet;
  caster?: Entry;
  rolls: AvailableRoll[];
};

type AvailableRoll = {
  id: string;
  roll: Roll;
  namedBy?: readonly ActionRule[];
  damage?: readonly DamageRoll[];
  isAlternative?: boolean;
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

function damageBySave(rolls: readonly AvailableRoll[]): ReadonlyMap<AvailableRoll, DamageRoll[]> {
  const saves = rolls.filter(({ roll }) => roll.type === 'save');
  const bySave = new Map(saves.map((save): [AvailableRoll, DamageRoll[]] => [save, []]));
  let current = saves[0];
  for (const found of rolls) {
    if (found.roll.type === 'save') current = found;
    if (found.roll.type === 'damage' && current) bySave.get(current)!.push(found.roll);
  }
  return bySave;
}

// Why: the app adds up all damage of an entry and shows it at each save, but each class rolls only its own.
function rollsOfCaster(rolls: readonly AvailableRoll[], caster: Entry, isLater: boolean): AvailableRoll[] {
  const bySave = damageBySave(rolls);
  const shown = bySave.size > 0 ? rolls.filter(({ roll }) => roll.type !== 'damage') : rolls;
  const firstDamage = shown.find(({ roll }) => roll.type === 'damage');
  return shown.map((found) => {
    const damage = bySave.get(found) ?? [];
    return {
      ...found,
      id: idOfCaster(found.id, caster),
      ...(damage.length > 0 ? { damage } : {}),
      ...(found === firstDamage && isLater ? { isAlternative: true } : {}),
    };
  });
}

export function castingsOf(sheet: CharacterSheet, active: ActiveEntry): SpellCasting[] {
  return active.entry.type === 'spell' ? spellCastings(sheet, active) : [{ sheet: sheetForEntry(sheet, active) }];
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
    const rolls = availableRolls(active, sheet);
    if (rolls.length === 0) {
      return [];
    }
    return castingsOf(sheet, active).map(({ sheet: own, caster }, index) =>
      caster
        ? { active, sheet: own, caster, rolls: rollsOfCaster(rolls, caster, index > 0) }
        : { active, sheet: own, rolls },
    );
  });
}
