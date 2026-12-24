import type {
  DamageRoll,
  Entry,
  HostApiV1,
  Roll,
  RollCircumstance,
  RollDescription,
  RollDescriptionRequest,
} from '@lorewyrm/plugin-api';

import { armorTexts, withinLimit } from './armor-texts';
import { proficiencyFactor } from './character';
import {
  type D20Expression,
  d20Expression,
  type D20State,
  d20State,
  damageExpression,
  formatModifier,
  type RollContext,
  rollContext,
  weaponOf,
} from './expressions';
import { camelCase, type CharacterSheet, isSaveProficient, sheetForSpell, skillId } from './stats';
import { type Ability, abilityKeys, skills, textsFor } from './tables';
import { weaponNotes } from './weapon-notes';
import { untrainedArmor } from './worn-armor';

type Describer = { host: HostApiV1; context: RollContext; texts: ReturnType<typeof textsFor> };

function labelOf(roll: { label?: Roll['label'] }, host: HostApiV1) {
  return roll.label ? { label: host.localize(roll.label) } : {};
}

function abbreviation(describer: Describer, ability: Ability | undefined) {
  return ability ? describer.texts.abilities[ability].abbreviation : undefined;
}

function circumstanceOf(
  host: HostApiV1,
  { tone, hindrances }: Pick<D20State, 'tone' | 'hindrances'>,
): RollCircumstance | undefined {
  if (!tone) {
    return undefined;
  }
  const texts = armorTexts(host.locale);
  const reasons = hindrances.map(({ kind, armor }) => texts.reasons[kind](host.localize(armor.entry.name)));
  return { tone, ...texts.marks[tone], reason: withinLimit(reasons.join('; ')) };
}

function d20Roll(describer: Describer, expression: D20Expression) {
  const state = d20State(expression, describer.context.sheet, describer.context.options);
  const dice = `${state.dice}${formatModifier(expression.modifier)}`;
  const circumstance = circumstanceOf(describer.host, state);
  return { dice, modifier: expression.modifier, text: dice, ...(circumstance ? { circumstance } : {}) };
}

function describeDamage(roll: DamageRoll, describer: Describer, weapon?: string): RollDescription {
  const expression = damageExpression(roll, describer.context, weapon);
  const dice = `${expression.count}d${expression.sides}${formatModifier(expression.modifier)}`;
  const damageType = roll.damageType ? (describer.texts.damageTypes[roll.damageType] ?? roll.damageType) : undefined;
  return {
    id: roll.id ?? roll.type,
    type: 'damage',
    ...labelOf(roll, describer.host),
    dice,
    modifier: expression.modifier,
    ...(damageType ? { damageType } : {}),
    text: damageType ? `${dice} ${damageType}` : dice,
  };
}

function skillName(describer: Describer, id: string) {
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
      ...(roll.damage ? { damage: roll.damage.map((damage) => describeDamage(damage, describer, weapon)) } : {}),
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

  const skill = roll.type === 'check' && roll.skill ? ` (${skillName(describer, roll.skill)})` : '';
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
};

function ownRoll(describer: Describer, roll: OwnRoll): RollDescription {
  const { id, type, label, ability, modifier, proficiency, skill } = roll;
  return {
    id,
    type,
    ...(skill ? { entry: skill } : {}),
    label,
    stat: abbreviation(describer, ability)!,
    ...d20Roll(describer, { modifier, ability, skill }),
    ...(proficiency ? { proficiency } : {}),
  };
}

function savingThrowProficiency({ entries }: CharacterSheet, ability: Ability) {
  return isSaveProficient(entries, ability) ? 'proficient' : 'none';
}

const proficiencies = ['none', 'proficient', 'expertise'] as const;

function skillProficiency({ entries }: CharacterSheet, slug: string) {
  return proficiencies[proficiencyFactor(entries, skillId(slug))];
}

function spellCircumstance(sheet: CharacterSheet, host: HostApiV1): RollCircumstance | undefined {
  const armor = untrainedArmor(sheet.worn);
  return armor && circumstanceOf(host, { tone: 'impossible', hindrances: [{ kind: 'no-training', armor }] });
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
    }),
  ];
  for (const ability of abilityKeys) {
    const label = texts.abilities[ability].name;
    const modifier = values[`${ability}Modifier`]!;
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
        proficiency: savingThrowProficiency(sheet, ability),
      }),
    );
  }
  for (const [slug, ability] of Object.entries(skills)) {
    rolls.push(
      ownRoll(describer, {
        id: `skill-${slug}`,
        type: 'check',
        label: skillName(describer, skillId(slug)),
        ability,
        modifier: values[`skill.${camelCase(slug)}`]!,
        proficiency: skillProficiency(sheet, slug),
        skill: skillId(slug),
      }),
    );
  }
  const ofSpells = spellCircumstance(sheet, host);
  for (const active of sheet.entries) {
    const { entry } = active;
    if (!entry.rolls || (entry.type === 'weapon' && !active.equipped)) {
      continue;
    }
    const ownSheet = entry.type === 'spell' ? sheetForSpell(sheet, active) : sheet;
    if (!ownSheet) {
      continue;
    }
    const entryDescriber = { ...describer, context: { ...describer.context, sheet: ownSheet } };
    const slug = entry.id.split(':').pop()!;
    const hasMastery = active.sources.some(({ role }) => role === 'mastery');
    const notes = entry.type === 'weapon' ? weaponNotes(entry, hasMastery, host) : '';
    for (const roll of entry.rolls) {
      const described = describeRoll(roll, entryDescriber);
      rolls.push({
        ...described,
        id: `${slug}-${roll.id}`,
        entry: entry.id,
        label: described.label ?? host.localize(entry.name),
        ...(entry.type === 'spell' && ofSpells ? { circumstance: ofSpells } : {}),
        ...(notes && roll.type === 'attack' ? { notes } : {}),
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
