import type { DerivedStats, Entry, LocalizedText } from '@lorewyrm/plugin-api';

import { type ActionGroupId, type ActionRule, generalActions, offeredActions } from './action-rules';
import type { WornCondition } from './armor-rules';
import { armorTexts, conditionText, withinLimit } from './armor-texts';
import type { ActiveEntry } from './character';
import { type EntryRolls, entryRolls, slugOf } from './entry-rolls';
import { isInUse, isItem } from './inventory';
import { spellRange, unarmedRange, weaponRange } from './ranges';
import type { Resources } from './resources';
import type { CharacterSheet } from './stats';
import { ruleEntryIds, systemId } from './tables';
import { hasOwnStrikeRoll, isBonusStrikeAvailable, unarmedRollIds } from './unarmed-strike';
import { chosenMastery } from './weapon-masteries';
import { propertyNames } from './weapon-notes';
import { unmetConditions } from './worn-armor';

type Action = NonNullable<DerivedStats['actions']>[number];

type Listed = { action: Action; rank: number; spellLevel?: number };

type SpellData = { level?: number; castingTime?: unknown };

const ranks = { weapon: 0, unarmed: 1, own: 2, spell: 3, general: 4 } as const;

const actionLimit = 100;
const rollLimit = 20;
const markLimit = 5;
const labelLimit = 300;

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

function actionId(entryId: string, ruleId: string): string {
  const slug = slugOf(entryId);
  return slug === ruleId ? slug : `${slug}-${ruleId}`;
}

function strikeRoll({ strike }: ActionRule, owner: ActiveEntry | undefined): string | undefined {
  if (strike === 'save') {
    return unarmedRollIds.save;
  }
  if (strike === 'attack') {
    return owner && hasOwnStrikeRoll(owner) ? unarmedRollIds.bonusAttack : unarmedRollIds.attack;
  }
  return undefined;
}

function strikeRolls(rules: readonly ActionRule[], owner?: ActiveEntry): string[] {
  return rules.flatMap((rule) => strikeRoll(rule, owner) ?? []);
}

type Joined<T> = { found: T; parts: readonly ActionRule[] };

function withParts<T extends { rule: ActionRule }>(listed: readonly T[], ownerOf: (found: T) => Entry): Joined<T>[] {
  const targetOf = (part: T) =>
    listed.find(
      (found) => ownerOf(found).id === ownerOf(part).id && found.rule.id === part.rule.partOf && !found.rule.partOf,
    );
  return listed.flatMap((found) =>
    targetOf(found)
      ? []
      : [{ found, parts: listed.filter((part) => targetOf(part) === found).map(({ rule }) => rule) }],
  );
}

function marksOf(entry: Entry, parts: readonly ActionRule[]): NonNullable<Action['marks']> {
  const marks = parts.map(({ label, text }) => ({ label: label ?? entry.name, description: text }));
  return marks
    .filter((mark, index) => marks.findIndex(({ label }) => label.en === mark.label.en) === index)
    .slice(0, markLimit);
}

type RuleAction = {
  sheet: CharacterSheet;
  entry: Entry;
  rule: ActionRule;
  parts: readonly ActionRule[];
  resources: Resources;
  rolls: readonly string[];
  unmet: readonly WornCondition[];
};

function ruleAction({ sheet, entry, rule, parts, resources, rolls, unmet }: RuleAction): Action {
  const { group, resource, text } = rule;
  const shown = [...new Set(rolls)].slice(0, rollLimit);
  const isStrike = [rule, ...parts].some(({ strike }) => strike !== undefined);
  const marks = marksOf(entry, parts);
  return {
    id: actionId(entry.id, rule.id),
    label: rule.label ?? entry.name,
    ...(group ? { group } : {}),
    ...(isStrike ? { range: unarmedRange(sheet) } : {}),
    ...(unmet.length > 0 ? { properties: unavailable(unmet) } : {}),
    ...(marks.length > 0 ? { marks } : {}),
    description: text,
    ...(shown.length > 0 ? { rolls: shown } : {}),
    ...(resource && resources[resource] ? { resource } : {}),
    entry: rule.feature && sheet.entries.some((found) => found.entry.id === rule.feature) ? rule.feature : entry.id,
  };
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

function weaponAction(sheet: CharacterSheet, { active, rolls }: EntryRolls): Listed {
  const mastery = chosenMastery(active);
  const explained = mastery ? sheet.active.find(`${systemId}:rule:weapon-mastery-${mastery}`) : null;
  const range = weaponRange(sheet, active.entry);
  const action: Action = {
    ...entryAction(active, rolls, 'action'),
    ...(range ? { range } : {}),
    properties: propertyNames(active.entry, explained ? undefined : mastery),
    ...(explained ? { marks: [{ label: explained.name, entry: explained.id }] } : {}),
  };
  return { action, rank: ranks.weapon };
}

function isAttackSpell({ entry }: ActiveEntry): boolean {
  const types = (entry.rolls ?? []).map(({ type }) => type);
  return types.includes('attack') || (types.includes('save') && types.includes('damage'));
}

function spellAction(sheet: CharacterSheet, { active, rolls }: EntryRolls): Listed {
  const { level = 0, castingTime } = (active.entry.data ?? {}) as SpellData;
  const group =
    typeof castingTime === 'string' ? castingGroups.find(([start]) => castingTime.startsWith(start))?.[1] : undefined;
  const range = spellRange(sheet, active);
  const action = { ...entryAction(active, rolls, group), ...(range ? { range } : {}) };
  return { action, rank: ranks.spell, spellLevel: level };
}

function entryActions(sheet: CharacterSheet, resources: Resources): Listed[] {
  const rolled = new Map(entryRolls(sheet).map((found) => [found.active.entry.id, found]));
  const offered = offeredActions(sheet);
  const withRules = new Set<string>();
  const unmarked: string[] = [
    unarmedRollIds.save,
    ...(isBonusStrikeAvailable(sheet) ? [unarmedRollIds.bonusAttack] : []),
  ];
  const own = withParts(offered, ({ active }) => active.entry).map(({ found, parts }): Listed => {
    const { active, rule } = found;
    const { entry } = active;
    const isFirst = !withRules.has(entry.id);
    withRules.add(entry.id);
    const ofEntry = isFirst && entry.type !== 'weapon' ? (rolled.get(entry.id)?.rolls ?? []) : [];
    const rolls = [...strikeRolls([rule], active), ...ofEntry.map(({ id }) => id), ...strikeRolls(parts, active)];
    const isMarkedOnRoll = rolls.length > 0 && !rolls.some((id) => unmarked.includes(id));
    const unmet = isItem(entry) || rule.anyArmor || isMarkedOnRoll ? [] : unmetConditions(active, sheet.worn);
    return { action: ruleAction({ sheet, entry, rule, parts, resources, rolls, unmet }), rank: ranks.own };
  });
  const others = [...rolled.values()].flatMap((found): Listed[] => {
    if (!isInUse(found.active)) {
      return [];
    }
    const { type, id } = found.active.entry;
    if (type === 'weapon') {
      return [weaponAction(sheet, found)];
    }
    if (withRules.has(id)) {
      return [];
    }
    if (type === 'spell') {
      return isAttackSpell(found.active) ? [spellAction(sheet, found)] : [];
    }
    return [{ action: entryAction(found.active, found.rolls), rank: ranks.own }];
  });
  return [...own, ...others];
}

function generalList(sheet: CharacterSheet, resources: Resources): Listed[] {
  return withParts(generalActions(sheet), ({ entry }) => entry).map(({ found: { entry, rule }, parts }) => {
    const rolls = strikeRolls([rule, ...parts]);
    const action = ruleAction({ sheet, entry, rule, parts, resources, rolls, unmet: [] });
    return {
      action: rolls.length > 0 ? action : { ...action, general: true },
      rank: entry.id === ruleEntryIds.unarmedStrike ? ranks.unarmed : ranks.general,
    };
  });
}

function withUniqueIds(listed: readonly Listed[]): Listed[] {
  const taken = new Set<string>();
  return listed.map((found) => {
    let id = found.action.id;
    for (let count = 2; taken.has(id); count++) {
      id = `${found.action.id}-${count}`;
    }
    taken.add(id);
    return { ...found, action: { ...found.action, id } };
  });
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
  const listed = [...entryActions(sheet, resources), ...generalList(sheet, resources)].sort(
    (left, right) => left.rank - right.rank,
  );
  return withinActionLimit(withUniqueIds(listed)).map(({ action }) => action);
}
