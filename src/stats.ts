import { type CharacterDraft, type DerivedStats, type HostApiV1, sum } from '@dm-tool/system-api';

import { baseScore } from './ability-methods';
import {
  type ActiveCharacter,
  activeCharacter,
  type ActiveEntry,
  applyValue,
  type ClassData,
  classData,
  hasRole,
  idsWithRole,
  isCarried,
  proficiencyBonus,
  proficiencyFactor,
  progressionValues,
  scoreAssignments,
  valueGrants,
} from './character';
import { type Ability, abilityKeys, isAbility, ruleEntryIds, skills, systemId } from './tables';

type ArmorData = {
  category: 'light' | 'medium' | 'heavy' | 'shield';
  baseArmorClass?: number;
  armorClassBonus?: number;
};

export type CharacterSheet = {
  level: number;
  values: Record<string, number>;
  hitPoints: number;
  active: ActiveCharacter;
  entries: ActiveEntry[];
  spellcastingAbility?: Ability;
  weaponProficiencies: string[];
};

const hitPointMaximum = 'hitPoints.max';
const passivePerception = 'passive.perception';
const gold = 'gp';

export function modifier(score: number) {
  return Math.floor((score - 10) / 2);
}

export function skillId(slug: string) {
  return `${systemId}:skill:${slug}`;
}

export function camelCase(slug: string) {
  return slug.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

function abilityScores(active: ActiveCharacter) {
  const scores: Record<string, number> = {};
  for (const key of abilityKeys) {
    scores[key] = baseScore(active.character, key);
  }
  for (const { values, mode } of scoreAssignments(active)) {
    for (const [target, amount] of Object.entries(values)) {
      scores[target] = mode === 'set' ? amount : (scores[target] ?? 10) + amount;
    }
  }
  for (const grant of valueGrants(active.entries).filter((value) => isAbility(value.target))) {
    applyValue(scores, grant, 10);
  }
  return scores;
}

export function prerequisiteValues(active: ActiveCharacter): Record<string, number> {
  return { ...active.character.values, ...abilityScores(active), level: active.level };
}

function weaponProficiencies(active: ActiveCharacter): string[] {
  const ofClass = active.entries.find(({ entry }) => entry.type === 'class')?.entry.data as ClassData | undefined;
  const prefix = `${systemId}:proficiency:`;
  const granted = idsWithRole(active.entries, ['proficiency'])
    .filter((id) => id.startsWith(prefix) && id.includes('-weapons'))
    .map((id) => id.slice(prefix.length).replace('-weapons', ''));
  return [...new Set([...(ofClass?.weaponProficiencies ?? []), ...granted])];
}

const weaponTagsOf: Record<string, string[]> = {
  'martial-light': ['light'],
  'martial-finesse-or-light': ['finesse', 'light'],
};

export function weaponTags(active: ActiveCharacter): string[] {
  return [...new Set(weaponProficiencies(active).flatMap((category) => weaponTagsOf[category] ?? [category]))];
}

function hitPoints(level: number, data: ClassData, conModifier: number) {
  let total = Math.max(1, data.hitDie + conModifier);
  for (let current = 2; current <= level; current++) {
    total += Math.max(1, data.hitDie / 2 + 1 + conModifier);
  }
  return total;
}

function wornArmor(entries: readonly ActiveEntry[], isShield: boolean): ArmorData | undefined {
  const carried = entries.filter(
    (active) =>
      active.entry.type === 'armor' &&
      isCarried(active) &&
      ((active.entry.data as ArmorData).category === 'shield') === isShield,
  );
  return (carried.find(({ equipped }) => equipped) ?? carried[0])?.entry.data as ArmorData | undefined;
}

function armorClass(entries: readonly ActiveEntry[], values: Record<string, number>) {
  const armor = wornArmor(entries, false);
  const shield = wornArmor(entries, true);
  const dexterity = values.dexModifier!;
  const has = (id: string) => entries.some(({ entry }) => entry.id === id);
  const shieldBonus = shield?.armorClassBonus ?? 0;

  if (armor) {
    const counted = armor.category === 'heavy' ? 0 : armor.category === 'medium' ? Math.min(dexterity, 2) : dexterity;
    return armor.baseArmorClass! + counted + shieldBonus + (has(ruleEntryIds.defense) ? 1 : 0);
  }
  const base = 10 + dexterity;
  return Math.max(
    base + shieldBonus,
    ...(has(ruleEntryIds.barbarianUnarmoredDefense) ? [base + values.conModifier! + shieldBonus] : []),
    ...(has(ruleEntryIds.draconicResilience) ? [base + values.chaModifier! + shieldBonus] : []),
    ...(has(ruleEntryIds.monkUnarmoredDefense) && !shield ? [base + values.wisModifier!] : []),
  );
}

function pickedSpellcastingAbility({ character, entries }: ActiveCharacter, ownerId?: string): Ability | undefined {
  return entries
    .filter(({ entry }) => ownerId === undefined || entry.id === ownerId)
    .flatMap(({ choices }) => choices.filter(({ choice }) => choice.id === 'spellcasting-ability'))
    .flatMap(({ key }) => character.choices[key]?.options ?? [])
    .find(isAbility);
}

function spellcastingValues(values: Record<string, number>, ability: Ability) {
  const attack = values.proficiencyBonus! + values[`${ability}Modifier`]!;
  return { spellSaveDc: 8 + attack, spellAttack: attack };
}

export function sheetForSpell(sheet: CharacterSheet, { sources }: ActiveEntry): CharacterSheet | undefined {
  const ability = sources
    .map(({ from }) => pickedSpellcastingAbility(sheet.active, from.split('#')[0]))
    .find((found) => found !== undefined);
  if (ability && sheet.spellcastingAbility !== ability) {
    return {
      ...sheet,
      spellcastingAbility: ability,
      values: { ...sheet.values, ...spellcastingValues(sheet.values, ability) },
    };
  }
  return sheet.spellcastingAbility ? sheet : undefined;
}

export function buildSheet(character: CharacterDraft, host: HostApiV1): CharacterSheet {
  const active = activeCharacter(character, host);
  const { entries, level } = active;
  const data = classData(entries);
  const scores = abilityScores(active);
  const bonus = proficiencyBonus(level);

  const values: Record<string, number> = {};
  for (const key of abilityKeys) {
    values[key] = scores[key]!;
    values[`${key}Modifier`] = modifier(scores[key]!);
  }
  values.proficiencyBonus = bonus;
  values.armorClass = armorClass(entries, values);
  values.initiative = values.dexModifier! + (entries.some(({ entry }) => entry.id === ruleEntryIds.alert) ? bonus : 0);
  for (const key of abilityKeys) {
    const isProficient =
      data.savingThrows.includes(key) || hasRole(entries, `${systemId}:proficiency:save-${key}`, 'proficiency');
    values[`save.${key}`] = values[`${key}Modifier`]! + (isProficient ? bonus : 0);
  }
  for (const [slug, ability] of Object.entries(skills)) {
    values[`skill.${camelCase(slug)}`] =
      values[`${ability}Modifier`]! + bonus * proficiencyFactor(entries, skillId(slug));
  }
  const ofClass =
    data.spellcastingAbility && isAbility(data.spellcastingAbility) ? data.spellcastingAbility : undefined;
  const spellcastingAbility = ofClass ?? pickedSpellcastingAbility(active);
  if (spellcastingAbility) {
    Object.assign(values, spellcastingValues(values, spellcastingAbility));
  }

  for (const { entry } of entries) {
    Object.assign(values, progressionValues(entry, level));
  }
  const currencies = entries.flatMap(({ grants }) => grants.filter((grant) => grant.type === 'currency'));
  if (currencies.length > 0) {
    values.gold = sum(currencies.filter(({ currency }) => currency === gold).map(({ amount }) => amount));
  }

  const grants = valueGrants(entries).filter((value) => !isAbility(value.target));
  const total = { [hitPointMaximum]: hitPoints(level, data, values.conModifier!) };
  for (const grant of grants.filter(({ target }) => target === hitPointMaximum)) {
    applyValue(total, grant);
  }
  for (const grant of grants.filter(({ target }) => target !== hitPointMaximum && target !== passivePerception)) {
    applyValue(values, grant);
  }
  values[passivePerception] = 10 + values['skill.perception']!;
  for (const grant of grants.filter(({ target }) => target === passivePerception)) {
    applyValue(values, grant);
  }

  return {
    level,
    values,
    hitPoints: total[hitPointMaximum]!,
    active,
    entries,
    spellcastingAbility,
    weaponProficiencies: weaponProficiencies(active),
  };
}

export function deriveStats(character: CharacterDraft, host: HostApiV1): DerivedStats {
  const sheet = buildSheet(character, host);
  return { values: sheet.values, resources: { hitPoints: { max: sheet.hitPoints } } };
}
