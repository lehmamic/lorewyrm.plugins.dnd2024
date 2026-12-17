import type { CharacterDraft, DerivedStats, HostApiV1 } from '@dm-tool/system-api';

import {
  applyValue,
  characterEntries,
  characterLevel,
  type ClassData,
  classData,
  collectGrants,
  type Grants,
  type OwnedEntry,
  proficiencyBonus,
  proficiencyFactor,
  progressionValues,
} from './character';
import { type Ability, abilityKeys, isAbility, skills, systemId } from './tables';

type ArmorData = {
  category: 'light' | 'medium' | 'heavy' | 'shield';
  baseArmorClass?: number;
  armorClassBonus?: number;
};

export type CharacterSheet = {
  level: number;
  values: Record<string, number>;
  hitPoints: number;
  grants: Grants;
  entries: OwnedEntry[];
  spellcastingAbility?: Ability;
  weaponProficiencies: string[];
};

export function modifier(score: number) {
  return Math.floor((score - 10) / 2);
}

export function skillId(slug: string) {
  return `${systemId}:skill:${slug}`;
}

export function camelCase(slug: string) {
  return slug.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

function abilityScores(character: CharacterDraft, grants: Grants) {
  const scores: Record<string, number> = {};
  for (const key of abilityKeys) {
    scores[key] = character.values[key] ?? 10;
  }
  for (const assignment of grants.assignments) {
    for (const [target, amount] of Object.entries(assignment.values)) {
      scores[target] = assignment.mode === 'set' ? amount : (scores[target] ?? 10) + amount;
    }
  }
  for (const grant of grants.values.filter((value) => isAbility(value.target))) {
    applyValue(scores, grant, 10);
  }
  return scores;
}

function hitPoints(level: number, data: ClassData, conModifier: number) {
  let total = Math.max(1, data.hitDie + conModifier);
  for (let current = 2; current <= level; current++) {
    total += Math.max(1, data.hitDie / 2 + 1 + conModifier);
  }
  return total;
}

function armorClass(entries: OwnedEntry[], dexModifier: number) {
  const equipped = entries
    .filter(({ owned, entry }) => owned.as === 'equipped' && entry.type === 'armor')
    .map(({ entry }) => entry.data as ArmorData);
  const armor = equipped.find((data) => data.category !== 'shield');
  let value = 10 + dexModifier;
  if (armor?.category === 'light') {
    value = armor.baseArmorClass! + dexModifier;
  } else if (armor?.category === 'medium') {
    value = armor.baseArmorClass! + Math.min(dexModifier, 2);
  } else if (armor?.category === 'heavy') {
    value = armor.baseArmorClass!;
  }
  for (const shield of equipped.filter((data) => data.category === 'shield')) {
    value += shield.armorClassBonus ?? 0;
  }
  return value;
}

export function buildSheet(character: CharacterDraft, host: HostApiV1): CharacterSheet {
  const level = characterLevel(character);
  const entries = characterEntries(character, host);
  const data = classData(entries);
  const grants = collectGrants(character, entries);
  const scores = abilityScores(character, grants);
  const bonus = proficiencyBonus(level);

  const values: Record<string, number> = {};
  for (const key of abilityKeys) {
    values[key] = scores[key]!;
    values[`${key}Modifier`] = modifier(scores[key]!);
  }
  values.proficiencyBonus = bonus;
  values.armorClass = armorClass(entries, values.dexModifier!);
  values.initiative = values.dexModifier!;
  for (const key of abilityKeys) {
    values[`save.${key}`] = values[`${key}Modifier`]! + (data.savingThrows.includes(key) ? bonus : 0);
  }
  for (const [slug, ability] of Object.entries(skills)) {
    values[`skill.${camelCase(slug)}`] =
      values[`${ability}Modifier`]! + bonus * proficiencyFactor(grants.roles.get(skillId(slug)));
  }
  const spellcastingAbility =
    data.spellcastingAbility && isAbility(data.spellcastingAbility) ? data.spellcastingAbility : undefined;
  if (spellcastingAbility) {
    values.spellSaveDc = 8 + bonus + values[`${spellcastingAbility}Modifier`]!;
    values.spellAttack = bonus + values[`${spellcastingAbility}Modifier`]!;
  }

  for (const { entry } of entries) {
    Object.assign(values, progressionValues(entry, level));
  }
  const derivedGrants = grants.values.filter((value) => !isAbility(value.target));
  for (const grant of derivedGrants.filter((value) => value.target !== 'passive.perception')) {
    applyValue(values, grant);
  }
  values['passive.perception'] = 10 + values['skill.perception']!;
  for (const grant of derivedGrants.filter((value) => value.target === 'passive.perception')) {
    applyValue(values, grant);
  }

  return {
    level,
    values,
    hitPoints: hitPoints(level, data, values.conModifier!),
    grants,
    entries,
    spellcastingAbility,
    weaponProficiencies: data.weaponProficiencies ?? [],
  };
}

export function deriveStats(character: CharacterDraft, host: HostApiV1): DerivedStats {
  const sheet = buildSheet(character, host);
  return { values: sheet.values, resources: { hitPoints: { max: sheet.hitPoints } } };
}
