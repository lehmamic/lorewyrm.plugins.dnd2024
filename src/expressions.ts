import type { AttackRoll, CharacterDraft, DamageRoll, HostApiV1, Roll } from '@lorewyrm/plugin-api';

import { proficiencyFactor } from './character';
import { buildSheet, type CharacterSheet } from './stats';
import { type Ability, isAbility } from './tables';

export type RollOptions = Record<string, string | number | boolean>;

export type RollContext = { sheet?: CharacterSheet; options: RollOptions };

export type D20Expression = { modifier: number; ability?: Ability; difficulty?: number };

export type DiceExpression = { count: number; sides: number; modifier: number };

type ScalingData = { kind: 'cantrip' | 'slot'; dice: string; levels?: number[]; baseLevel?: number };

type RollData = {
  finesse?: boolean;
  addModifier?: string;
  scaling?: ScalingData;
  weapon?: string;
  category?: string;
};

type WeaponData = { properties?: string[] };

const dicePattern = /^(\d+)d(\d+)(?:(?:kh|kl)\d+)?([+-]\d+)?$/;

export function rollContext(character: CharacterDraft | undefined, options: RollOptions | undefined, host: HostApiV1) {
  return { sheet: character ? buildSheet(character, host) : undefined, options: options ?? {} };
}

export function parseDice(expression: string) {
  const match = dicePattern.exec(expression.replace(/\s+/g, ''));
  if (!match) {
    throw new Error(`Invalid dice expression: ${expression}`);
  }
  return { count: Number(match[1]), sides: Number(match[2]), bonus: match[3] ? Number(match[3]) : 0 };
}

function dataOf(roll: { data?: object }): RollData {
  return (roll.data ?? {}) as RollData;
}

function abilityModifier(sheet: CharacterSheet, ability: string) {
  return sheet.values[`${ability}Modifier`] ?? sheet.values[ability] ?? 0;
}

export function abilityFor(stat: string, data: RollData, sheet: CharacterSheet | undefined): string {
  if (data.finesse && sheet && (stat === 'str' || stat === 'dex')) {
    return abilityModifier(sheet, 'dex') > abilityModifier(sheet, 'str') ? 'dex' : 'str';
  }
  return stat;
}

function isProficient(roll: AttackRoll, data: RollData, sheet: CharacterSheet) {
  if (roll.proficient === true) {
    return true;
  }
  if (data.category && sheet.weaponProficiencies.includes(data.category)) {
    return true;
  }
  if (data.weapon === undefined) {
    return false;
  }
  const weapon = sheet.entries.find(({ entry }) => entry.id === data.weapon)?.entry.data as WeaponData | undefined;
  return (
    proficiencyFactor(sheet.entries, data.weapon) > 0 ||
    (weapon?.properties ?? []).some(
      (property) =>
        (property === 'light' && sheet.weaponProficiencies.includes('martial-light')) ||
        (['light', 'finesse'].includes(property) && sheet.weaponProficiencies.includes('martial-finesse-or-light')),
    )
  );
}

function requireValue(sheet: CharacterSheet, key: string, purpose: string) {
  const value = sheet.values[key];
  if (value === undefined) {
    throw new Error(`The character has no ${purpose}.`);
  }
  return value;
}

export function d20Expression(roll: Roll, context: RollContext): D20Expression {
  if (roll.type !== 'attack' && roll.type !== 'save' && roll.type !== 'check') {
    throw new Error(`Unknown roll type ${roll.type}`);
  }
  const sheet = context.sheet;
  const bonus = roll.bonus ?? 0;
  const stat = 'stat' in roll && typeof roll.stat === 'string' ? roll.stat : 'str';
  const difficulty = 'difficulty' in roll && typeof roll.difficulty === 'number' ? roll.difficulty : undefined;
  const ability = isAbility(stat) ? stat : undefined;
  if (!sheet) {
    return { modifier: bonus, ability: roll.type === 'attack' ? undefined : ability, difficulty };
  }
  const bonusOf = sheet.values.proficiencyBonus!;

  if (roll.type === 'attack') {
    if (stat === 'attack') {
      return { modifier: bonus };
    }
    if (stat === 'spellAttack') {
      return { modifier: requireValue(sheet, 'spellAttack', 'spellcasting') + bonus };
    }
    const data = dataOf(roll);
    const used = abilityFor(stat, data, sheet);
    return {
      modifier: abilityModifier(sheet, used) + (isProficient(roll, data, sheet) ? bonusOf : 0) + bonus,
      ability: isAbility(used) ? used : undefined,
    };
  }
  if (roll.type === 'save') {
    return { modifier: (sheet.values[`save.${stat}`] ?? abilityModifier(sheet, stat)) + bonus, ability, difficulty };
  }
  const factor = roll.skill ? proficiencyFactor(sheet.entries, roll.skill) : 0;
  return { modifier: abilityModifier(sheet, stat) + bonusOf * factor + bonus, ability, difficulty };
}

function scalingDice(scaling: ScalingData | undefined, sides: number, context: RollContext) {
  if (!scaling) {
    return 0;
  }
  const extra = parseDice(scaling.dice);
  if (extra.sides !== sides) {
    return 0;
  }
  if (scaling.kind === 'cantrip') {
    const level = context.sheet?.level ?? Number(context.options.characterLevel ?? 1);
    return (scaling.levels ?? []).filter((threshold) => level >= threshold).length * extra.count;
  }
  const slotLevel = Number(context.options.slotLevel ?? scaling.baseLevel ?? 0);
  return Math.max(0, slotLevel - (scaling.baseLevel ?? slotLevel)) * extra.count;
}

export function damageExpression(roll: DamageRoll, context: RollContext): DiceExpression {
  const sheet = context.sheet;
  const data = dataOf(roll);
  const base = parseDice(roll.dice);
  let modifier = base.bonus + (roll.bonus ?? 0);
  if (sheet && roll.stat) {
    modifier += abilityModifier(sheet, abilityFor(roll.stat, data, sheet));
  }
  if (sheet && data.addModifier === 'spellcasting' && sheet.spellcastingAbility) {
    modifier += abilityModifier(sheet, sheet.spellcastingAbility);
  }
  let count = base.count + scalingDice(data.scaling, base.sides, context);
  if (context.options.critical === true) {
    count *= 2;
  }
  return { count, sides: base.sides, modifier };
}

export function formatModifier(modifier: number) {
  return modifier > 0 ? `+${modifier}` : modifier < 0 ? `${modifier}` : '';
}

export function d20Dice(options: RollOptions) {
  return options.advantage === 'advantage' ? '2d20kh1' : options.advantage === 'disadvantage' ? '2d20kl1' : '1d20';
}
