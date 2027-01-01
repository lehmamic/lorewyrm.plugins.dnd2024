import { type Entry, type LocalizedText, sum } from '@lorewyrm/plugin-api';

import table from '../action-rules.json';
import { isWeaponSelection, type WeaponFilter } from './armor-rules';
import { withinLimit } from './armor-texts';
import type { ActiveCharacter, ActiveEntry } from './character';
import { isInUse } from './inventory';
import { isWeapon } from './item-kinds';
import { arrivalLevel } from './origins';
import { type DiceScaling, readScaling } from './scaling';
import { isMoreThanListed } from './spell-groups';
import type { CharacterSheet } from './stats';
import { type Ability, camelCase, isAbility, systemId } from './tables';

export const actionGroupIds = ['action', 'bonus-action', 'reaction'] as const;

export type ActionGroupId = (typeof actionGroupIds)[number];

export type Maximum =
  | { kind: 'fixed'; amount: number }
  | { kind: 'value'; value: string; times?: number; plus?: number; min?: number }
  | { kind: 'steps'; steps: readonly { at: number; amount: number }[] }
  | { kind: 'sum'; of: readonly Maximum[] };

export type ChosenOption = { choice: string; option: string };

export type ChosenReference = { choice: string; entry?: string };

export type ActionDamage = {
  count: Maximum;
  die?: Maximum;
  bonus?: Maximum;
  types?: readonly string[];
  typeOfChoice?: string;
  scaling?: DiceScaling;
};

export type Abilities = readonly [Ability, ...Ability[]];

export type ActionSave = {
  abilities: Abilities;
  dc: 'spellcasting' | Abilities;
  onSuccess?: 'half';
};

export type WeaponAttack = {
  weapons: readonly (string | WeaponFilter)[];
  ability?: Ability | 'spellcasting';
  orOwnAbility?: boolean;
  proficiency?: 'given' | 'needed';
  damage?: ActionDamage;
  orTypes?: readonly string[];
};

type Regaining =
  | { recharge: 'short-rest' | 'long-rest'; regains?: never }
  | { regains: LocalizedText; recharge?: never };

export type UsesRule = { resource: string; max: Maximum; option?: ChosenOption } & Regaining;

export type Charges = { min: number; max: number };

export type Companion = {
  statblock: string;
  armorClass?: Maximum;
  hitPoints?: Maximum;
  proficiencyBonus?: true;
};

export type ActionRule = {
  id: string;
  label?: LocalizedText;
  group?: ActionGroupId;
  text: LocalizedText;
  condition?: LocalizedText;
  damage?: ActionDamage;
  save?: ActionSave;
  rolls?: readonly string[];
  withWeapon?: WeaponAttack;
  spell?: string;
  resource?: string;
  charges?: Charges;
  strike?: 'attack' | 'save';
  weaponProperty?: string;
  from?: number;
  option?: ChosenOption;
  anyArmor?: boolean;
  partOf?: string;
  feature?: string;
  companion?: Companion;
  chosen?: readonly ChosenReference[];
};

export type RecoverRule = { resource: string; rest: 'short-rest' | 'long-rest'; amount: number };

export type EntryActions = {
  actions: readonly ActionRule[];
  uses: readonly UsesRule[];
  recovers: readonly RecoverRule[];
  ownUses: readonly string[];
  chosen: readonly ChosenReference[];
};

export type ResourceCopy = { copy?: number; resource: string };

export type OfferedAction = { active: ActiveEntry; rule: ActionRule; copies: readonly ResourceCopy[] };

export type GeneralAction = { entry: Entry; rule: ActionRule };

type Unread = Record<string, unknown>;

const labelLimit = 300;
const resourceKeyLimit = 64;
const resourceKeyPattern = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
const rulePrefix = `${systemId}:rule:`;

export function isObject(value: unknown): value is Unread {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isResourceKey = (value: unknown): value is string =>
  isText(value) && value.length <= resourceKeyLimit && resourceKeyPattern.test(value);
export const isWhole = (value: unknown): value is number => Number.isInteger(value);
const isGroup = (value: unknown): value is ActionGroupId => (actionGroupIds as readonly unknown[]).includes(value);

export function readText(value: unknown, limit?: number): LocalizedText | undefined {
  if (!isObject(value) || !isText(value.en) || !Object.values(value).every(isText)) {
    return undefined;
  }
  const texts = value as Record<string, string>;
  return Object.fromEntries(
    Object.entries(texts).map(([locale, text]) => [locale, withinLimit(text, limit)]),
  ) as LocalizedText;
}

export function readOption(value: unknown): ChosenOption | undefined {
  return isObject(value) && isText(value.choice) && isText(value.option)
    ? { choice: value.choice, option: value.option }
    : undefined;
}

export function readChosen(value: unknown): ChosenReference[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const read = value.flatMap((item: unknown) =>
    isObject(item) && isText(item.choice) && (item.entry === undefined || isText(item.entry))
      ? [{ choice: item.choice, ...(item.entry ? { entry: item.entry } : {}) }]
      : [],
  );
  return read.length === value.length ? read : undefined;
}

function readTexts(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every(isText) ? value : undefined;
}

function readDamage(value: unknown): ActionDamage | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const count = readMaximum(value.count);
  const die = value.die === undefined ? undefined : readMaximum(value.die);
  const bonus = value.bonus === undefined ? undefined : readMaximum(value.bonus);
  const types = value.types === undefined ? undefined : readTexts(value.types);
  const scaling = value.scaling === undefined ? undefined : readScaling(value.scaling);
  const { typeOfChoice } = value;
  const isRead =
    (typeOfChoice === undefined || isText(typeOfChoice)) &&
    (value.die === undefined || die !== undefined) &&
    (value.bonus === undefined || bonus !== undefined) &&
    (value.types === undefined || types !== undefined) &&
    (value.scaling === undefined || scaling !== undefined);
  if (!count || !isRead) {
    return undefined;
  }
  return {
    count,
    ...(die ? { die } : {}),
    ...(bonus ? { bonus } : {}),
    ...(types ? { types } : {}),
    ...(typeOfChoice ? { typeOfChoice } : {}),
    ...(scaling ? { scaling } : {}),
  };
}

const isAbilities = (value: unknown): value is Abilities =>
  Array.isArray(value) && value.length > 0 && value.every((item) => isText(item) && isAbility(item));

function readSave(value: unknown): ActionSave | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { abilities, dc, onSuccess } = value;
  const isRead =
    isAbilities(abilities) &&
    (dc === 'spellcasting' || isAbilities(dc)) &&
    (onSuccess === undefined || onSuccess === 'half');
  return isRead ? { abilities, dc, ...(onSuccess ? { onSuccess } : {}) } : undefined;
}

function readCompanion(value: unknown): Companion | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { statblock, proficiencyBonus } = value;
  const armorClass = value.armorClass === undefined ? undefined : readMaximum(value.armorClass);
  const hitPoints = value.hitPoints === undefined ? undefined : readMaximum(value.hitPoints);
  const isRead =
    (value.armorClass === undefined || armorClass !== undefined) &&
    (value.hitPoints === undefined || hitPoints !== undefined) &&
    (proficiencyBonus === undefined || proficiencyBonus === true);
  if (!isText(statblock) || !isRead) {
    return undefined;
  }
  return {
    statblock,
    ...(armorClass ? { armorClass } : {}),
    ...(hitPoints ? { hitPoints } : {}),
    ...(proficiencyBonus ? { proficiencyBonus } : {}),
  };
}

function readWeaponAttack(value: unknown): WeaponAttack | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { weapons, ability, orOwnAbility, proficiency } = value;
  const damage = value.damage === undefined ? undefined : readDamage(value.damage);
  const orTypes = value.orTypes === undefined ? undefined : readTexts(value.orTypes);
  const areWeapons = Array.isArray(weapons) && weapons.length > 0 && weapons.every(isWeaponSelection);
  const isRead =
    (ability === undefined || ability === 'spellcasting' || (isText(ability) && isAbility(ability))) &&
    (orOwnAbility === undefined || typeof orOwnAbility === 'boolean') &&
    (proficiency === undefined || proficiency === 'given' || proficiency === 'needed') &&
    (value.damage === undefined || damage !== undefined) &&
    (value.orTypes === undefined || orTypes !== undefined);
  if (!areWeapons || !isRead) {
    return undefined;
  }
  return {
    weapons,
    ...(ability ? { ability } : {}),
    ...(orOwnAbility ? { orOwnAbility } : {}),
    ...(proficiency ? { proficiency } : {}),
    ...(damage ? { damage } : {}),
    ...(orTypes ? { orTypes } : {}),
  };
}

function readCharges(value: unknown): Charges | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { min, max } = value;
  return isWhole(min) && isWhole(max) && min >= 0 && max >= 1 && min <= max ? { min, max } : undefined;
}

function readAction(value: unknown): ActionRule[] {
  if (!isObject(value)) {
    return [];
  }
  const { id, group, spell, resource, strike, weaponProperty, from, anyArmor, partOf, feature } = value;
  const text = readText(value.text);
  const label = value.label === undefined ? undefined : readText(value.label, labelLimit);
  const option = value.option === undefined ? undefined : readOption(value.option);
  const condition = value.condition === undefined ? undefined : readText(value.condition, labelLimit);
  const damage = value.damage === undefined ? undefined : readDamage(value.damage);
  const save = value.save === undefined ? undefined : readSave(value.save);
  const rolls = value.rolls === undefined ? undefined : readTexts(value.rolls);
  const withWeapon = value.withWeapon === undefined ? undefined : readWeaponAttack(value.withWeapon);
  const companion = value.companion === undefined ? undefined : readCompanion(value.companion);
  const charges = value.charges === undefined ? undefined : readCharges(value.charges);
  const chosen = value.chosen === undefined ? undefined : readChosen(value.chosen);
  const isRead =
    isText(id) &&
    (value.condition === undefined || condition !== undefined) &&
    (value.damage === undefined || damage !== undefined) &&
    (value.save === undefined || save !== undefined) &&
    (value.rolls === undefined || rolls !== undefined) &&
    (value.withWeapon === undefined || withWeapon !== undefined) &&
    (value.companion === undefined || companion !== undefined) &&
    (value.chosen === undefined || chosen !== undefined) &&
    (spell === undefined || isText(spell)) &&
    text !== undefined &&
    (value.label === undefined || label !== undefined) &&
    (group === undefined || isGroup(group)) &&
    (resource === undefined || isResourceKey(resource)) &&
    (value.charges === undefined || charges !== undefined) &&
    (strike === undefined || strike === 'attack' || strike === 'save') &&
    (weaponProperty === undefined || isText(weaponProperty)) &&
    (from === undefined || isWhole(from)) &&
    (anyArmor === undefined || typeof anyArmor === 'boolean') &&
    (partOf === undefined || isText(partOf)) &&
    (feature === undefined || isText(feature)) &&
    (value.option === undefined || option !== undefined);
  if (!isRead) {
    return [];
  }
  return [
    {
      id,
      text,
      ...(label ? { label } : {}),
      ...(group ? { group } : {}),
      ...(condition ? { condition } : {}),
      ...(damage ? { damage } : {}),
      ...(save ? { save } : {}),
      ...(rolls ? { rolls } : {}),
      ...(withWeapon ? { withWeapon } : {}),
      ...(spell ? { spell } : {}),
      ...(resource ? { resource } : {}),
      ...(charges ? { charges } : {}),
      ...(strike ? { strike } : {}),
      ...(weaponProperty ? { weaponProperty } : {}),
      ...(from === undefined ? {} : { from }),
      ...(option ? { option } : {}),
      ...(anyArmor ? { anyArmor } : {}),
      ...(partOf ? { partOf } : {}),
      ...(feature ? { feature } : {}),
      ...(companion ? { companion } : {}),
      ...(chosen ? { chosen } : {}),
    },
  ];
}

function readStep(value: unknown): { at: number; amount: number }[] {
  return isObject(value) && isWhole(value.at) && isWhole(value.amount) ? [{ at: value.at, amount: value.amount }] : [];
}

export function readMaximum(value: unknown): Maximum | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  switch (value.kind) {
    case 'fixed':
      return isWhole(value.amount) ? { kind: 'fixed', amount: value.amount } : undefined;
    case 'value': {
      const { times, plus, min } = value;
      const isRead =
        (times === undefined || isWhole(times)) &&
        (plus === undefined || isWhole(plus)) &&
        (min === undefined || isWhole(min));
      return isText(value.value) && isRead
        ? {
            kind: 'value',
            value: value.value,
            ...(times === undefined ? {} : { times }),
            ...(plus === undefined ? {} : { plus }),
            ...(min === undefined ? {} : { min }),
          }
        : undefined;
    }
    case 'steps':
      return Array.isArray(value.steps) ? { kind: 'steps', steps: value.steps.flatMap(readStep) } : undefined;
    case 'sum': {
      const parts = Array.isArray(value.of) ? value.of.map(readMaximum) : [];
      return parts.length > 0 && parts.every((part) => part !== undefined) ? { kind: 'sum', of: parts } : undefined;
    }
    default:
      return undefined;
  }
}

export function maximumAmount(
  max: Maximum,
  source: ActiveEntry,
  sheet: Pick<CharacterSheet, 'values'>,
  floor = 0,
): number {
  const { level } = source;
  switch (max.kind) {
    case 'fixed':
      return max.amount;
    case 'value': {
      const value = max.value === 'level' ? level : (sheet.values[max.value] ?? 0);
      return Math.max(value * (max.times ?? 1) + (max.plus ?? 0), max.min ?? floor);
    }
    case 'steps':
      return max.steps.filter((step) => step.at <= level).at(-1)?.amount ?? 0;
    case 'sum':
      return sum(max.of.map((part) => maximumAmount(part, source, sheet, floor)));
    default: {
      const unknown: never = max;
      return unknown;
    }
  }
}

function readRegaining({ recharge, regains }: Unread): Regaining | undefined {
  if (regains === undefined) {
    return recharge === 'short-rest' || recharge === 'long-rest' ? { recharge } : undefined;
  }
  const text = readText(regains, labelLimit);
  return recharge === undefined && text ? { regains: text } : undefined;
}

function readUses(value: unknown): UsesRule[] {
  if (!isObject(value)) {
    return [];
  }
  const { resource } = value;
  const regaining = readRegaining(value);
  const max = readMaximum(value.max);
  const option = value.option === undefined ? undefined : readOption(value.option);
  const isRead =
    isResourceKey(resource) &&
    max !== undefined &&
    regaining !== undefined &&
    (value.option === undefined || option !== undefined);
  return isRead ? [{ resource, max, ...regaining, ...(option ? { option } : {}) }] : [];
}

function readRecovery(value: unknown): RecoverRule[] {
  if (!isObject(value)) {
    return [];
  }
  const { resource, rest, amount } = value;
  return isResourceKey(resource) && (rest === 'short-rest' || rest === 'long-rest') && isWhole(amount) && amount > 0
    ? [{ resource, rest, amount }]
    : [];
}

const listOf = <T>(value: unknown, read: (item: unknown) => T[]) => (Array.isArray(value) ? value.flatMap(read) : []);

const readActions = new WeakMap<Entry, EntryActions>();

export function hasActionRules(id: string): boolean {
  return id in table;
}

export function actionsOf(entry: Entry): EntryActions {
  const known = readActions.get(entry) ?? readEntryActions(entry);
  readActions.set(entry, known);
  return known;
}

const noActions: EntryActions = { actions: [], uses: [], recovers: [], ownUses: [], chosen: [] };

// Why: a book layer replaces an entry with its data, and would lose what only the entry of the SRD says.
function readEntryActions(entry: Entry): EntryActions {
  if (entry.type === 'monster') {
    return noActions;
  }
  type Raw = { actions?: unknown; uses?: unknown; recovers?: unknown; ownUses?: unknown; chosen?: unknown };
  const own = entry.data as Raw | undefined;
  const ofTable = (table as Record<string, Raw>)[entry.id];
  const collective = entry.type === 'magic-item' ? entry.data?.base : undefined;
  const ofCollective = isText(collective) ? (table as Record<string, Raw>)[collective] : undefined;
  if (!ofTable && !ofCollective && !own?.actions && !own?.uses && !own?.recovers && !own?.ownUses && !own?.chosen) {
    return noActions;
  }
  const raw = (field: keyof Raw) => own?.[field] ?? ofTable?.[field] ?? ofCollective?.[field];
  return {
    actions: listOf(raw('actions'), readAction),
    uses: listOf(raw('uses'), readUses),
    recovers: listOf(raw('recovers'), readRecovery),
    ownUses: listOf(raw('ownUses'), (key) => (isResourceKey(key) ? [key] : [])),
    chosen: readChosen(raw('chosen')) ?? [],
  };
}

export function pickedIn(choiceId: string, { choices }: ActiveEntry, { character }: ActiveCharacter): string[] {
  return choices
    .filter(({ choice }) => choice.id === choiceId)
    .flatMap(({ key }) => {
      const selection = character.choices[key];
      const assigned = Object.entries(selection?.assign ?? {}).filter(([, amount]) => amount > 0);
      return [...(selection?.options ?? []), ...(selection?.entries ?? []), ...assigned.map(([target]) => target)];
    });
}

export function isChosen(
  { option }: { option?: ChosenOption },
  source: ActiveEntry,
  { active }: Pick<CharacterSheet, 'active'>,
): boolean {
  return !option || pickedIn(option.choice, source, active).includes(option.option);
}

export function isOffered(rule: ActionRule, active: ActiveEntry, sheet: CharacterSheet): boolean {
  return (rule.from ?? 1) <= active.level && isChosen(rule, active, sheet);
}

type Owners = ReadonlyMap<string, readonly string[]>;

const ownersOf = new WeakMap<ActiveCharacter, Owners>();

function ownersOfResources(active: ActiveCharacter): Owners {
  const known = ownersOf.get(active);
  if (known) {
    return known;
  }
  const holders = active.entries
    .flatMap((found) => {
      const { classId } = found;
      return classId === undefined || found.page
        ? []
        : actionsOf(found.entry).ownUses.map((resource) => ({ resource, classId, id: found.entry.id }));
    })
    .sort((one, other) => arrivalLevel(one.id, active) - arrivalLevel(other.id, active));
  const owners = new Map<string, string[]>();
  for (const { resource, classId } of holders) {
    owners.set(resource, [...new Set([...(owners.get(resource) ?? []), classId])]);
  }
  ownersOf.set(active, owners);
  return owners;
}

export function resourceKey(resource: string, { classId = '' }: ActiveEntry, active: ActiveCharacter): string {
  const place = ownersOfResources(active).get(resource)?.indexOf(classId) ?? 0;
  return place > 0 ? `${resource}.${camelCase(classId.split(':')[2]!)}` : resource;
}

const onlyCopy: readonly number[] = [1];

const copiesOfEntries = new WeakMap<readonly ActiveEntry[], ReadonlyMap<string, number>>();

function copyCounts(entries: readonly ActiveEntry[]): ReadonlyMap<string, number> {
  const known = copiesOfEntries.get(entries);
  if (known) {
    return known;
  }
  const counts = new Map<string, number>();
  for (const { copies } of entries) {
    for (const [resource, own] of copies ?? []) {
      counts.set(resource, (counts.get(resource) ?? 0) + own.length);
    }
  }
  copiesOfEntries.set(entries, counts);
  return counts;
}

export function resourceCopies(
  resource: string,
  source: ActiveEntry,
  { active, entries }: CharacterSheet,
): readonly ResourceCopy[] {
  const key = resourceKey(resource, source, active);
  const isOneOfSeveral = (copyCounts(entries).get(resource) ?? 0) > 1;
  return (source.copies?.get(resource) ?? onlyCopy).map((copy) => {
    const ofCopy = `${key}.copy${copy}`;
    return { copy: isOneOfSeveral ? copy : undefined, resource: copy > 1 && isResourceKey(ofCopy) ? ofCopy : key };
  });
}

function offeredAction(active: ActiveEntry, rule: ActionRule, sheet: CharacterSheet): OfferedAction {
  const copies = rule.resource === undefined ? [] : resourceCopies(rule.resource, active, sheet);
  const resource = copies[0]?.resource;
  return { active, rule: resource === rule.resource ? rule : { ...rule, resource }, copies };
}

const offeredBySheet = new WeakMap<CharacterSheet, readonly OfferedAction[]>();

export function offeredActions(sheet: CharacterSheet): readonly OfferedAction[] {
  const offered = offeredBySheet.get(sheet) ?? findOfferedActions(sheet);
  offeredBySheet.set(sheet, offered);
  return offered;
}

function findOfferedActions(sheet: CharacterSheet): OfferedAction[] {
  return sheet.entries
    .filter((active) => isInUse(active) && !active.entry.id.startsWith(rulePrefix))
    .filter((active) => active.entry.type !== 'spell' || isMoreThanListed(active))
    .flatMap((active) =>
      actionsOf(active.entry)
        .actions.filter((rule) => isOffered(rule, active, sheet))
        .map((rule) => offeredAction(active, rule, sheet)),
    );
}

function hasEquippedWeapon({ entries }: CharacterSheet, property: string): boolean {
  return entries.some(
    ({ entry, equipped }) =>
      equipped &&
      isWeapon(entry) &&
      ((entry.data as { properties?: string[] } | undefined)?.properties ?? []).includes(property),
  );
}

export function generalActions(sheet: CharacterSheet): GeneralAction[] {
  return Object.keys(table)
    .filter((id) => id.startsWith(rulePrefix))
    .flatMap((id) => sheet.active.find(id) ?? [])
    .flatMap((entry) =>
      actionsOf(entry)
        .actions.filter(({ weaponProperty }) => !weaponProperty || hasEquippedWeapon(sheet, weaponProperty))
        .map((rule) => ({ entry, rule })),
    );
}
