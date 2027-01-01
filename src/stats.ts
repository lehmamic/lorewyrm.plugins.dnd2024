import {
  coinsFor,
  type CharacterDraft,
  type DerivedStats,
  type Entry,
  type EntryOrigin,
  type HostApiV1,
  type Inventory,
  sum,
  type ValueGrant,
  purchasedRole,
  shopAccount,
} from '@lorewyrm/plugin-api';

import { baseScore } from './ability-methods';
import { distinctClasses } from './class-levels';
import { actionsOf, pickedIn } from './action-rules';
import { actionList } from './actions';
import { carryInventory } from './carried-items';
import { carryingCapacity } from './carrying-capacity';
import { chosenBy } from './chosen-names';
import {
  type ActiveCondition,
  activeConditions,
  applyToD20Values,
  applyToSpeeds,
  conditionGrants,
  conditionsFor,
  d20Reduction,
} from './conditions';
import {
  type ActiveCharacter,
  activeCharacter,
  type ActiveEntry,
  applyValue,
  type ClassData,
  entriesById,
  firstClassData,
  hasRole,
  idsWithRole,
  isCopiedSpell,
  maxScoreOf,
  overridesOf,
  proficiencyBonus,
  proficiencyFactor,
  progressionValues,
  scoreAssignments,
  valueGrants,
} from './character';
import { groupsOf } from './feature-groups';
import { startingExperience } from './higher-start';
import { hitDiceKinds, hitPointMaximum } from './hit-points';
import { isItem } from './inventory';
import {
  applyItemScores,
  applySourced,
  type ItemEffect,
  lentEffects,
  ruleEffects,
  type SourcedGrant,
  spellEffects,
} from './item-effects';
import { lentBy, withLent, withoutUnpairedGrants } from './item-proficiencies';
import { withCommon } from './languages';
import { baseItemOf } from './item-kinds';
import { classOf, originEntryOf, originKindOf, ownerWhere } from './origins';
import { abilityChoiceOf } from './repeated-entries';
import { resourcesOf } from './resources';
import { shopOf } from './shop';
import { groupId, isMoreThanListed, spellGroupOf, spellGroups } from './spell-groups';
import { isSpellSlot, slotsOfSeveralClasses } from './spell-slots';
import { type ServedFocus, servedFocuses } from './spellcasting-focus';
import { classSpellValue, derivedTexts } from './stat-texts';
import {
  type Ability,
  abilityKeys,
  camelCase,
  experienceByLevel,
  isAbility,
  ruleEntryIds,
  skillId,
  skills,
  systemId,
} from './tables';
import {
  abilityChecks,
  type ActiveValueRule,
  activeValueRules,
  advantageSources,
  bonusGrants,
  checkPrefix,
  everyCheck,
  hasHalfProficiency,
  isSpellTarget,
  maximizesHealing,
  selectsSpell,
  speedGrants,
  type SpellBonus,
  spellBonusGrants,
  type SpellTarget,
  spellDamageBonus,
  spellDieSides,
  unhinderedBy,
} from './value-rules';
import {
  type ActiveArmorRule,
  activeArmorRules,
  armorClass,
  type ArmorData,
  grantsWhileWorn,
  speedPenalty,
  type Worn,
  type WornArmor,
  wornArmor,
} from './worn-armor';

export type ClassCaster = { entry: Entry; ability: Ability };

export type SpellCasting = { sheet: CharacterSheet; caster?: Entry; sources: readonly EntryOrigin[] };

export type CharacterSheet = {
  level: number;
  values: Record<string, number>;
  hitPoints: number;
  active: ActiveCharacter;
  entries: ActiveEntry[];
  /** Spells that only a spellbook page gives; left out of values and rules. */
  pages: readonly ActiveEntry[];
  inventory: Inventory;
  worn: WornArmor;
  armorRules: ActiveArmorRule[];
  spellcastingAbility?: Ability;
  casters: ClassCaster[];
  withoutCasterLevels: Entry[];
  /** The id of the class, species, or feat through which a spell is cast. */
  castingThrough?: string;
  castLevel?: number;
  weaponProficiencies: string[];
  valueRules: ActiveValueRule[];
  unpaired: ActiveValueRule[];
  attuned: readonly Entry[];
  focuses: readonly ServedFocus[];
  itemEffects: ItemEffect[];
  checkBonuses: Record<string, number>;
  spellBonuses: Record<string, number>;
  bonusesOfSpells: SpellBonus[];
  spellDamageBonus?: number;
  spellDieSides?: number;
  slotHealing?: { plus: number; level: number };
  maximumHealing?: boolean;
  conditions: ActiveCondition[];
};

const hitPointTarget = 'hitPoints.max';
const passiveSkills = ['perception', 'investigation', 'insight'];
const passivePrefix = 'passive.';
const sensePrefix = 'senses.';
const coins = { platinum: 'pp', gold: 'gp', electrum: 'ep', silver: 'sp', copper: 'cp' };

export function modifier(score: number) {
  return Math.floor((score - 10) / 2);
}

function applyOverrides(values: Record<string, number>, character: CharacterDraft) {
  for (const [key, value] of Object.entries(overridesOf(character))) {
    if (!key.endsWith('.max')) {
      values[key] = value;
    }
  }
}

function baseScores({ character }: ActiveCharacter): Record<string, number> {
  return Object.fromEntries(abilityKeys.map((key) => [key, baseScore(character, key)]));
}

type Assignment = Pick<ReturnType<typeof scoreAssignments>[number], 'values' | 'mode'>;

function applyAssignment(scores: Record<string, number>, { values, mode }: Assignment) {
  for (const [target, amount] of Object.entries(values)) {
    scores[target] = mode === 'set' ? amount : (scores[target] ?? 10) + amount;
  }
}

export function assignedScores(active: ActiveCharacter, highestCap = Number.POSITIVE_INFINITY) {
  const scores = baseScores(active);
  for (const raise of scoreAssignments(active).filter(({ maxScore = 0 }) => maxScore <= highestCap)) {
    applyAssignment(scores, raise);
  }
  return scores;
}

type Scores = Record<string, number>;

export type ScoreChange = {
  found: ActiveEntry;
  choiceKey?: string;
  maximum: number;
  apply: (scores: Scores) => void;
};

const changesOfScores = new WeakMap<ActiveCharacter, ScoreChange[]>();

function raiseUpTo(cap: number, scores: Scores, target: string, amount: number) {
  const score = scores[target] ?? 10;
  scores[target] = score + Math.min(amount, Math.max(0, cap - score));
}

export function scoreChanges(active: ActiveCharacter): readonly ScoreChange[] {
  const known = changesOfScores.get(active);
  if (known) {
    return known;
  }
  const changes = scoreAssignments(active).map((raise): ScoreChange => {
    const { found, key, values, mode, maxScore } = raise;
    return {
      found,
      choiceKey: key,
      maximum: maxScore ?? 0,
      apply: (scores) => {
        if (mode === 'set' || maxScore === undefined) {
          applyAssignment(scores, raise);
          return;
        }
        for (const [target, amount] of Object.entries(values)) {
          raiseUpTo(maxScore, scores, target, amount);
        }
      },
    };
  });
  for (const found of active.entries) {
    if (found.grants.length === 0 || isItem(found.entry)) {
      continue;
    }
    for (const grant of found.grants) {
      if (grant.type === 'value' && isAbility(grant.target)) {
        const cap = maxScoreOf(found.entry) ?? Infinity;
        const isIncrease = (grant.mode ?? 'add') === 'add';
        changes.push({
          found,
          maximum: isIncrease ? cap : 0,
          apply: (scores) =>
            isIncrease ? raiseUpTo(cap, scores, grant.target, grant.amount) : applyValue(scores, grant, 10),
        });
      }
    }
  }
  const lowestMaximumFirst = changes.sort((left, right) =>
    left.maximum === right.maximum ? 0 : left.maximum - right.maximum,
  );
  changesOfScores.set(active, lowestMaximumFirst);
  return lowestMaximumFirst;
}

export function abilityScores(active: ActiveCharacter, changes = scoreChanges(active)): Scores {
  const scores = baseScores(active);
  for (const { apply } of changes) {
    apply(scores);
  }
  return scores;
}

function overriddenScores({ character }: ActiveCharacter) {
  return Object.fromEntries(Object.entries(overridesOf(character)).filter(([key]) => isAbility(key)));
}

export function prerequisiteValues(
  active: ActiveCharacter,
  changes: readonly ScoreChange[] = scoreChanges(active),
): Record<string, number> {
  return {
    ...active.character.values,
    ...abilityScores(active, changes),
    ...overriddenScores(active),
    level: active.level,
    proficiencyBonus: proficiencyBonus(active.level),
  };
}

function weaponProficiencies(active: Pick<ActiveCharacter, 'classByLevel' | 'entries'>): string[] {
  const ofClass = active.classByLevel[0]?.data as ClassData | undefined;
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

export function weaponTags(active: Pick<ActiveCharacter, 'classByLevel' | 'entries'>): string[] {
  return [...new Set(weaponProficiencies(active).flatMap((category) => weaponTagsOf[category] ?? [category]))];
}

export function isSaveProficient(active: ActiveCharacter, entries: readonly ActiveEntry[], ability: Ability) {
  return (
    firstClassData(active).savingThrows.includes(ability) ||
    hasRole(entries, `${systemId}:proficiency:save-${ability}`, 'proficiency')
  );
}

function pickedSpellcastingAbility(active: ActiveCharacter, owner: ActiveEntry): Ability | undefined {
  return pickedIn(abilityChoiceOf(owner.entry), owner, active).find(isAbility);
}

function spellcastingValues(values: Record<string, number>, ability: Ability) {
  const spellcastingModifier = values[`${ability}Modifier`]!;
  const attack = values.proficiencyBonus! + spellcastingModifier;
  return { spellcastingModifier, spellSaveDc: 8 + attack, spellAttack: attack };
}

const typesNamingSheetAbility = ['class', 'subclass', 'feature'];
const typesNamingSpellAbility = [...typesNamingSheetAbility, 'species'];

function namedAbility(entry: Entry, namers: readonly string[]): Ability | undefined {
  if (!namers.includes(entry.type)) {
    return undefined;
  }
  const named = (entry.data as { spellcastingAbility?: string } | undefined)?.spellcastingAbility;
  return named !== undefined && isAbility(named) ? named : undefined;
}

function abilityOfClass(active: ActiveCharacter): Ability | undefined {
  const named = firstClassData(active).spellcastingAbility;
  return named !== undefined && isAbility(named) ? named : undefined;
}

export function skillBonus(factor: number, bonus: number, isHalf: boolean) {
  return factor === 0 && isHalf ? Math.floor(bonus / 2) : bonus * factor;
}

function ownedAbility(source: Pick<EntryOrigin, 'from'>, active: ActiveCharacter): Ability | undefined {
  const abilityOf = (found: ActiveEntry) =>
    pickedSpellcastingAbility(active, found) ?? namedAbility(found.entry, typesNamingSpellAbility);
  const owner = ownerWhere(source, active, (found) => abilityOf(found) !== undefined);
  const isOfFeatOfSpecies =
    owner?.entry.type === 'species' && ownerWhere(source, active, ({ entry }) => entry.type === 'feat') !== undefined;
  return owner && !isOfFeatOfSpecies ? abilityOf(owner) : undefined;
}

function abilityOfClassId(active: ActiveCharacter, classId: string): Ability | undefined {
  const named = (found: ActiveEntry) =>
    found.classId === classId ? namedAbility(found.entry, typesNamingSheetAbility) : undefined;
  const ofClass = entriesById(active.entries).get(classId);
  return (ofClass && named(ofClass)) ?? active.entries.map(named).find((found) => found !== undefined);
}

const abilitiesOfOrigins = new WeakMap<ActiveCharacter, Map<string, Ability | null>>();

export function castingAbilityOf({ from }: Pick<EntryOrigin, 'from'>, active: ActiveCharacter): Ability | undefined {
  let known = abilitiesOfOrigins.get(active);
  if (!known) {
    known = new Map();
    abilitiesOfOrigins.set(active, known);
  }
  const found = known.get(from);
  if (found !== undefined) {
    return found ?? undefined;
  }
  const classId = classOf({ from }, active);
  const ofOwnClass = () => (classId === undefined ? undefined : abilityOfClassId(active, classId));
  const ability = ownedAbility({ from }, active) ?? ofOwnClass() ?? abilityOfClass(active);
  known.set(from, ability ?? null);
  return ability;
}

function classCasters(active: ActiveCharacter): ClassCaster[] {
  return distinctClasses(active.classByLevel).length < 2 ? [] : everyClassCaster(active);
}

function everyClassCaster(active: ActiveCharacter): ClassCaster[] {
  const classes = distinctClasses(active.classByLevel);
  return classes.flatMap((entry) => {
    const ability = abilityOfClassId(active, entry.id) ?? (classes.length === 1 ? abilityOfClass(active) : undefined);
    return ability ? [{ entry, ability }] : [];
  });
}

export function sheetCastingAbility(active: ActiveCharacter, entries = active.entries): Ability | undefined {
  const ofPart = entries.map(({ entry }) => namedAbility(entry, typesNamingSheetAbility)).find((found) => found !== undefined);
  const picked = () => active.entries.map((found) => pickedSpellcastingAbility(active, found)).find(Boolean);
  return abilityOfClass(active) ?? ofPart ?? picked();
}

function withBonuses(values: Record<string, number>, bonuses: Record<string, number>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value + (bonuses[key] ?? 0)]));
}

function sheetWithAbility(sheet: CharacterSheet, abilities: readonly (Ability | undefined)[]): CharacterSheet | undefined {
  const ability = abilities
    .filter((found) => found !== undefined)
    .reduce<Ability | undefined>((best, found) => {
      const isBetter = !best || sheet.values[`${found}Modifier`]! > sheet.values[`${best}Modifier`]!;
      return isBetter ? found : best;
    }, undefined);
  if (ability && sheet.spellcastingAbility !== ability) {
    return { ...sheet, spellcastingAbility: ability, values: valuesWithAbility(sheet, ability) };
  }
  return sheet.spellcastingAbility ? sheet : undefined;
}

type AbilityValues = { spellBonuses: CharacterSheet['spellBonuses']; byAbility: Map<Ability, Record<string, number>> };

const valuesOfAbility = new WeakMap<CharacterSheet['values'], AbilityValues>();

function valuesWithAbility({ values, spellBonuses }: CharacterSheet, ability: Ability): Record<string, number> {
  let known = valuesOfAbility.get(values);
  if (known?.spellBonuses !== spellBonuses) {
    known = { spellBonuses, byAbility: new Map() };
    valuesOfAbility.set(values, known);
  }
  const found = known.byAbility.get(ability);
  if (found) {
    return found;
  }
  const calculated = withBonuses(spellcastingValues(values, ability), spellBonuses);
  const own = Object.entries(calculated).map(([key, value]) => [key, values[`${key}.${ability}`] ?? value]);
  const withAbility = { ...values, ...Object.fromEntries(own) };
  known.byAbility.set(ability, withAbility);
  return withAbility;
}

export function spellValueOf(sheet: CharacterSheet, entryId: string, target: SpellTarget): number | undefined {
  const { active } = sheet;
  const source = { from: entryId };
  const owner = ownerWhere(source, active, ({ entry }) => ['class', 'feat'].includes(entry.type));
  const own = ownedAbility(source, active);
  const caster = everyClassCaster(active).find(
    ({ entry, ability }) => entry.id === owner?.entry.id && (own === undefined || own === ability),
  );
  return caster
    ? classSpellValue(sheet, caster, target)
    : sheetWithAbility(sheet, [castingAbilityOf(source, active)])?.values[target];
}

function sheetWithoutHindrances(sheet: CharacterSheet): CharacterSheet {
  const overrides = overridesOf(sheet.active.character);
  const reduction = d20Reduction(sheet.conditions);
  const isReduced = (key: string) =>
    (key === 'spellAttack' || key.startsWith('spellAttack.')) && overrides[key] === undefined;
  const values = Object.entries(sheet.values).map(([key, value]) => [key, isReduced(key) ? value + reduction : value]);
  return {
    ...sheet,
    conditions: [],
    worn: { ...sheet.worn, armor: undefined },
    values: Object.fromEntries(values),
    spellBonuses: { ...sheet.spellBonuses, spellAttack: sheet.spellBonuses.spellAttack! + reduction },
  };
}

export function sheetForEntry(sheet: CharacterSheet, { entry }: ActiveEntry): CharacterSheet {
  return sheetWithAbility(sheet, [ownedAbility({ from: entry.id }, sheet.active)]) ?? sheet;
}

export function sheetForCompanion(sheet: CharacterSheet, source: ActiveEntry): CharacterSheet {
  const free = sheetWithoutHindrances(sheet);
  const own = sheetForEntry(free, source);
  const spellAttack = spellValueOf(free, source.entry.id, 'spellAttack');
  return spellAttack === undefined ? own : { ...own, values: { ...own.values, spellAttack } };
}

function isOnlyImproved({ from, role }: EntryOrigin, active: ActiveCharacter): boolean {
  return role === undefined && classOf({ from }, active) !== undefined;
}

export function spellCastings(sheet: CharacterSheet, spell: ActiveEntry): SpellCasting[] {
  const { active, casters } = sheet;
  const given = casters.length > 0 ? spell.sources.filter((source) => !isOnlyImproved(source, active)) : [];
  const sources = castSources(given.length > 0 ? { sources: given } : spell);
  const classes = new Set(casters.length > 0 ? sources.flatMap((source) => classOf(source, active) ?? []) : []);
  if (classes.size < 2) {
    const [castingThrough] = classes;
    const own = sheetForSpell({ ...sheet, castingThrough }, spell, sources);
    return own ? [{ sheet: own, sources }] : [];
  }
  const byCaster = new Map<Entry, EntryOrigin[]>();
  for (const source of sources) {
    const classId = classOf(source, active);
    const caster = (classId && active.find(classId)) || (originEntryOf(source, active) ?? casters[0]!.entry);
    byCaster.set(caster, [...(byCaster.get(caster) ?? []), source]);
  }
  return [...byCaster].flatMap(([caster, own]) => {
    const found = sheetForSpell({ ...sheet, castingThrough: caster.id }, { ...spell, sources: own }, own);
    return found ? [{ sheet: found, caster, sources: own }] : [];
  });
}

export function countsForSpell(
  sheet: Pick<CharacterSheet, 'active' | 'spellcastingAbility' | 'castingThrough'>,
  { target, spells, owner }: SpellBonus,
  spell: ActiveEntry,
  source: EntryOrigin,
): boolean {
  const { active, spellcastingAbility } = sheet;
  const ability = castingAbilityOf(source, active) ?? spellcastingAbility;
  const key = ability === spellcastingAbility ? target : `${target}.${ability}`;
  const isSetByHand = overridesOf(active.character)[key] !== undefined;
  return !isSetByHand && selectsSpell(spells, { ...spell, sources: [source] }, owner, sheet);
}

const rollOfTarget: Record<string, string> = { spellSaveDc: 'save', spellAttack: 'attack' };

function castAs(sheet: CharacterSheet, spell: ActiveEntry, source: EntryOrigin) {
  const cast = sheetWithAbility(sheet, [castingAbilityOf(source, sheet.active)]);
  if (!cast) {
    return [];
  }
  const values = { ...cast.values };
  const modifier = values[`${cast.spellcastingAbility!}Modifier`]!;
  let total = modifier;
  for (const bonus of sheet.bonusesOfSpells) {
    if (countsForSpell(sheet, bonus, spell, source)) {
      values[bonus.target] = values[bonus.target]! + bonus.amount;
      total += spell.entry.rolls?.some(({ type }) => type === rollOfTarget[bonus.target]) ? bonus.amount : 0;
    }
  }
  return [{ total, modifier, sheet: { ...cast, values } }];
}

export function castSources({ sources }: Pick<ActiveEntry, 'sources'>): readonly EntryOrigin[] {
  // Why: a spell is cast as it is prepared, and the page in a spellbook only counts when nothing else gives the spell.
  const prepared = sources.filter(({ role }) => role !== 'spellbook');
  return prepared.length > 0 ? prepared : sources;
}

function castSheet(
  sheet: CharacterSheet,
  spell: ActiveEntry,
  sources: readonly EntryOrigin[],
): CharacterSheet | undefined {
  if (sheet.bonusesOfSpells.length === 0) {
    return sheetWithAbility(
      sheet,
      sources.map((source) => castingAbilityOf(source, sheet.active)),
    );
  }
  const [best] = sources
    .flatMap((source) => castAs(sheet, spell, source))
    .sort((left, right) => right.total - left.total || right.modifier - left.modifier);
  return best?.sheet;
}

function sheetForSpell(
  sheet: CharacterSheet,
  spell: ActiveEntry,
  sources: readonly EntryOrigin[],
): CharacterSheet | undefined {
  const own = castSheet(sheet, spell, sources);
  if (!own) {
    return undefined;
  }
  const damageBonus = spellDamageBonus(own, spell);
  const sides = spellDieSides(own, spell);
  const isMaximumHealing = maximizesHealing(own.valueRules, { isSpell: true });
  if (damageBonus === 0 && !sides && !isMaximumHealing) {
    return own;
  }
  return {
    ...own,
    ...(damageBonus !== 0 ? { spellDamageBonus: damageBonus } : {}),
    ...(sides ? { spellDieSides: sides } : {}),
    ...(isMaximumHealing ? { maximumHealing: true } : {}),
  };
}

function rangeRank({ mode = 'add' }: ValueGrant) {
  return mode === 'add' ? 1 : mode === 'max' ? 2 : 0;
}

function inOrder(grants: readonly SourcedGrant[]): SourcedGrant[] {
  const ranges = grants.filter(({ target }) => target.startsWith(sensePrefix));
  const others = grants.filter(({ target }) => !target.startsWith(sensePrefix));
  return [
    ...others.filter(({ mode }) => mode !== 'min'),
    ...others.filter(({ mode }) => mode === 'min'),
    ...ranges.sort((left, right) => rangeRank(left) - rangeRank(right) || left.amount - right.amount),
  ];
}

function isProficiencyBonus({ target }: ValueGrant): boolean {
  return target === 'proficiencyBonus';
}

function armorEffects(
  { formula, raisedByItem }: ReturnType<typeof armorClass>,
  { armor, shield }: WornArmor,
  { find }: ActiveCharacter,
): ItemEffect[] {
  const target = 'armorClass';
  const magic = (worn: Worn | undefined, key: 'baseArmorClass' | 'armorClassBonus'): ItemEffect[] => {
    const base = worn && (baseItemOf(worn.entry, find)?.data as ArmorData | undefined);
    const amount = (base && worn.data[key]! - (base[key] ?? 0)) || 0;
    return worn && amount !== 0 ? [{ target, items: [worn.entry], kind: 'bonus', amount }] : [];
  };
  const ofFormula = formula && isItem(formula.source) ? formula : undefined;
  return [
    ...(ofFormula ? [{ target, items: [ofFormula.source], kind: 'value' as const, amount: ofFormula.value }] : []),
    ...(formula ? [] : magic(armor, 'baseArmorClass')),
    ...(raisedByItem
      ? [{ target, items: [raisedByItem.source], kind: 'bonus' as const, amount: raisedByItem.amount }]
      : []),
    ...(shield?.isTrained ? magic(shield, 'armorClassBonus') : []),
  ];
}

// Why: two classes can have the same column in their tables, and the columns do not add up.
function addProgressionValues(values: Record<string, number>, entries: readonly ActiveEntry[]): Entry[] {
  const columnsByClass = new Map<string | undefined, Record<string, number>>();
  for (const { entry, level, classId } of entries) {
    columnsByClass.set(classId, { ...columnsByClass.get(classId), ...progressionValues(entry, level) });
  }
  const slots = columnsByClass.size > 1 ? slotsOfSeveralClasses(entries) : undefined;
  const highest: Record<string, number> = {};
  for (const columns of columnsByClass.values()) {
    for (const [key, value] of Object.entries(columns)) {
      if (!slots || !isSpellSlot(key)) {
        highest[key] = Math.max(highest[key] ?? value, value);
      }
    }
  }
  Object.assign(values, highest, slots?.values);
  return slots?.withoutCasterLevels ?? [];
}

export function equippedCharacter(active: ActiveCharacter) {
  const { entries: carried, inventory, attuned } = carryInventory(active);
  const { valueRules, unpaired } = activeValueRules(active, carried, attuned);
  const lent = lentBy(valueRules, { ...active, entries: carried });
  const entries = withLent(withoutUnpairedGrants(carried, unpaired), lent, active.level);
  return { entries, inventory, attuned, valueRules, unpaired, lent };
}

function isPage({ sources }: ActiveEntry): boolean {
  return sources.every(isCopiedSpell);
}

export function withPages({ entries, pages }: Pick<CharacterSheet, 'entries' | 'pages'>): readonly ActiveEntry[] {
  return pages.length > 0 ? [...entries, ...pages] : entries;
}

export function buildSheet(character: CharacterDraft, host: HostApiV1, readsPages = true): CharacterSheet {
  const active = activeCharacter(character, host, { readsPages });
  const { level } = active;
  const pages = active.entries.filter(isPage);
  const { entries, inventory, attuned, valueRules, unpaired, lent } = equippedCharacter(
    pages.length > 0 ? { ...active, entries: active.entries.filter((found) => !isPage(found)) } : active,
  );
  const itemEffects: ItemEffect[] = lentEffects(lent);
  const scores = abilityScores(active);
  applyItemScores(scores, entries, valueRules, itemEffects);
  Object.assign(scores, overriddenScores(active));

  const values: Record<string, number> = {};
  for (const key of abilityKeys) {
    values[key] = scores[key]!;
    values[`${key}Modifier`] = modifier(scores[key]!);
  }
  values.proficiencyBonus = proficiencyBonus(level);
  const armorRules = activeArmorRules(active, entries);
  const worn = wornArmor(entries, active.find);
  for (const grant of bonusGrants(valueRules, values).filter(isProficiencyBonus)) {
    applySourced(values, grant, itemEffects);
  }
  const bonus = values.proficiencyBonus;
  const isHalfProficient = hasHalfProficiency(valueRules);
  const armor = armorClass(armorRules, worn, values);
  values.armorClass = armor.value;
  itemEffects.push(...armorEffects(armor, worn, active));
  values.carryingCapacity = carryingCapacity({ active, entries, valueRules, values });
  values.initiative = values.dexModifier! + (entries.some(({ entry }) => entry.id === ruleEntryIds.alert) ? bonus : 0);
  for (const key of abilityKeys) {
    values[`save.${key}`] = values[`${key}Modifier`]! + (isSaveProficient(active, entries, key) ? bonus : 0);
  }
  for (const [slug, ability] of Object.entries(skills)) {
    const factor = proficiencyFactor(entries, skillId(slug));
    values[`skill.${camelCase(slug)}`] = values[`${ability}Modifier`]! + skillBonus(factor, bonus, isHalfProficient);
  }
  const casters = classCasters(active);
  const spellcastingAbility = casters[0]?.ability ?? sheetCastingAbility(active, entries);
  if (spellcastingAbility) {
    Object.assign(values, spellcastingValues(values, spellcastingAbility));
  }
  const otherAbilities = new Set(casters.map(({ ability }) => ability).filter((found) => found !== spellcastingAbility));
  const ofOtherAbilities = [...otherAbilities].map((ability) => ({ ability, own: spellcastingValues(values, ability) }));

  const withoutCasterLevels = addProgressionValues(values, entries);
  const shop = shopOf({ entries, character: active.character });
  if (shop.budget.length > 0) {
    const purse = coinsFor(shop, shopAccount(shop, active.character, active.find).left);
    for (const [key, coin] of Object.entries(coins)) {
      values[key] = purse.find(({ currency }) => currency === coin)?.amount ?? 0;
    }
  }

  const grants = [
    ...grantsWhileWorn({ entries, armorRules, worn }, values).filter(({ target }) => !isAbility(target)),
    ...bonusGrants(valueRules, values).filter((grant) => !isProficiencyBonus(grant)),
  ];
  const total = { [hitPointTarget]: hitPointMaximum(active, values.conModifier!) };
  for (const grant of grants.filter(({ target }) => target === hitPointTarget)) {
    applySourced(total, grant, itemEffects);
  }
  const checkBonuses: Record<string, number> = {};
  const spellBonuses = Object.fromEntries(
    ['spellAttack', 'spellSaveDc'].map((key) => [key, sum(grants.filter(({ target }) => target === key).map(({ amount }) => amount))]),
  );
  const direct = grants.filter(
    ({ target }) =>
      target !== hitPointTarget &&
      !target.startsWith(passivePrefix) &&
      (!isSpellTarget(target) || values[target] !== undefined),
  );
  for (const grant of inOrder(direct)) {
    if (grant.target.startsWith(checkPrefix)) {
      const { group = grant.target } = grant;
      for (const target of grant.target === everyCheck ? abilityChecks : [grant.target]) {
        applySourced(checkBonuses, { ...grant, target, group }, itemEffects);
      }
    } else {
      applySourced(values, grant, itemEffects);
    }
  }
  const penalty = speedPenalty(worn, values.str!);
  if (penalty > 0 && values['speed.walk'] !== undefined) {
    const source = unhinderedBy(valueRules);
    if (source) {
      itemEffects.push({ target: 'speed.walk', items: [source], kind: 'unhindered' });
    } else {
      values['speed.walk'] = Math.max(0, values['speed.walk'] - penalty);
    }
  }
  const overrides = overridesOf(character);
  const conditions = activeConditions(character.play?.conditions ?? {}, active.find, values, overrides);
  for (const grant of conditionGrants(conditions)) {
    applySourced(values, grant, itemEffects);
  }
  applyToSpeeds(values, conditions);
  applyToD20Values(values, conditions);
  const reduction = d20Reduction(conditions);
  applyOverrides(values, character);
  for (const skill of passiveSkills) {
    const key = `skill.${skill}` as const;
    const check = { type: 'check', target: key } as const;
    const isFavored =
      advantageSources(valueRules, key).length > 0 || conditionsFor(conditions, 'advantage', check).length > 0;
    const isHindered = conditionsFor(conditions, 'disadvantage', check).length > 0;
    const unreduced = values[key]! + (overrides[key] === undefined ? reduction : 0);
    values[`${passivePrefix}${skill}`] = 10 + unreduced + (isFavored ? 5 : 0) - (isHindered ? 5 : 0);
  }
  for (const grant of [
    ...grants.filter(({ target }) => target.startsWith(passivePrefix)),
    ...speedGrants(valueRules, values),
  ]) {
    applySourced(values, grant, itemEffects);
  }
  const bonusesOfSpells = spellBonusGrants(valueRules, values);
  itemEffects.push(...ruleEffects(valueRules), ...spellEffects(bonusesOfSpells));
  for (const { sidesKey, sides } of hitDiceKinds(active)) {
    values[sidesKey] = sides;
  }
  values['experience.current'] = experienceByLevel[level - 1] ?? 0;
  if (level < experienceByLevel.length) {
    values['experience.next'] = experienceByLevel[level]!;
  }
  const experience = startingExperience(active.character);
  if (experience !== undefined) {
    values.experience = experience;
  }
  const checkedSpellBonuses = { ...spellBonuses, spellAttack: spellBonuses.spellAttack! - reduction };
  for (const { ability, own } of ofOtherAbilities) {
    for (const [key, value] of Object.entries(withBonuses(own, checkedSpellBonuses))) {
      values[`${key}.${ability}`] = value;
    }
  }
  applyOverrides(values, character);

  return {
    level,
    values,
    hitPoints: overridesOf(character)[hitPointTarget] ?? total[hitPointTarget]!,
    active,
    entries,
    pages,
    inventory,
    worn,
    armorRules,
    spellcastingAbility,
    casters,
    withoutCasterLevels,
    weaponProficiencies: weaponProficiencies({ ...active, entries }),
    valueRules,
    unpaired,
    attuned,
    focuses: servedFocuses({ entries, inventory, attuned }),
    itemEffects,
    checkBonuses: Object.fromEntries(abilityChecks.map((target) => [target, (checkBonuses[target] ?? 0) - reduction])),
    spellBonuses: checkedSpellBonuses,
    bonusesOfSpells,
    conditions,
  };
}

const ownedRole = 'owned';
// Why: the text `classLevels` names several classes with their levels, so their entries need no line of their own.
const leveledRole = 'leveled';
const focusRole = 'spellcasting-focus';

export type ListedEntry = NonNullable<DerivedStats['entries']>[number];

function isGivenByLink(id: string, from: string, { entries, linkedKeys }: ActiveCharacter): boolean {
  if (from.includes('#')) {
    return linkedKeys.has(from);
  }
  const owner = entriesById(entries).get(from);
  const linked = owner?.choices.filter(({ key }) => linkedKeys.has(key)) ?? [];
  if (!owner || linked.length === 0) {
    return false;
  }
  const grants = linked.flatMap(({ choice }) =>
    choice.type === 'pick' ? (choice.options ?? []).flatMap((option) => option.grants ?? []) : [],
  );
  return owner.grants.every((grant) => grant.type !== 'entry' || grant.entry !== id || grants.includes(grant));
}

// Why: the app reads the origin from the stored picks, and a linked choice has none.
function originRoles(spell: ActiveEntry, active: ActiveCharacter): string[] {
  const { entry } = spell;
  if (entry.type !== 'spell' || !isMoreThanListed(spell)) {
    return [];
  }
  // Why: a page of the spell book says nothing about where the spell is from.
  const sources = spell.sources.filter((source) => !isCopiedSpell(source));
  if (!sources.every(({ from }) => isGivenByLink(entry.id, from, active))) {
    return [];
  }
  const kinds = sources.flatMap((source) => originKindOf(source, active) ?? []);
  return [...new Set(kinds)].map((kind) => `from-${kind}`);
}

function isUnlistedFeature({ description, data }: Entry): boolean {
  return !description || data?.prerequisiteOnly === true;
}

function listedEntries(sheet: CharacterSheet, placeOf: ReturnType<typeof groupsOf>['placeOf']): ListedEntry[] {
  const { active: character } = sheet;
  const listed: { found: ListedEntry; order: number }[] = [];
  for (const active of withPages(sheet)) {
    if (active.page && isPage(active)) {
      const { id, level } = active.page;
      listed.push({ found: { id, roles: ['spellbook'], level, group: groupId(level) }, order: 0 });
      continue;
    }
    const { entry, sources, classId } = active;
    const isOfItem = isItem(entry);
    const roles: string[] = [];
    for (const { role } of sources) {
      const shown = classId === entry.id ? leveledRole : (role ?? ownedRole);
      const isHidden = isOfItem && (shown === ownedRole || shown === 'equipped' || shown === purchasedRole);
      if (!isHidden && !roles.includes(shown)) {
        roles.push(shown);
      }
    }
    if (roles.length === 0 || (entry.type === 'feature' && isUnlistedFeature(entry))) {
      continue;
    }
    const spellLevel = entry.type === 'spell' ? (entry.data as { level?: number } | undefined)?.level : undefined;
    const place = placeOf(active);
    const group = place?.group ?? spellGroupOf(entry);
    const found: ListedEntry = { id: entry.id };
    if (roles.length !== 1 || roles[0] !== ownedRole) {
      const origins = originRoles(active, character);
      found.roles = origins.length > 0 ? [...origins, ...roles] : roles;
    }
    if (spellLevel !== undefined) {
      found.level = spellLevel;
    }
    if (group) {
      found.group = group;
    }
    const { chosen } = actionsOf(entry);
    const note = chosen.length > 0 ? chosenBy([{ source: active, chosen }], sheet)?.note : undefined;
    listed.push({ found: note === undefined ? found : { ...found, note }, order: place?.level ?? 0 });
  }
  return listed.sort((left, right) => left.order - right.order).map(({ found }) => found);
}

function withFocusRule(listed: ListedEntry[], sheet: CharacterSheet): ListedEntry[] {
  const id = ruleEntryIds.spellcastingFocus;
  return sheet.focuses.length > 0 ? [...listed, { id, roles: [focusRole] }] : listed;
}

export function shownValues(sheet: CharacterSheet): Record<string, number> {
  const { spellcastingAbility, values } = sheet;
  const casters = sheet.casters.length > 0 ? sheet.casters : everyClassCaster(sheet.active);
  const shown = { ...values };
  for (const ability of new Set(casters.map((caster) => caster.ability))) {
    const classes = casters.filter((caster) => caster.ability === ability);
    for (const target of ['spellSaveDc', 'spellAttack'] as const) {
      const key = ability === spellcastingAbility ? target : `${target}.${ability}`;
      if (shown[key] !== undefined) {
        shown[key] = Math.min(...classes.map((caster) => classSpellValue(sheet, caster, target)!));
      }
    }
  }
  return shown;
}

export function deriveStats(character: CharacterDraft, host: HostApiV1): DerivedStats {
  const sheet = buildSheet(character, host, false);
  const resources = resourcesOf(sheet);
  const { groups: ofFeatures, placeOf } = groupsOf(sheet, host);
  const groups = [...ofFeatures, ...spellGroups(sheet, resources)];
  return {
    values: shownValues(sheet),
    texts: derivedTexts(sheet, host),
    resources,
    actions: actionList(sheet, resources),
    entries: withFocusRule(withCommon(listedEntries(sheet, placeOf), sheet.active), sheet),
    ...(groups.length > 0 ? { groups } : {}),
    inventory: sheet.inventory,
  };
}
