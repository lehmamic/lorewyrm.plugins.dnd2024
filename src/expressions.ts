import {
  type AttackRoll,
  type CharacterDraft,
  type DamageRoll,
  type Entry,
  type HostApiV1,
  type Roll,
  type RollCircumstance,
  sum,
} from '@lorewyrm/plugin-api';

import { type ArmorRule, isMet, matchesWeapon, type WornCondition } from './armor-rules';
import type { HindranceKind } from './armor-texts';
import { type ActiveEntry, proficiencyFactor } from './character';
import { type ActiveCondition, conditionsFor, d20Reduction, type RollType } from './conditions';
import { baseItemOf } from './item-kinds';
import { magicAmmunition, weaponWith } from './magic-ammunition';
import { readScaling, slotSteps } from './scaling';
import { buildSheet, type CharacterSheet, skillBonus } from './stats';
import { type Ability, camelCase, isAbility, skillId, skills, systemId } from './tables';
import {
  type AdvantageTarget,
  advantageSources,
  checkPrefix,
  type CheckMinimum,
  checkMinimum,
  type CriticalRange,
  criticalRange,
  hasHalfProficiency,
  type InitiativeDie,
  initiativeDice,
  weaponRules,
} from './value-rules';
import { untrainedArmor, type Worn, wornState } from './worn-armor';

export type RollOptions = Record<string, string | number | boolean>;

export type RollContext = { sheet?: CharacterSheet; options: RollOptions; isWithoutAbilityDamage?: boolean; weapon?: string };

export type D20Expression = {
  type: RollType;
  modifier: number;
  ability?: Ability;
  skill?: string;
  isSpellAttack?: boolean;
  difficulty?: number;
  unmet?: readonly WornCondition[];
  target?: AdvantageTarget;
  cursedBy?: readonly Entry[];
  isWeaponAttack?: boolean;
  heavy?: HeavyWeapon;
};

export type HeavyWeapon = { weapon: Entry; ability: 'str' | 'dex' };

export type D20State = {
  dice: string;
  tone?: RollCircumstance['tone'];
  hindrances: Hindrance[];
  benefits: (ActiveEntry | ActiveCondition)[];
  extraDice: InitiativeDie[];
  criticalFrom?: CriticalRange;
  minimum?: CheckMinimum;
  failures?: ActiveCondition[];
};

export type Hindrance =
  | { kind: Exclude<HindranceKind, 'other-weapon'>; armor: Worn }
  | { kind: 'other-weapon'; item: Entry }
  | ({ kind: 'heavy' } & HeavyWeapon)
  | { kind: 'condition'; condition: WornCondition }
  | { kind: 'status'; status: ActiveCondition };

export type DiceExpression = { count: number; sides: number; modifier: number };

type RollData = {
  finesse?: boolean;
  addModifier?: string;
  scaling?: { kind?: string; levels?: readonly number[] };
  weapon?: string;
  category?: string;
  unarmed?: boolean;
  requires?: readonly WornCondition[];
  proficientWith?: readonly string[];
  ownAmmunition?: boolean;
};

type WeaponData = { category?: string; properties?: string[] };

const stealth = `${systemId}:skill:stealth`;

const dicePattern = /^(\d+)d(\d+)(?:(?:kh|kl)\d+)?([+-]\d+)?$/;

export function rollContext(character: CharacterDraft | undefined, options: RollOptions | undefined, host: HostApiV1) {
  return { sheet: character ? buildSheet(character, host) : undefined, options: options ?? {} };
}

function matchDice(expression: string) {
  return dicePattern.exec(expression.replace(/\s+/g, ''));
}

export function isDice(value: unknown): value is string {
  return typeof value === 'string' && matchDice(value) !== null;
}

export function parseDice(expression: string) {
  const match = matchDice(expression);
  if (!match) {
    throw new Error(`Invalid dice expression: ${expression}`);
  }
  return { count: Number(match[1]), sides: Number(match[2]), bonus: match[3] ? Number(match[3]) : 0 };
}

function dataOf(roll: { data?: object }): RollData {
  return (roll.data ?? {}) as RollData;
}

export function abilityModifier(sheet: CharacterSheet, ability: string) {
  return sheet.values[`${ability}Modifier`] ?? sheet.values[ability] ?? 0;
}

export function abilityFor(stat: string, data: RollData, sheet: CharacterSheet | undefined): string {
  if (stat === 'spellcasting') {
    return sheet?.spellcastingAbility ?? stat;
  }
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
  return [data.weapon, ...(data.proficientWith ?? [])].some((id) => isProficientWith(id, sheet));
}

export function isProficientAttack(roll: AttackRoll, sheet: CharacterSheet): boolean {
  return isProficient(roll, dataOf(roll), sheet);
}

function isProficientWith(id: string, sheet: CharacterSheet): boolean {
  const weapon = weaponWith(sheet, id)?.data as WeaponData | undefined;
  return (
    proficiencyFactor(sheet.entries, id) > 0 ||
    (weapon?.category !== undefined && sheet.weaponProficiencies.includes(weapon.category)) ||
    weaponRules(sheet, id).some(({ rule }) => rule.proficient) ||
    (weapon?.properties ?? []).some(
      (property) =>
        (property === 'light' && sheet.weaponProficiencies.includes('martial-light')) ||
        (['light', 'finesse'].includes(property) && sheet.weaponProficiencies.includes('martial-finesse-or-light')),
    )
  );
}

function isAttackWith({ id, rolls = [] }: Entry, roll: AttackRoll, weapon: string | undefined): boolean {
  // Why: a request for a roll does not say to which entry it belongs, and a magic weapon names its base.
  return weapon === undefined
    ? rolls.some(
        (own) =>
          own.type === 'attack' &&
          own.id === roll.id &&
          weaponOf(own) === weaponOf(roll) &&
          (own.bonus ?? 0) === (roll.bonus ?? 0),
      )
    : id === weapon;
}

function cursesOn(roll: AttackRoll, { valueRules }: CharacterSheet, weapon: string | undefined): Entry[] {
  if ((weapon ?? weaponOf(roll)) === undefined) {
    return [];
  }
  return valueRules.flatMap(({ rule, source: { entry } }) =>
    rule.kind === 'other-weapons' && !isAttackWith(entry, roll, weapon) ? [entry] : [],
  );
}

export function baseWithProperty(sheet: CharacterSheet, weapon: Entry, property: string): Entry | undefined {
  const base = baseItemOf(weapon, sheet.active.find) ?? weapon;
  return (base.data as WeaponData | undefined)?.properties?.includes(property) ? base : undefined;
}

const heavyScore = 13;

function heavyWeapon(sheet: CharacterSheet, weaponId: string | undefined): HeavyWeapon | undefined {
  const weapon = weaponWith(sheet, weaponId);
  const base = weapon && baseWithProperty(sheet, weapon, 'heavy');
  if (!base) {
    return undefined;
  }
  const ability = base.tags?.includes('ranged') ? 'dex' : 'str';
  return sheet.values[ability]! < heavyScore ? { weapon, ability } : undefined;
}

function metArmorRules(sheet: CharacterSheet): ArmorRule[] {
  const state = wornState(sheet.worn);
  return sheet.armorRules.flatMap(({ rule }) => (isMet(rule.while, state) ? [rule] : []));
}

function weaponStyles(sheet: CharacterSheet, data: RollData, weaponId: string | undefined) {
  const weapon = data.unarmed ? undefined : weaponWith(sheet, weaponId);
  if (!data.unarmed && !weapon) {
    return [];
  }
  return metArmorRules(sheet).flatMap((rule) =>
    rule.kind === 'weapon-style' &&
    (weapon ? rule.weapons.some((filter) => matchesWeapon(weapon, filter)) : rule.unarmed === true)
      ? [rule]
      : [],
  );
}

export function attackAbility(stat: string, data: RollData, sheet: CharacterSheet, weaponId?: string) {
  const own = abilityFor(stat, data, sheet);
  if (stat !== 'str' && stat !== 'dex') {
    return own;
  }
  return weaponStyles(sheet, data, weaponId).reduce(
    (used, { ability }) => (abilityModifier(sheet, ability) > abilityModifier(sheet, used) ? ability : used),
    own,
  );
}

function unarmedAttackAbility(used: string, data: RollData, sheet: CharacterSheet): string {
  if (!data.unarmed) {
    return used;
  }
  return metArmorRules(sheet).reduce((best, rule) => {
    const other = rule.kind === 'unarmed-strike' ? rule.attack : undefined;
    return other && abilityModifier(sheet, other) > abilityModifier(sheet, best) ? other : best;
  }, used);
}

function dieSides(die: string | number, sheet: CharacterSheet): number {
  return typeof die === 'number' ? die : (sheet.values[die] ?? 0);
}

type Die = { count: number; sides: number };

function styledDie(
  { count, sides }: Die,
  data: RollData,
  sheet: CharacterSheet,
  weaponId: string | undefined,
) {
  return weaponStyles(sheet, data, weaponId).reduce(
    (best, { die }) => {
      const faces = dieSides(die, sheet);
      return faces + 1 > best.count * (best.sides + 1) ? { count: 1, sides: faces } : best;
    },
    { count, sides },
  );
}

type Damage = { die: Die; ability: string };

function twiceAverage({ die: { count, sides }, ability }: Damage, sheet: CharacterSheet): number {
  return count * (sides + 1) + 2 * abilityModifier(sheet, ability);
}

function damageWith(
  stat: string,
  base: Die,
  data: RollData,
  sheet: CharacterSheet,
  weaponId: string | undefined,
): Damage {
  const normal = { die: styledDie(base, data, sheet, weaponId), ability: attackAbility(stat, data, sheet, weaponId) };
  if (!data.unarmed) {
    return normal;
  }
  return metArmorRules(sheet).reduce<Damage>((best, rule) => {
    if (rule.kind !== 'unarmed-strike' || !rule.damage) {
      return best;
    }
    const { die, ability } = rule.damage;
    const other = {
      die: { count: 1, sides: dieSides(die, sheet) },
      ability: ability === 'str' ? attackAbility(ability, data, sheet, weaponId) : ability,
    };
    return other.die.sides > 1 && twiceAverage(other, sheet) > twiceAverage(best, sheet) ? other : best;
  }, normal);
}

function requireValue(sheet: CharacterSheet, key: string, purpose: string) {
  const value = sheet.values[key];
  if (value === undefined) {
    throw new Error(`The character has no ${purpose}.`);
  }
  return value;
}

function ownSkill(stat: string, skill: string) {
  return Object.keys(skills).find((slug) => skillId(slug) === skill && skills[slug] === stat);
}

function checkTarget(roll: Roll, stat: string, skill: string | undefined): AdvantageTarget | undefined {
  if (skill === undefined) {
    return roll.id === 'initiative' && stat === 'dex' ? 'initiative' : undefined;
  }
  const own = ownSkill(stat, skill);
  return own === undefined ? undefined : `skill.${camelCase(own)}`;
}

export function checkBonus({ checkBonuses }: CharacterSheet, ability: string): number {
  return checkBonuses[`${checkPrefix}${ability}`] ?? 0;
}

function skillModifier(sheet: CharacterSheet, stat: string, skill: string | undefined) {
  if (skill === undefined) {
    return abilityModifier(sheet, stat) + checkBonus(sheet, stat);
  }
  const own = ownSkill(stat, skill);
  const ofSheet = own === undefined ? undefined : sheet.values[`skill.${camelCase(own)}`];
  const factor = proficiencyFactor(sheet.entries, skill);
  const isHalf = hasHalfProficiency(sheet.valueRules);
  const bonus = skillBonus(factor, sheet.values.proficiencyBonus!, isHalf) + checkBonus(sheet, stat);
  return ofSheet ?? abilityModifier(sheet, stat) + bonus;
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
    return { type: roll.type, modifier: bonus, ability: roll.type === 'attack' ? undefined : ability, difficulty };
  }
  const bonusOf = sheet.values.proficiencyBonus!;

  if (roll.type === 'attack') {
    const { type } = roll;
    const weaponId = context.weapon ?? weaponOf(roll);
    const isWeaponAttack = stat !== 'spellAttack' && (dataOf(roll).unarmed === true || weaponId !== undefined);
    const heavy = isWeaponAttack ? heavyWeapon(sheet, weaponId) : undefined;
    const ofWeapon = { ...(isWeaponAttack ? { isWeaponAttack } : {}), ...(heavy ? { heavy } : {}) };
    if (stat === 'attack') {
      return { type, modifier: bonus - d20Reduction(sheet.conditions), ...ofWeapon };
    }
    if (stat === 'spellAttack') {
      return { type, modifier: requireValue(sheet, 'spellAttack', 'spellcasting') + bonus, isSpellAttack: true };
    }
    const data = dataOf(roll);
    const used = unarmedAttackAbility(attackAbility(stat, data, sheet, data.weapon), data, sheet);
    const cursedBy = cursesOn(roll, sheet, context.weapon);
    const unmet = data.requires?.filter((condition) => !isMet(condition, wornState(sheet.worn)));
    return {
      type,
      modifier:
        abilityModifier(sheet, used) +
        (isProficient(roll, data, sheet) ? bonusOf : 0) +
        bonus +
        sum(weaponRules(sheet, data.weapon).map(({ rule }) => rule.attack)) +
        (data.ownAmmunition ? 0 : (magicAmmunition(sheet, data.weapon)?.bonus ?? 0)) -
        d20Reduction(sheet.conditions),
      ability: isAbility(used) ? used : undefined,
      ...ofWeapon,
      ...(unmet && unmet.length > 0 ? { unmet } : {}),
      ...(cursedBy.length > 0 ? { cursedBy } : {}),
    };
  }
  if (roll.type === 'save') {
    const modifier = (sheet.values[`save.${stat}`] ?? abilityModifier(sheet, stat)) + bonus;
    const target = ability ? { target: `save.${ability}` as const } : {};
    return { type: roll.type, modifier, ability, difficulty, ...target };
  }
  const modifier = skillModifier(sheet, stat, roll.skill) + bonus;
  const target = checkTarget(roll, stat, roll.skill);
  return {
    type: roll.type,
    modifier,
    ability,
    difficulty,
    ...(roll.skill ? { skill: roll.skill } : {}),
    ...(target ? { target } : {}),
  };
}

function cantripSteps(levels: readonly number[], context: RollContext) {
  const level = context.sheet?.level ?? Number(context.options.characterLevel ?? 1);
  return levels.filter((threshold) => level >= threshold).length;
}

export function attackCount(roll: { data?: object }, context: RollContext): number {
  const { scaling } = dataOf(roll);
  return scaling?.kind === 'cantrip-attacks' ? 1 + cantripSteps(scaling.levels ?? [], context) : 1;
}

function scalingDice(data: RollData, sides: number, context: RollContext) {
  const scaling = readScaling(data.scaling);
  if (!scaling) {
    return 0;
  }
  const extra = parseDice(scaling.dice);
  if (extra.sides !== sides) {
    return 0;
  }
  if (scaling.kind === 'cantrip') {
    return cantripSteps(scaling.levels, context) * extra.count;
  }
  const slotLevel = context.options.slotLevel ?? context.sheet?.castLevel;
  return slotSteps(scaling, slotLevel === undefined ? undefined : Number(slotLevel)) * extra.count;
}

export type Grip = { attackWeapon?: string; twoHanded?: boolean };

export function damageExpression(
  roll: DamageRoll,
  context: RollContext,
  { attackWeapon, twoHanded }: Grip = {},
): DiceExpression {
  const sheet = context.sheet;
  const data = dataOf(roll);
  const weapon = data.weapon ?? attackWeapon;
  const base = parseDice(roll.dice);
  let modifier = base.bonus + (roll.bonus ?? 0);
  const own = sheet && roll.stat ? damageWith(roll.stat, base, data, sheet, weapon) : undefined;
  if (sheet && own) {
    const ofAbility = abilityModifier(sheet, own.ability);
    modifier += context.isWithoutAbilityDamage ? Math.min(0, ofAbility) : ofAbility;
    modifier += data.ownAmmunition ? 0 : (magicAmmunition(sheet, weapon)?.bonus ?? 0);
    modifier += sum(weaponRules(sheet, weapon, { twoHanded }).map(({ rule }) => rule.damage));
  }
  if (sheet && data.addModifier === 'spellcasting' && sheet.spellcastingAbility) {
    modifier += abilityModifier(sheet, sheet.spellcastingAbility);
  }
  const isHealing = roll.damageType === 'healing';
  if (!isHealing) {
    modifier += sheet?.spellDamageBonus ?? 0;
  } else if (sheet?.slotHealing) {
    modifier += sheet.slotHealing.plus + Number(context.options.slotLevel ?? sheet.slotHealing.level);
  }
  const die = own?.die ?? base;
  let count = die.count + scalingDice(data, die.sides, context);
  if (isHealing && sheet?.maximumHealing && die.sides > 1) {
    return { count: 1, sides: 1, modifier: count * die.sides - 1 + modifier };
  }
  if (context.options.critical === true && die.sides > 1) {
    count *= 2;
  }
  const isReplaced = die.sides > 1 && !isHealing;
  return { count, sides: (isReplaced && sheet?.spellDieSides) || die.sides, modifier };
}

// Why: a single roll does not know the grip of a Versatile weapon, so only a Two-Handed one counts.
export function minimumDamageDie(roll: DamageRoll, sheet: CharacterSheet): number {
  const weaponId = weaponOf(roll);
  const weapon = weaponWith(sheet, weaponId);
  if (!weapon || !baseWithProperty(sheet, weapon, 'two-handed')) {
    return 0;
  }
  const minimums = weaponRules(sheet, weaponId, { twoHanded: true }).map(({ rule }) => rule.minimumDie ?? 0);
  return Math.max(0, ...minimums);
}

export function weaponOf(roll: { data?: object }): string | undefined {
  return dataOf(roll).weapon;
}

export function formatModifier(modifier: number) {
  return modifier > 0 ? `+${modifier}` : modifier < 0 ? `${modifier}` : '';
}

function isProficientCheck({ type, skill }: D20Expression, { entries }: CharacterSheet): boolean {
  return type === 'check' && skill !== undefined && proficiencyFactor(entries, skill) > 0;
}

export function d20State(d20: D20Expression, sheet: CharacterSheet | undefined, options: RollOptions): D20State {
  const conditions = sheet?.conditions ?? [];
  const benefits = [
    ...(sheet && d20.target ? advantageSources(sheet.valueRules, d20.target) : []),
    ...conditionsFor(conditions, 'advantage', d20),
  ];
  const additions = {
    extraDice: sheet && d20.target === 'initiative' ? initiativeDice(sheet.valueRules) : [],
    criticalFrom: sheet && d20.isWeaponAttack ? criticalRange(sheet.valueRules) : undefined,
    minimum: sheet && isProficientCheck(d20, sheet) ? checkMinimum(sheet.valueRules) : undefined,
  };
  const hasAdvantage = options.advantage === 'advantage' || benefits.length > 0;
  const untrained = sheet && untrainedArmor(sheet.worn);
  const worn = sheet?.worn.armor;
  const hindrances: D20State['hindrances'] = (d20.unmet ?? []).map((condition) => ({ kind: 'condition', condition }));
  const isBlockedSpell = untrained !== undefined && d20.isSpellAttack === true;
  const isImpossible = isBlockedSpell || hindrances.length > 0;
  if (untrained && (isBlockedSpell || d20.ability === 'str' || d20.ability === 'dex')) {
    hindrances.push({ kind: 'no-training', armor: untrained });
  }
  if (worn?.data.stealthDisadvantage && d20.skill === stealth) {
    hindrances.push({ kind: 'stealth', armor: worn });
  }
  for (const status of conditionsFor(conditions, 'disadvantage', d20)) {
    hindrances.push({ kind: 'status', status });
  }
  for (const item of d20.cursedBy ?? []) {
    hindrances.push({ kind: 'other-weapon', item });
  }
  if (d20.heavy) {
    hindrances.push({ kind: 'heavy', ...d20.heavy });
  }
  const isHindered = hindrances.some(({ kind }) => kind !== 'condition');
  const hasDisadvantage = options.advantage === 'disadvantage' || (!isBlockedSpell && isHindered);
  const dice = hasAdvantage === hasDisadvantage ? '1d20' : hasAdvantage ? '2d20kh1' : '2d20kl1';
  if (isImpossible) {
    return { dice, tone: 'impossible', hindrances, benefits, ...additions };
  }
  const failures = conditionsFor(conditions, 'automatic-failure', d20);
  if (failures.length > 0) {
    return { dice, tone: 'impossible', hindrances: [], benefits: [], ...additions, failures };
  }
  if (hindrances.length > 0 && !hasAdvantage) {
    return { dice, tone: 'unfavorable', hindrances, benefits, ...additions };
  }
  const isFavored = benefits.length > 0 && !hasDisadvantage;
  return { dice, ...(isFavored ? { tone: 'favorable' as const } : {}), hindrances, benefits, ...additions };
}
