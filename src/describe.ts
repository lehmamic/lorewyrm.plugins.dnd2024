import type { DamageRoll, Entry, HostApiV1, Roll, RollDescription, RollDescriptionRequest } from '@lorewyrm/plugin-api';

import { proficiencyFactor } from './character';
import { d20Dice, d20Expression, damageExpression, formatModifier, type RollContext, rollContext } from './expressions';
import { camelCase, type CharacterSheet, isSaveProficient, sheetForSpell, skillId } from './stats';
import { type Ability, abilityKeys, skills, textsFor } from './tables';
import { weaponNotes } from './weapon-notes';

type Describer = { host: HostApiV1; context: RollContext; texts: ReturnType<typeof textsFor> };

function labelOf(roll: { label?: Roll['label'] }, host: HostApiV1) {
  return roll.label ? { label: host.localize(roll.label) } : {};
}

function abbreviation(describer: Describer, ability: Ability | undefined) {
  return ability ? describer.texts.abilities[ability].abbreviation : undefined;
}

function d20Text(describer: Describer, modifier: number) {
  return `${d20Dice(describer.context.options)}${formatModifier(modifier)}`;
}

function describeDamage(roll: DamageRoll, describer: Describer): RollDescription {
  const expression = damageExpression(roll, describer.context);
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
    const dice = d20Text(describer, expression.modifier);
    return {
      ...base,
      type: 'attack',
      dice,
      modifier: expression.modifier,
      text: dice,
      ...(roll.damage ? { damage: roll.damage.map((damage) => describeDamage(damage, describer)) } : {}),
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
  const dice = d20Text(describer, expression.modifier);
  return { ...base, type: roll.type, dice, modifier: expression.modifier, text: dice };
}

function ownRoll(
  describer: Describer,
  id: string,
  type: 'check' | 'save',
  label: string,
  ability: Ability,
  modifier: number,
  proficiency?: RollDescription['proficiency'],
  entry?: string,
): RollDescription {
  const dice = d20Text(describer, modifier);
  return {
    id,
    type,
    ...(entry ? { entry } : {}),
    label,
    stat: abbreviation(describer, ability)!,
    dice,
    modifier,
    ...(proficiency ? { proficiency } : {}),
    text: dice,
  };
}

function savingThrowProficiency({ entries }: CharacterSheet, ability: Ability) {
  return isSaveProficient(entries, ability) ? 'proficient' : 'none';
}

const proficiencies = ['none', 'proficient', 'expertise'] as const;

function skillProficiency({ entries }: CharacterSheet, slug: string) {
  return proficiencies[proficiencyFactor(entries, skillId(slug))];
}

function characterRolls(sheet: CharacterSheet, describer: Describer): RollDescription[] {
  const { texts, host } = describer;
  const values = sheet.values;
  const rolls = [ownRoll(describer, 'initiative', 'check', texts.initiative, 'dex', values.initiative!)];
  for (const ability of abilityKeys) {
    rolls.push(
      ownRoll(
        describer,
        `check-${ability}`,
        'check',
        texts.abilities[ability].name,
        ability,
        values[`${ability}Modifier`]!,
      ),
    );
  }
  for (const ability of abilityKeys) {
    const label = texts.saveLabel(texts.abilities[ability].name);
    rolls.push(
      ownRoll(
        describer,
        `save-${ability}`,
        'save',
        label,
        ability,
        values[`save.${ability}`]!,
        savingThrowProficiency(sheet, ability),
      ),
    );
  }
  for (const [slug, ability] of Object.entries(skills)) {
    const label = skillName(describer, skillId(slug));
    rolls.push(
      ownRoll(
        describer,
        `skill-${slug}`,
        'check',
        label,
        ability,
        values[`skill.${camelCase(slug)}`]!,
        skillProficiency(sheet, slug),
        skillId(slug),
      ),
    );
  }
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
