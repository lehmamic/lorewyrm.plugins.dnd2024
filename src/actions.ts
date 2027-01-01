import type { DerivedStats, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { actionDamageRolls, actionId, damageKey, shownEntry } from './action-damage';
import {
  type ActionGroupId,
  type ActionRule,
  type Charges,
  generalActions,
  type Maximum,
  maximumAmount,
  type OfferedAction,
  offeredActions,
} from './action-rules';
import { actionSaves } from './action-saves';
import type { WornCondition } from './armor-rules';
import { armorTexts, conditionText, diceText, withinLimit } from './armor-texts';
import type { ActiveEntry } from './character';
import { type Chosen, chosenBy } from './chosen-names';
import {
  availableRolls,
  type EntryRolls,
  rollsWithoutPages,
  idOfCaster,
  initiativeDieRolls,
  slugOf,
  uniqueId,
} from './entry-rolls';
import { baseWithProperty } from './expressions';
import { type ExtraAttack, extraAttacks } from './extra-attacks';
import { isInUse, isItem } from './inventory';
import { baseWeaponId, isWeapon } from './item-kinds';
import { magicAmmunition } from './magic-ammunition';
import { optionTexts } from './option-texts';
import { spellRange, unarmedRange, weaponRange } from './ranges';
import { isShownElsewhere, type Resources, type ResourceSource, resourceSources } from './resources';
import { isMoreThanListed } from './spell-groups';
import { statblockTexts } from './statblock-texts';
import { type CharacterSheet, type SpellCasting, spellCastings } from './stats';
import { ruleEntryIds, systemId } from './tables';
import { hasOwnStrikeRoll, isBonusStrikeAvailable, unarmedRollIds } from './unarmed-strike';
import { unarmedRule, weaponRules } from './value-rules';
import { usedMastery } from './weapon-masteries';
import { type WeaponAttackRoll, weaponAttacks } from './weapon-attacks';
import { propertyNames } from './weapon-notes';
import { unmetConditions } from './worn-armor';

type Action = NonNullable<DerivedStats['actions']>[number];

type Listed = { action: Action; rank: number; spellLevel?: number; caster?: Entry; castBy?: CastBy };

type Casting = Listed & { castBy: CastBy };

type CastBy = {
  spell: string;
  resource?: string;
  charges?: LocalizedText;
  text: LocalizedText;
  through?: string;
};

type Counters = { resources: Resources; sources: ReadonlyMap<string, ResourceSource> };

type SpellData = { level?: number; castingTime?: unknown };

const ranks = { weapon: 0, unarmed: 1, own: 2, spell: 3, general: 4 } as const;

const actionLimit = 100;
const rollLimit = 20;
const markLimit = 20;
const labelLimit = 300;
const descriptionLimit = 1000;

const castingGroups: readonly (readonly [start: string, group: ActionGroupId])[] = [
  ['Bonus Action', 'bonus-action'],
  ['Reaction', 'reaction'],
  ['Action', 'action'],
];

function inBoth(text: (locale: 'en' | 'de') => string): LocalizedText {
  return { en: withinLimit(text('en'), labelLimit), de: withinLimit(text('de'), labelLimit) };
}

function unavailable(conditions: readonly WornCondition[]): LocalizedText {
  return inBoth((locale) => {
    const reasons = [...new Set(conditions.map((condition) => conditionText(condition, locale)))];
    return `${armorTexts(locale).unavailable}: ${reasons.join(', ')}`;
  });
}

type Owner = { sheet: CharacterSheet; active: ActiveEntry };

function strikeRoll(rule: ActionRule, owner: Owner | undefined): string | undefined {
  const { strike } = rule;
  if (strike === 'save') {
    return unarmedRollIds.save;
  }
  if (strike === 'attack') {
    const isOwn = owner && hasOwnStrikeRoll(owner.sheet, owner.active, rule);
    return isOwn ? unarmedRollIds.bonusAttack : unarmedRollIds.attack;
  }
  return undefined;
}

function strikeRolls(rules: readonly ActionRule[], owner?: Owner): string[] {
  return rules.flatMap((rule) => strikeRoll(rule, owner) ?? []);
}

type Joined<T> = { found: T; parts: readonly ActionRule[] };

function withParts<T extends { rule: ActionRule }>(listed: readonly T[], ownerOf: (found: T) => Entry): Joined<T>[] {
  const partsOf = new Map<T, ActionRule[]>();
  const joined = new Set<T>();
  for (const part of listed.filter((found) => found.rule.partOf)) {
    const target = listed.find(
      (found) => found.rule.id === part.rule.partOf && !found.rule.partOf && ownerOf(found).id === ownerOf(part).id,
    );
    if (target) {
      partsOf.set(target, [...(partsOf.get(target) ?? []), part.rule]);
      joined.add(part);
    }
  }
  return listed.filter((found) => !joined.has(found)).map((found) => ({ found, parts: partsOf.get(found) ?? [] }));
}

type ChosenOf = (rule: ActionRule) => Chosen | undefined;

function marksOf(entry: Entry, parts: readonly ActionRule[], chosenOf: ChosenOf): NonNullable<Action['marks']> {
  const marks = parts.map((part) => ({
    label: part.label ?? entry.name,
    description: withChosen(part.text, chosenOf(part)),
  }));
  return marks
    .filter((mark, index) => marks.findIndex(({ label }) => label.en === mark.label.en) === index)
    .slice(0, markLimit);
}

function conditionOf({ condition }: ActionRule, spellLevel = 0): LocalizedText | undefined {
  if (!condition || spellLevel === 0) {
    return condition;
  }
  return inBoth((locale) => `${optionTexts(locale).spellLevel(spellLevel)}: ${condition[locale] ?? condition.en}`);
}

function companionNumbers(
  sheet: CharacterSheet,
  source: ActiveEntry,
  { companion }: ActionRule,
): LocalizedText | undefined {
  if (!companion) {
    return undefined;
  }
  const { armorClass, hitPoints, proficiencyBonus } = companion;
  const amountOf = (max: Maximum) => maximumAmount(max, source, sheet, Number.NEGATIVE_INFINITY);
  const numbers = [
    ...(armorClass ? [{ name: 'armorClass' as const, amount: `${amountOf(armorClass)}` }] : []),
    ...(hitPoints ? [{ name: 'hitPoints' as const, amount: `${amountOf(hitPoints)}` }] : []),
    ...(proficiencyBonus ? [{ name: 'proficiencyBonus' as const, amount: `+${sheet.values.proficiencyBonus}` }] : []),
  ];
  return numbers.length > 0
    ? inBoth((locale) => numbers.map(({ name, amount }) => `${statblockTexts(locale)[name]} ${amount}`).join(', '))
    : undefined;
}

function numbered(label: LocalizedText, copy: number | undefined): LocalizedText {
  return copy === undefined ? label : inBoth((locale) => `${label[locale] ?? label.en} (${copy})`);
}

function regainsText(resource: string, { resources, sources }: Counters): LocalizedText | undefined {
  return resources[resource]?.recharge ? undefined : sources.get(resource)?.regains;
}

function chargesText({ min, max }: Charges): LocalizedText {
  return inBoth((locale) => optionTexts(locale).charges(min, max));
}

function joinedProperties(...parts: readonly (LocalizedText | undefined)[]): LocalizedText | undefined {
  const [first, ...more] = parts.filter((part) => part !== undefined);
  return first && more.length > 0
    ? inBoth((locale) => [first, ...more].map((part) => part[locale] ?? part.en).join(' · '))
    : first;
}

function withChosen(text: LocalizedText, chosen: Chosen | undefined, regains?: LocalizedText): LocalizedText {
  const end = chosen && regains ? joinedText(chosen.text, regains) : (chosen?.text ?? regains);
  return end ? joinedText(text, end) : text;
}

function withChosenMarks(
  marks: NonNullable<Action['marks']>,
  chosen: readonly (Chosen | undefined)[],
): NonNullable<Action['marks']> {
  const entries = new Map(chosen.flatMap((found) => found?.entries ?? []).map((entry) => [entry.id, entry]));
  const linked = [...entries.values()].map(({ id, name }) => ({ label: name, entry: id }));
  return [...marks, ...linked].slice(0, markLimit);
}

type RuleAction = {
  sheet: CharacterSheet;
  entry: Entry;
  rule: ActionRule;
  parts: readonly ActionRule[];
  counters: Counters;
  rolls: readonly string[];
  unmet: readonly WornCondition[];
  spellLevel?: number;
  numbers?: LocalizedText;
  weaponProperties?: LocalizedText;
  copy?: number;
  chosenOf?: ChosenOf;
};

function spending({ resource, charges }: ActionRule, counters: Counters) {
  if (!resource || !counters.resources[resource]) {
    return {};
  }
  return { resource, charges: charges && chargesText(charges), regains: regainsText(resource, counters) };
}

function ruleAction(given: RuleAction): Action {
  const { sheet, entry, rule, parts, counters, rolls, unmet, spellLevel, weaponProperties, numbers, copy } = given;
  const { chosenOf = () => undefined } = given;
  const { group, text } = rule;
  const { resource, charges, regains } = spending(rule, counters);
  const shown = [...new Set(rolls)].slice(0, rollLimit);
  const isStrike = [rule, ...parts].some(({ strike }) => strike !== undefined);
  const strike = isStrike ? unarmedRule(sheet.valueRules)?.source.entry : undefined;
  const own = [...marksOf(entry, parts, chosenOf), ...(strike ? [{ label: strike.name, entry: strike.id }] : [])];
  const marks = withChosenMarks(own.slice(-markLimit), [rule, ...parts].map(chosenOf));
  const properties = joinedProperties(
    numbers,
    ...(unmet.length > 0 ? [unavailable(unmet)] : [charges, conditionOf(rule, spellLevel) ?? weaponProperties]),
  );
  return {
    id: actionId(entry.id, rule.id),
    label: numbered(rule.label ?? entry.name, copy),
    ...(group ? { group } : {}),
    ...(isStrike ? { range: unarmedRange(sheet) } : {}),
    ...(properties ? { properties } : {}),
    ...(marks.length > 0 ? { marks } : {}),
    description: withChosen(text, chosenOf(rule), regains),
    ...(shown.length > 0 ? { rolls: shown } : {}),
    ...(resource ? { resource } : {}),
    entry: shownEntry(entry.id, rule, sheet),
  };
}

function withCaster(listed: Listed, caster: Entry | undefined): Listed {
  if (!caster) {
    return listed;
  }
  const { action } = listed;
  const nameIn = (locale: 'en' | 'de', { [locale]: name, en }: LocalizedText) => name ?? en;
  const label = inBoth((locale) => `${nameIn(locale, action.label)} (${nameIn(locale, caster.name)})`);
  return { ...listed, caster, action: { ...action, id: idOfCaster(action.id, caster), label } };
}

function entryAction({ entry }: ActiveEntry, rolls: EntryRolls['rolls'], group?: ActionGroupId): Action {
  return {
    id: slugOf(entry.id),
    label: entry.name,
    ...(group ? { group } : {}),
    rolls: rolls.map(({ id }) => id).slice(0, rollLimit),
    entry: entry.id,
  };
}

function weaponAction(sheet: CharacterSheet, { active, rolls }: EntryRolls, isExtraAttack = false): Listed {
  const mastery = usedMastery(active, sheet.entries);
  const weapon = baseWeaponId(active.entry) ?? active.entry.id;
  const hasOwnAmmunition = active.entry.rolls?.some(({ data }) => data?.ownAmmunition === true);
  const ammunition = hasOwnAmmunition ? undefined : magicAmmunition(sheet, weapon)?.entry;
  const isTwoHanded = !isExtraAttack || baseWithProperty(sheet, active.entry, 'two-handed') !== undefined;
  // Why: a smallest damage die needs both hands, and the extra attack holds a Versatile weapon in one.
  const helpers = weaponRules(sheet, weapon)
    .filter(({ rule }) => isTwoHanded || !rule.minimumDie)
    .map(({ source }) => source.entry);
  const explained = mastery ? sheet.active.find(`${systemId}:rule:weapon-mastery-${mastery}`) : null;
  const isFocus = sheet.focuses.some(({ item }) => item.id === active.entry.id);
  const focus = isFocus ? sheet.active.find(ruleEntryIds.spellcastingFocus) : null;
  const marked = [explained, ammunition, ...helpers, focus].filter((entry) => !!entry).slice(0, markLimit);
  const range = weaponRange(sheet, active.entry);
  const action: Action = {
    ...entryAction(active, rolls, 'action'),
    ...(range ? { range } : {}),
    properties: propertyNames(active.entry, explained ? undefined : mastery),
    ...(marked.length > 0 ? { marks: marked.map(({ name, id }) => ({ label: name, entry: id })) } : {}),
  };
  return { action, rank: ranks.weapon };
}

function extraAttackAction(sheet: CharacterSheet, extra: ExtraAttack): Listed {
  const { id, active, rolls, group, label, condition, description, modifierSource } = extra;
  const others = availableRolls(active, sheet).filter(({ roll, namedBy }) => roll.type !== 'attack' && !namedBy);
  const ofWeapon = weaponAction(sheet, { active, sheet, rolls: [] }, true).action;
  const marks = [
    ...(modifierSource ? [{ label: modifierSource.name, entry: modifierSource.id }] : []),
    ...(ofWeapon.marks ?? []),
  ].slice(0, markLimit);
  const action: Action = {
    ...ofWeapon,
    id,
    label: inBoth((locale) => label[locale] ?? label.en),
    group,
    properties: condition,
    ...(marks.length > 0 ? { marks } : {}),
    description,
    rolls: [...rolls.map((roll) => roll.id), ...others.map((roll) => roll.id)].slice(
      0,
      rollLimit,
    ),
  };
  return { action, rank: ranks.weapon };
}

function isAttackSpell({ entry }: ActiveEntry): boolean {
  const types = (entry.rolls ?? []).map(({ type }) => type);
  return types.includes('attack') || (types.includes('save') && types.includes('damage'));
}

function spellData({ entry }: ActiveEntry): SpellData {
  return (entry.data ?? {}) as SpellData;
}

function spellAction({ active, sheet, caster, rolls }: EntryRolls): Listed {
  const { level = 0, castingTime } = spellData(active);
  const group =
    typeof castingTime === 'string' ? castingGroups.find(([start]) => castingTime.startsWith(start))?.[1] : undefined;
  const range = spellRange(sheet, active);
  const action = { ...entryAction(active, rolls, group), ...(range ? { range } : {}) };
  return withCaster({ action, rank: ranks.spell, spellLevel: level }, caster);
}

type OwnAction = {
  sheet: CharacterSheet;
  counters: Counters;
  joined: Joined<OfferedAction>;
  ofEntry: readonly string[];
  damage: ReturnType<typeof actionDamageRolls>;
  saves: ReturnType<typeof actionSaves>;
  attacks: ReadonlyMap<string, readonly WeaponAttackRoll[]>;
  unmarked: readonly string[];
  casting?: SpellCasting;
  copy?: number;
};

function weaponRanges(sheet: CharacterSheet, attacks: readonly WeaponAttackRoll[]): LocalizedText | undefined {
  const ranges = attacks.map(({ weapon }) => weaponRange(sheet, weapon.entry)).filter((range) => range !== undefined);
  if (ranges.length === 0) {
    return undefined;
  }
  return inBoth((locale) => {
    const or = ` ${optionTexts(locale).or} `;
    return [...new Set(ranges.flatMap((range) => (range[locale] ?? range.en).split(or)))].join(or);
  });
}

function ownAction(given: OwnAction): Listed {
  const { sheet, counters, joined, ofEntry, damage, saves, attacks, unmarked, casting, copy } = given;
  const { found, parts } = joined;
  const { active, rule } = found;
  const { entry } = active;
  const owner = { sheet, active };
  const ofStrike = strikeRolls([rule], owner);
  const caster = casting?.caster;
  const withWeapons = [rule, ...parts]
    .flatMap((part) => attacks.get(damageKey({ active, rule: part })) ?? [])
    .filter((attack) => attack.caster === caster);
  const marked = [...ofStrike, ...withWeapons.map(({ roll }) => roll.id), ...ofEntry, ...strikeRolls(parts, owner)];
  const keys = [rule, ...parts].map((part) => damageKey({ active, rule: part }));
  const ofSaves = keys.flatMap((key) => saves.get(key)?.id ?? []);
  const ofDamage = keys.flatMap((key) => (damage.get(key) ?? []).map(({ roll }) => roll.id));
  const isMarkedOnRoll = marked.length > 0 && !marked.some((id) => unmarked.includes(id));
  const blocking = isItem(entry) || rule.anyArmor ? [] : unmetConditions(sheet, active, rule.option);
  // Why: the own rolls of an entry carry only its rules without an option.
  const carried = ofStrike.includes(unarmedRollIds.bonusAttack) ? blocking : unmetConditions(sheet, active);
  const unmet = isMarkedOnRoll ? blocking.filter((condition) => !carried.includes(condition)) : blocking;
  const isSpell = entry.type === 'spell';
  const weapon = withWeapons.length === 1 ? withWeapons[0]!.weapon : undefined;
  const spellLevel = isSpell ? (spellData(active).level ?? 0) : undefined;
  const range = isSpell ? spellRange(casting?.sheet ?? sheet, active) : weaponRanges(sheet, withWeapons);
  const rolls = [...marked, ...ofSaves, ...ofDamage];
  const weaponProperties = weapon && propertyNames(weapon.entry, usedMastery(weapon, sheet.entries));
  const action = ruleAction({
    sheet,
    entry,
    rule,
    parts,
    counters,
    rolls,
    unmet,
    spellLevel,
    weaponProperties,
    numbers: companionNumbers(sheet, active, rule),
    copy,
    chosenOf: ({ chosen = [] }) => chosenBy([{ source: active, chosen }], sheet),
  });
  const listed: Listed = {
    action: { ...action, ...(range ? { range } : {}) },
    ...(isSpell ? { rank: ranks.spell, spellLevel } : { rank: ranks.own }),
    ...(rule.spell && copy === undefined
      ? {
          castBy: {
            spell: rule.spell,
            resource: rule.resource,
            charges: spending(rule, counters).charges,
            text: action.description ?? rule.text,
            through: active.classId ?? entry.id,
          },
        }
      : {}),
  };
  return withCaster(listed, caster);
}

function joinedText(shortened: LocalizedText | undefined, whole: LocalizedText): LocalizedText {
  if (!shortened) {
    return whole;
  }
  const locales = Object.keys({ ...shortened, ...whole });
  return Object.fromEntries(
    locales.map((locale) => {
      const end = whole[locale] ?? whole.en;
      const start = withinLimit(shortened[locale] ?? shortened.en, Math.max(0, descriptionLimit - end.length - 1));
      return [locale, withinLimit(`${start} ${end}`, descriptionLimit)];
    }),
  ) as LocalizedText;
}

function isCasting(row: Listed): row is Casting {
  return row.castBy !== undefined;
}

function withCasting(row: Listed, { action, castBy }: Casting, { resources }: Counters): Listed {
  const { resource, charges, text } = castBy;
  const properties = joinedProperties(charges, row.action.properties);
  const rolls = [...new Set([...(row.action.rolls ?? []), ...(action.rolls ?? [])])].slice(0, rollLimit);
  return {
    ...row,
    action: {
      ...row.action,
      ...(properties ? { properties } : {}),
      description: joinedText(row.action.description, text),
      ...(rolls.length > 0 ? { rolls } : {}),
      ...(resource && resources[resource] ? { resource } : {}),
    },
  };
}

function mergedIntoSpells(listed: readonly Listed[], counters: Counters): Listed[] {
  const merged = [...listed];
  for (const casting of listed.filter(isCasting)) {
    const { spell, resource, through } = casting.castBy;
    const fits = (row: Listed) =>
      row !== casting &&
      row.rank === ranks.spell &&
      row.action.entry === spell &&
      (!resource || (row.action.resource ?? resource) === resource);
    const ofCaster = merged.findIndex((row) => row.caster?.id === through && fits(row));
    const at = ofCaster >= 0 ? ofCaster : merged.findIndex(fits);
    if (at >= 0) {
      merged[at] = withCasting(merged[at]!, casting, counters);
      merged.splice(merged.indexOf(casting), 1);
    }
  }
  return merged;
}

function copiesOf({ found, parts }: Joined<OfferedAction>): { joined: Joined<OfferedAction>; copy?: number }[] {
  const { copies, rule } = found;
  return copies.length > 0
    ? copies.map(({ copy, resource }) => ({ joined: { found: { ...found, rule: { ...rule, resource } }, parts }, copy }))
    : [{ joined: { found, parts } }];
}

function joinedLevels(rolled: readonly EntryRolls[]): EntryRolls[] {
  const joined: EntryRolls[] = [];
  for (const found of rolled) {
    const before = joined.at(-1);
    if (before?.active === found.active && before.caster === found.caster) {
      joined[joined.length - 1] = { ...before, rolls: [...before.rolls, ...found.rolls] };
    } else {
      joined.push(found);
    }
  }
  return joined;
}

function entryActions(sheet: CharacterSheet, counters: Counters): Listed[] {
  const rolled = joinedLevels(rollsWithoutPages(sheet));
  const rolledBy = new Map(rolled.map((found) => [`${found.active.entry.id} ${found.caster?.id}`, found]));
  const offered = offeredActions(sheet);
  const damage = actionDamageRolls(sheet);
  const saves = actionSaves(sheet);
  const attacks = weaponAttacks(sheet);
  const withRules = new Set<string>();
  const unmarked: string[] = [
    unarmedRollIds.save,
    ...(isBonusStrikeAvailable(sheet) ? [unarmedRollIds.bonusAttack] : []),
  ];
  const own = withParts(offered, ({ active }) => active.entry).flatMap((joined): Listed[] => {
    const { entry } = joined.found.active;
    const isFirst = !withRules.has(entry.id);
    withRules.add(entry.id);
    const rules = [joined.found.rule, ...joined.parts].map(({ id }) => id);
    const listedFor = (casting?: SpellCasting): Listed[] => {
      const ofEntry = (rolledBy.get(`${entry.id} ${casting?.caster?.id}`)?.rolls ?? [])
        .filter(({ namedBy }) => namedBy?.some(({ id }) => rules.includes(id)) ?? (isFirst && !isWeapon(entry)))
        .map(({ id }) => id);
      const shared = { sheet, counters, ofEntry, damage, saves, attacks, unmarked, casting };
      return copiesOf(joined).map((ofCopy) => ownAction({ ...shared, ...ofCopy }));
    };
    const castings = entry.type === 'spell' ? spellCastings(sheet, joined.found.active) : [];
    return castings.length > 0 ? castings.flatMap(listedFor) : listedFor();
  });
  const others = rolled.flatMap((found): Listed[] => {
    if (!isInUse(found.active)) {
      return [];
    }
    const { type, id } = found.active.entry;
    if (isWeapon(found.active.entry)) {
      const unnamed = found.rolls.filter(({ namedBy }) => !namedBy);
      return [weaponAction(sheet, { ...found, rolls: unnamed })];
    }
    if (withRules.has(id)) {
      return [];
    }
    if (type === 'spell') {
      return isAttackSpell(found.active) && isMoreThanListed(found.active) ? [spellAction(found)] : [];
    }
    return [{ action: entryAction(found.active, found.rolls), rank: ranks.own }];
  });
  const extra = extraAttacks(sheet).map((found) => extraAttackAction(sheet, found));
  return mergedIntoSpells([...own, ...others, ...extra], counters);
}

function unnamedResources(counters: Counters, listed: readonly Listed[]): Listed[] {
  const named = new Set(listed.map(({ action }) => action.resource));
  return Object.keys(counters.resources)
    .filter((resource) => !named.has(resource) && !isShownElsewhere(resource))
    .flatMap((resource) => {
      const source = counters.sources.get(resource);
      if (!source) {
        return [];
      }
      const { entry, copy } = source;
      const description = regainsText(resource, counters);
      const action: Action = {
        id: slugOf(entry.id),
        label: numbered(entry.name, copy),
        ...(description ? { description } : {}),
        resource,
        entry: entry.id,
      };
      return [{ action, rank: ranks.own }];
    });
}

function generalList(sheet: CharacterSheet, counters: Counters): Listed[] {
  const isLightNamed = extraAttacks(sheet).length > 0;
  const general = generalActions(sheet).filter(({ rule }) => !isLightNamed || rule.weaponProperty !== 'light');
  return withParts(general, ({ entry }) => entry).map(({ found: { entry, rule }, parts }) => {
    const rolls = strikeRolls([rule, ...parts]);
    const action = ruleAction({ sheet, entry, rule, parts, counters, rolls, unmet: [] });
    return {
      action: rolls.length > 0 ? action : { ...action, general: true },
      rank: entry.id === ruleEntryIds.unarmedStrike ? ranks.unarmed : ranks.general,
    };
  });
}

function initiativeActions(sheet: CharacterSheet): Listed[] {
  return initiativeDieRolls(sheet).map(({ id, dice, source }) => ({
    action: {
      id,
      label: inBoth((locale) => `${source.name[locale] ?? source.name.en} (Initiative)`),
      rolls: [id],
      entry: source.id,
      description: {
        en: `When you roll Initiative, also roll ${dice} and add it to the total.`,
        de: `Wenn du für die Initiative würfelst, würfle auch ${diceText(dice, 'de')} und zähle das Ergebnis dazu.`,
      },
    },
    rank: ranks.own,
  }));
}

function withUniqueIds(listed: readonly Listed[]): Listed[] {
  const taken = new Set<string>();
  return listed.map((found) => ({ ...found, action: { ...found.action, id: uniqueId(found.action.id, taken) } }));
}

function withinActionLimit(listed: readonly Listed[]): Listed[] {
  const spells = listed
    .filter(({ spellLevel }) => spellLevel !== undefined)
    .sort((left, right) => left.spellLevel! - right.spellLevel!);
  const excess = Math.max(0, listed.length - actionLimit);
  const dropped = new Set(spells.slice(Math.max(0, spells.length - excess)));
  return listed.filter((found) => !dropped.has(found)).slice(0, actionLimit);
}

export function actionList(sheet: CharacterSheet, resources: Resources): Action[] {
  const counters = { resources, sources: resourceSources(sheet) };
  const named = [...entryActions(sheet, counters), ...initiativeActions(sheet), ...generalList(sheet, counters)];
  const listed = [...named, ...unnamedResources(counters, named)].sort((left, right) => left.rank - right.rank);
  return withinActionLimit(withUniqueIds(listed)).map(({ action }) => action);
}
