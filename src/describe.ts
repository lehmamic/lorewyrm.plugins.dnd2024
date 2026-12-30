import type {
  DamageRoll,
  Entry,
  HostApiV1,
  Roll,
  RollCircumstance,
  RollDescription,
  RollDescriptionRequest,
} from '@lorewyrm/plugin-api';

import { actionDamageRolls, shownEntry } from './action-damage';
import { type ActionRule, offeredActions } from './action-rules';
import { armorTexts, conditionText, diceText, withinLimit } from './armor-texts';
import { type ActiveEntry, proficiencyFactor } from './character';
import { entryRolls, initiativeDieId } from './entry-rolls';
import {
  attackCount,
  checkBonus,
  type D20Expression,
  d20Expression,
  type D20State,
  d20State,
  damageExpression,
  formatModifier,
  type Grip,
  type Hindrance,
  isDice,
  type RollContext,
  rollContext,
  weaponOf,
} from './expressions';
import { extraAttacks } from './extra-attacks';
import { isItem } from './inventory';
import { isWeapon } from './item-kinds';
import { optionTexts, weaponProperties } from './option-texts';
import { type CharacterSheet, isSaveProficient } from './stats';
import { type Ability, abilityKeys, camelCase, damageTypeText, ruleEntryIds, skillId, skills, textsFor } from './tables';
import { unarmedAttacks, unarmedSave } from './unarmed-strike';
import { hasHalfProficiency, initiativeDice } from './value-rules';
import { weaponAttacks } from './weapon-attacks';
import { attackNotes } from './weapon-notes';
import { unmetConditions, untrainedArmor } from './worn-armor';

type Describer = { host: HostApiV1; context: RollContext; texts: ReturnType<typeof textsFor> };

function labelOf(roll: { label?: Roll['label'] }, host: HostApiV1) {
  return roll.label ? { label: host.localize(roll.label) } : {};
}

function abbreviation(describer: Describer, ability: Ability | undefined) {
  return ability ? describer.texts.abilities[ability].abbreviation : undefined;
}

function sourceName({ entry, from = [] }: { entry: Entry; from?: readonly Entry[] }, host: HostApiV1): string {
  const name = host.localize(entry.name);
  return from.length > 0 ? `${name} (${from.map((source) => host.localize(source.name)).join(', ')})` : name;
}

function reasonOf(hindrance: Hindrance, host: HostApiV1): string {
  switch (hindrance.kind) {
    case 'condition':
      return conditionText(hindrance.condition, host.locale);
    case 'status':
      return sourceName(hindrance.status, host);
    case 'other-weapon':
      return armorTexts(host.locale).reasons[hindrance.kind](host.localize(hindrance.item.name));
    default:
      return armorTexts(host.locale).reasons[hindrance.kind](host.localize(hindrance.armor.entry.name));
  }
}

function circumstanceOf(
  host: HostApiV1,
  {
    tone,
    hindrances,
    benefits = [],
    failures,
  }: Pick<D20State, 'tone' | 'hindrances'> & Partial<Pick<D20State, 'benefits' | 'failures'>>,
): RollCircumstance | undefined {
  if (!tone) {
    return undefined;
  }
  const texts = armorTexts(host.locale);
  const sources = failures ?? (tone === 'favorable' ? benefits : undefined);
  const reasons = sources
    ? sources.map((source) => sourceName(source, host))
    : hindrances.map((hindrance) => reasonOf(hindrance, host));
  const mark = failures ? texts.automaticFailure : texts.marks[tone];
  return { tone, ...mark, reason: withinLimit([...new Set(reasons)].join('; ')) };
}

const shortLimit = 10;

// Why: the app rolls one kind of dice per button, so the mark at the button says which die to add.
function withExtraDice(
  circumstance: RollCircumstance | undefined,
  { extraDice }: D20State,
  host: HostApiV1,
): RollCircumstance | undefined {
  if (extraDice.length === 0) {
    return circumstance;
  }
  const added = extraDice.map(({ dice }) => `+${diceText(dice, host.locale)}`);
  const reasons = extraDice.map(({ source }, index) => `${added[index]} (${host.localize(source.name)})`);
  const label = `${armorTexts(host.locale).extraDie}: ${added.join(' ')}`;
  return {
    tone: circumstance?.tone ?? 'favorable',
    label: withinLimit(circumstance ? `${circumstance.label}, ${label}` : label, 100),
    short: withinLimit([circumstance?.short, added.join('')].filter(Boolean).join(' '), shortLimit),
    reason: withinLimit([circumstance?.reason, ...reasons].filter(Boolean).join('; ')),
  };
}

function initiativeDieRolls({ valueRules }: CharacterSheet, { host, texts }: Describer): RollDescription[] {
  return initiativeDice(valueRules).map(({ dice, source }) => ({
    id: initiativeDieId(source),
    type: 'check',
    entry: source.id,
    label: `${texts.initiative} (${host.localize(source.name)})`,
    dice,
    modifier: 0,
    text: dice,
  }));
}

function d20Roll(describer: Describer, expression: D20Expression) {
  const state = d20State(expression, describer.context.sheet, describer.context.options);
  const dice = `${state.dice}${formatModifier(expression.modifier)}`;
  const circumstance = withExtraDice(circumstanceOf(describer.host, state), state, describer.host);
  const text = [state.dice, ...state.extraDice.map((extra) => extra.dice)].join('+') + formatModifier(expression.modifier);
  return { dice, modifier: expression.modifier, text, ...(circumstance ? { circumstance } : {}) };
}

function describeDamage(roll: DamageRoll, describer: Describer, grip?: Grip): RollDescription {
  const expression = damageExpression(roll, describer.context, grip);
  const isFlat = expression.sides === 1;
  const dice = `${expression.count}d${expression.sides}${formatModifier(expression.modifier)}`;
  const amount = isFlat ? `${Math.max(0, expression.count + expression.modifier)}` : dice;
  const damageType = roll.damageType ? damageTypeText(describer.texts, roll.damageType) : undefined;
  return {
    id: roll.id ?? roll.type,
    type: 'damage',
    ...labelOf(roll, describer.host),
    dice,
    modifier: expression.modifier,
    ...(damageType ? { damageType } : {}),
    text: damageType ? `${amount} ${damageType}` : amount,
  };
}

function withDamageTypes(
  described: RollDescription,
  types: readonly string[],
  { texts, host }: Describer,
): RollDescription {
  if (types.length < 2) {
    return described;
  }
  const names = types.map((type) => damageTypeText(texts, type));
  const damageType = `${names.slice(0, -1).join(', ')} ${optionTexts(host.locale).or} ${names.at(-1)}`;
  return { ...described, damageType, text: `${described.text} ${damageType}` };
}

function entryName(describer: Describer, id: string) {
  const entry = describer.host.entries.get<Entry>(id);
  return entry ? describer.host.localize(entry.name) : id.split(':').pop()!;
}

function describeRoll(roll: Roll, describer: Describer): RollDescription {
  if (roll.type === 'damage') {
    return describeDamage(roll, describer);
  }
  const expression = d20Expression(roll, describer.context);
  const stat = abbreviation(describer, expression.ability);
  const base = { id: roll.id, ...labelOf(roll, describer.host), ...(stat ? { stat } : {}) };

  if (roll.type === 'attack') {
    const weapon = weaponOf(roll);
    return {
      ...base,
      type: 'attack',
      ...d20Roll(describer, expression),
      ...(roll.damage
        ? { damage: roll.damage.map((damage) => describeDamage(damage, describer, { attackWeapon: weapon })) }
        : {}),
    };
  }

  const { texts } = describer;
  if (roll.type === 'save') {
    const difficulty = expression.difficulty ?? describer.context.sheet?.values.spellSaveDc;
    return {
      ...base,
      type: 'save',
      ...(difficulty !== undefined ? { difficulty } : {}),
      ...(roll.onSuccess ? { onSuccess: roll.onSuccess } : {}),
      text: difficulty !== undefined ? `${texts.difficultyClass} ${difficulty} ${stat}` : texts.save(stat ?? roll.stat),
    };
  }

  const skill = roll.type === 'check' && roll.skill ? ` (${entryName(describer, roll.skill)})` : '';
  if (expression.difficulty !== undefined) {
    return {
      ...base,
      type: 'check',
      difficulty: expression.difficulty,
      text: `${texts.difficultyClass} ${expression.difficulty} ${stat ?? ''}${skill}`.trim(),
    };
  }
  return { ...base, type: roll.type, ...d20Roll(describer, expression) };
}

type OwnRoll = {
  id: string;
  type: 'check' | 'save';
  label: string;
  ability: Ability;
  modifier: number;
  proficiency?: RollDescription['proficiency'];
  skill?: string;
  target?: D20Expression['target'];
};

function ownRoll(describer: Describer, roll: OwnRoll): RollDescription {
  const { id, type, label, ability, modifier, proficiency, skill, target } = roll;
  return {
    id,
    type,
    ...(skill ? { entry: skill } : {}),
    label,
    stat: abbreviation(describer, ability)!,
    ...d20Roll(describer, { type, modifier, ability, skill, target }),
    ...(proficiency ? { proficiency } : {}),
  };
}

function savingThrowProficiency({ active, entries }: CharacterSheet, ability: Ability) {
  return isSaveProficient(active, entries, ability) ? 'proficient' : 'none';
}

const proficiencies = ['none', 'proficient', 'expertise'] as const;

function skillProficiency({ entries, valueRules }: CharacterSheet, slug: string) {
  const factor = proficiencyFactor(entries, skillId(slug));
  return factor === 0 && hasHalfProficiency(valueRules) ? 'half' : proficiencies[factor];
}

function spellCircumstance(sheet: CharacterSheet, host: HostApiV1): RollCircumstance | undefined {
  const armor = untrainedArmor(sheet.worn);
  return armor && circumstanceOf(host, { tone: 'impossible', hindrances: [{ kind: 'no-training', armor }] });
}

function isFirstActionForAnyArmor(sheet: CharacterSheet, { entry }: ActiveEntry): boolean {
  return offeredActions(sheet).find(({ active }) => active.entry.id === entry.id)?.rule.anyArmor === true;
}

function blockedCircumstance(
  sheet: CharacterSheet,
  active: ActiveEntry,
  host: HostApiV1,
  rules?: readonly ActionRule[],
): RollCircumstance | undefined {
  const unmet = isItem(active.entry) || active.entry.type === 'spell' ? [] : unmetConditions(sheet, active);
  const isForAnyArmor = rules?.some(({ anyArmor }) => anyArmor) ?? isFirstActionForAnyArmor(sheet, active);
  if (unmet.length === 0 || isForAnyArmor) {
    return undefined;
  }
  const hindrances = unmet.map((condition) => ({ kind: 'condition' as const, condition }));
  return circumstanceOf(host, { tone: 'impossible', hindrances });
}

function unarmedStrikeRolls(sheet: CharacterSheet, describer: Describer): RollDescription[] {
  const { texts, host } = describer;
  const label = entryName(describer, ruleEntryIds.unarmedStrike);
  const attacks = unarmedAttacks(sheet).map((roll) => ({ ...describeRoll(roll, describer), label }));
  const { id, type, difficulty } = unarmedSave(sheet);
  const stat = `${texts.abilities.str.abbreviation} ${optionTexts(host.locale).or} ${texts.abilities.dex.abbreviation}`;
  const save = {
    id,
    type,
    label: optionTexts(host.locale).grappleOrShove,
    stat,
    difficulty,
    text: `${texts.difficultyClass} ${difficulty} ${stat}`,
  };
  return [...attacks, save];
}

function withTwoHandedDamage(
  described: RollDescription,
  roll: Roll,
  { entry }: ActiveEntry,
  describer: Describer,
): RollDescription {
  const dice = isWeapon(entry) ? (entry.data as { versatileDice?: unknown } | undefined)?.versatileDice : undefined;
  const first = roll.type === 'attack' ? roll.damage?.[0] : undefined;
  const [oneHanded, ...further] = described.damage ?? [];
  if (!isDice(dice) || !first || !oneHanded) {
    return described;
  }
  const grip = { attackWeapon: weaponOf(roll), twoHanded: true };
  const twoHanded = describeDamage({ ...first, dice }, describer, grip);
  return {
    ...described,
    damage: [
      oneHanded,
      {
        ...twoHanded,
        id: `${oneHanded.id}-two-handed`,
        label: describer.host.localize(weaponProperties['two-handed']),
        alternative: true,
      },
      ...further,
    ],
  };
}

function spellAttackRoll({ values, spellcastingAbility }: CharacterSheet, describer: Describer): RollDescription[] {
  const modifier = values.spellAttack;
  if (modifier === undefined) {
    return [];
  }
  const stat = abbreviation(describer, spellcastingAbility);
  return [
    {
      id: 'spell-attack',
      type: 'attack',
      label: describer.texts.spellAttack,
      ...(stat ? { stat } : {}),
      ...d20Roll(describer, { type: 'attack', modifier, isSpellAttack: true }),
    },
  ];
}

function characterRolls(sheet: CharacterSheet, describer: Describer): RollDescription[] {
  const { texts, host } = describer;
  const values = sheet.values;
  const rolls = [
    ownRoll(describer, {
      id: 'initiative',
      type: 'check',
      label: texts.initiative,
      ability: 'dex',
      modifier: values.initiative!,
      target: 'initiative',
    }),
    ...initiativeDieRolls(sheet, describer),
  ];
  for (const ability of abilityKeys) {
    const label = texts.abilities[ability].name;
    const modifier = values[`${ability}Modifier`]! + checkBonus(sheet, ability);
    rolls.push(ownRoll(describer, { id: `check-${ability}`, type: 'check', label, ability, modifier }));
  }
  for (const ability of abilityKeys) {
    rolls.push(
      ownRoll(describer, {
        id: `save-${ability}`,
        type: 'save',
        label: texts.saveLabel(texts.abilities[ability].name),
        ability,
        modifier: values[`save.${ability}`]!,
        target: `save.${ability}`,
        proficiency: savingThrowProficiency(sheet, ability),
      }),
    );
  }
  for (const [slug, ability] of Object.entries(skills)) {
    rolls.push(
      ownRoll(describer, {
        id: `skill-${slug}`,
        type: 'check',
        label: entryName(describer, skillId(slug)),
        ability,
        modifier: values[`skill.${camelCase(slug)}`]!,
        proficiency: skillProficiency(sheet, slug),
        skill: skillId(slug),
        target: `skill.${camelCase(slug)}`,
      }),
    );
  }
  rolls.push(...unarmedStrikeRolls(sheet, describer));
  rolls.push(...spellAttackRoll(sheet, describer));
  const ofSpells = spellCircumstance(sheet, host);
  for (const { roll, types, entry, isSpell } of actionDamageRolls(sheet).values()) {
    const described = withDamageTypes(describeDamage(roll, describer), types, describer);
    rolls.push({ ...described, entry, ...(isSpell && ofSpells ? { circumstance: ofSpells } : {}) });
  }
  for (const { active, sheet: ownSheet, rolls: own } of entryRolls(sheet)) {
    const { entry } = active;
    const weapon = isWeapon(entry) ? { weapon: entry.id } : {};
    const entryDescriber = { ...describer, context: { ...describer.context, sheet: ownSheet, ...weapon } };
    const notes = isWeapon(entry) ? attackNotes(sheet, active, host) : '';
    for (const { id, roll, namedBy } of own) {
      const circumstance = entry.type === 'spell' ? ofSpells : blockedCircumstance(sheet, active, host, namedBy);
      const described = withTwoHandedDamage(describeRoll(roll, entryDescriber), roll, active, entryDescriber);
      const label = described.label ?? host.localize(entry.name);
      const attacks = attackCount(roll, describer.context);
      rolls.push({
        ...described,
        id,
        entry: entry.id,
        label: attacks > 1 ? `${label} (${texts.attacks(attacks)})` : label,
        ...(circumstance ? { circumstance } : {}),
        ...(notes && roll.type === 'attack' ? { notes } : {}),
      });
    }
  }
  for (const { roll, types, weapon, action, sheet: ownSheet, hasOwnDice } of [...weaponAttacks(sheet).values()].flat()) {
    const { active, rule } = action;
    const { entry } = active;
    const context = { ...describer.context, sheet: ownSheet, weapon: weapon.entry.id };
    const weaponDescriber = { ...describer, context };
    const plain = describeRoll(roll, weaponDescriber);
    const described = hasOwnDice ? withTwoHandedDamage(plain, roll, weapon, weaponDescriber) : plain;
    const first = described.damage?.[0]?.id;
    const damage = described.damage?.map((part) =>
      part.id === first || part.alternative ? withDamageTypes(part, types, describer) : part,
    );
    const circumstance = entry.type === 'spell' ? ofSpells : blockedCircumstance(sheet, active, host, [rule]);
    rolls.push({
      ...described,
      ...(damage ? { damage } : {}),
      entry: shownEntry(entry.id, rule, sheet),
      label: `${host.localize(weapon.entry.name)} (${host.localize(rule.label ?? entry.name)})`,
      ...(circumstance ? { circumstance } : {}),
    });
  }
  for (const { active, rolls: own, label, notes, modifierSource } of extraAttacks(sheet)) {
    const context = { ...describer.context, isWithoutAbilityDamage: !modifierSource, weapon: active.entry.id };
    for (const { id, roll } of own) {
      rolls.push({
        ...describeRoll(roll, { ...describer, context }),
        id,
        entry: active.entry.id,
        label: host.localize(label),
        notes: host.localize(notes),
      });
    }
  }
  return rolls;
}

export function describeRolls(request: RollDescriptionRequest, host: HostApiV1): RollDescription[] {
  const context = rollContext(request.character, request.options, host);
  const describer: Describer = { host, context, texts: textsFor(host.locale) };
  if (request.rolls) {
    return request.rolls.map((roll) => describeRoll(roll, describer));
  }
  if (!context.sheet) {
    throw new Error('describeRolls needs rolls or a character.');
  }
  return characterRolls(context.sheet, describer);
}
