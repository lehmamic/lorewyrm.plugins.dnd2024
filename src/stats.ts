import { type CharacterDraft, type DerivedStats, type HostApiV1, type Inventory, sum } from '@lorewyrm/plugin-api';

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
  proficiencyBonus,
  proficiencyFactor,
  progressionValues,
  scoreAssignments,
  valueGrants,
} from './character';
import { hitPointMaximum } from './hit-points';
import { carryInventory, isItem } from './inventory';
import { resourcesOf } from './resources';
import { derivedTexts } from './stat-texts';
import { type Ability, abilityKeys, experienceByLevel, isAbility, ruleEntryIds, skills, systemId } from './tables';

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
  inventory: Inventory;
  spellcastingAbility?: Ability;
  weaponProficiencies: string[];
};

const hitPointTarget = 'hitPoints.max';
const passiveSkills = ['perception', 'investigation', 'insight'];
const passivePrefix = 'passive.';
const coins = { platinum: 'pp', gold: 'gp', electrum: 'ep', silver: 'sp', copper: 'cp' };

export function modifier(score: number) {
  return Math.floor((score - 10) / 2);
}

export function skillId(slug: string) {
  return `${systemId}:skill:${slug}`;
}

export function camelCase(slug: string) {
  return slug.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

function overridesOf(character: CharacterDraft): Record<string, number> {
  return character.play?.overrides ?? {};
}

function applyOverrides(values: Record<string, number>, character: CharacterDraft) {
  for (const [key, value] of Object.entries(overridesOf(character))) {
    if (!key.endsWith('.max')) {
      values[key] = value;
    }
  }
}

export function assignedScores(active: ActiveCharacter, highestCap = Number.POSITIVE_INFINITY) {
  const scores: Record<string, number> = {};
  for (const key of abilityKeys) {
    scores[key] = baseScore(active.character, key);
  }
  for (const { values, mode } of scoreAssignments(active).filter(({ maxScore = 0 }) => maxScore <= highestCap)) {
    for (const [target, amount] of Object.entries(values)) {
      scores[target] = mode === 'set' ? amount : (scores[target] ?? 10) + amount;
    }
  }
  return scores;
}

export function abilityScores(active: ActiveCharacter) {
  const scores = assignedScores(active);
  for (const grant of valueGrants(active.entries).filter((value) => isAbility(value.target))) {
    applyValue(scores, grant, 10);
  }
  return scores;
}

function overriddenScores(active: ActiveCharacter) {
  const overrides = Object.entries(overridesOf(active.character)).filter(([key]) => isAbility(key));
  return { ...abilityScores(active), ...Object.fromEntries(overrides) };
}

export function prerequisiteValues(active: ActiveCharacter): Record<string, number> {
  return { ...active.character.values, ...overriddenScores(active), level: active.level };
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

function wornArmor(entries: readonly ActiveEntry[], isShield: boolean): ArmorData | undefined {
  return entries
    .filter(({ entry, equipped }) => entry.type === 'armor' && equipped)
    .map(({ entry }) => entry.data as ArmorData)
    .find(({ category }) => (category === 'shield') === isShield);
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

export function isSaveProficient(entries: readonly ActiveEntry[], ability: Ability) {
  return (
    classData(entries).savingThrows.includes(ability) ||
    hasRole(entries, `${systemId}:proficiency:save-${ability}`, 'proficiency')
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
  const spellcastingModifier = values[`${ability}Modifier`]!;
  const attack = values.proficiencyBonus! + spellcastingModifier;
  return { spellcastingModifier, spellSaveDc: 8 + attack, spellAttack: attack };
}

export function sheetForSpell(sheet: CharacterSheet, { sources }: ActiveEntry): CharacterSheet | undefined {
  const ofClass = classData(sheet.entries).spellcastingAbility;
  const picked = sources.map(({ from }) => pickedSpellcastingAbility(sheet.active, from.split('#')[0]));
  const ability = picked
    .map((found) => found ?? ofClass)
    .filter((found) => found !== undefined)
    .filter(isAbility)
    .reduce<Ability | undefined>((best, found) => {
      const isBetter = !best || sheet.values[`${found}Modifier`]! > sheet.values[`${best}Modifier`]!;
      return isBetter ? found : best;
    }, undefined);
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
  const { level } = active;
  const { entries, inventory } = carryInventory(active);
  const data = classData(entries);
  const scores = overriddenScores(active);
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
    values[`save.${key}`] = values[`${key}Modifier`]! + (isSaveProficient(entries, key) ? bonus : 0);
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
    for (const [key, coin] of Object.entries(coins)) {
      values[key] = sum(currencies.filter(({ currency }) => currency === coin).map(({ amount }) => amount));
    }
  }

  const grants = valueGrants(entries).filter((value) => !isAbility(value.target));
  const total = { [hitPointTarget]: hitPointMaximum(active.character, data, values.conModifier!) };
  for (const grant of grants.filter(({ target }) => target === hitPointTarget)) {
    applyValue(total, grant);
  }
  for (const grant of grants.filter(({ target }) => target !== hitPointTarget && !target.startsWith(passivePrefix))) {
    applyValue(values, grant);
  }
  applyOverrides(values, character);
  for (const skill of passiveSkills) {
    values[`${passivePrefix}${skill}`] = 10 + values[`skill.${skill}`]!;
  }
  for (const grant of grants.filter(({ target }) => target.startsWith(passivePrefix))) {
    applyValue(values, grant);
  }
  values['hitDie.sides'] = data.hitDie;
  values['experience.current'] = experienceByLevel[level - 1] ?? 0;
  if (level < experienceByLevel.length) {
    values['experience.next'] = experienceByLevel[level]!;
  }
  applyOverrides(values, character);

  return {
    level,
    values,
    hitPoints: overridesOf(character)[hitPointTarget] ?? total[hitPointTarget]!,
    active,
    entries,
    inventory,
    spellcastingAbility,
    weaponProficiencies: weaponProficiencies(active),
  };
}

const ownedRole = 'owned';

function listedEntries(entries: readonly ActiveEntry[]): DerivedStats['entries'] {
  return entries.flatMap(({ entry, sources }) => {
    const roles = [...new Set(sources.map(({ role }) => role ?? ownedRole))].filter(
      (role) => !isItem(entry) || (role !== ownedRole && role !== 'equipped'),
    );
    if (roles.length === 0) {
      return [];
    }
    const level = entry.type === 'spell' ? (entry.data as { level?: number } | undefined)?.level : undefined;
    return [
      { id: entry.id, ...(roles.join() === ownedRole ? {} : { roles }), ...(level === undefined ? {} : { level }) },
    ];
  });
}

export function deriveStats(character: CharacterDraft, host: HostApiV1): DerivedStats {
  const sheet = buildSheet(character, host);
  return {
    values: sheet.values,
    texts: derivedTexts(sheet),
    resources: resourcesOf(sheet),
    entries: listedEntries(sheet.entries),
    inventory: sheet.inventory,
  };
}
