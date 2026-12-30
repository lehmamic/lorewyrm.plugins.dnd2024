import type { Entry, HostApiV1, LocalizedText, ValueGrant } from '@lorewyrm/plugin-api';

import { values as sheetLabels } from '../pack.json';
import { armorTexts, diceText, withinLimit } from './armor-texts';
import { type ActiveEntry, applyValue, overridesOf } from './character';
import { isItem } from './inventory';
import { optionTexts } from './option-texts';
import { type SaveAdvantage, saveAdvantageText } from './save-advantages';
import { castSources, type CharacterSheet, countsForSpell } from './stats';
import { camelCase, isAbility, skillId, skills, textsFor } from './tables';
import type { Lent } from './item-proficiencies';
import {
  type ActiveValueRule,
  everyCheck,
  everySave,
  type InitiativeDie,
  initiativeDice,
  isSpellTarget,
  missingItems,
  type SpellBonus,
  targetsIn,
} from './value-rules';
import { inactiveFeatures, inactiveText } from './worn-armor';

export type SourcedGrant = ValueGrant & { source: Entry; group?: string };

type Change =
  | { kind: 'bonus' | 'value'; amount: number }
  | { kind: 'save-advantage'; on: readonly SaveAdvantage[] }
  | { kind: 'advantage' }
  | { kind: 'disadvantage' }
  | { kind: 'die'; die: InitiativeDie }
  | { kind: 'spell-bonus'; amount: number; spells: SpellBonus['spells'] }
  | { kind: 'lent'; entry: Entry }
  | { kind: 'unhindered' };

export type ItemEffect = { target: string; items: readonly Entry[] } & Change;

const saveAdvantageTarget = 'saveAdvantage';
const otherWeapons = 'otherWeapons';
const flags = ['resistance.', 'immunity.', 'conditionImmunity.'];
const distances = ['speed.', 'senses.'];

export function applySourced(
  values: Record<string, number>,
  grant: SourcedGrant,
  effects: ItemEffect[],
  { fallback = 0, items = [grant.source] }: { fallback?: number; items?: readonly Entry[] } = {},
): void {
  const { target, group = target, mode = 'add' } = grant;
  const before = values[target] ?? fallback;
  applyValue(values, grant, fallback);
  const amount = values[target]!;
  if (amount === before) {
    return;
  }
  if (mode !== 'add') {
    const replaced = effects.filter((effect) => effect.target === target);
    replaced.forEach((effect) => effects.splice(effects.indexOf(effect), 1));
  }
  if (!isItem(grant.source)) {
    return;
  }
  const isKnown = effects.some((effect) => effect.target === group && effect.items[0] === grant.source);
  if (mode !== 'add') {
    effects.push({ target, items, kind: 'value', amount });
  } else if (!isKnown || group === target) {
    effects.push({ target: group, items, kind: 'bonus', amount: amount - before });
  }
}

export function applyItemScores(
  scores: Record<string, number>,
  entries: readonly ActiveEntry[],
  rules: readonly ActiveValueRule[],
  effects: ItemEffect[],
): void {
  const grants = entries.flatMap(({ entry, grants: own }): SourcedGrant[] =>
    isItem(entry)
      ? own.flatMap((grant) =>
          grant.type === 'value' && isAbility(grant.target) ? [{ ...grant, source: entry }] : [],
        )
      : [],
  );
  const isLeast = ({ mode }: SourcedGrant) => mode === 'min';
  for (const grant of grants.filter((candidate) => !isLeast(candidate))) {
    applySourced(scores, grant, effects, { fallback: 10 });
  }
  for (const { rule, source } of rules) {
    if (rule.kind === 'ability-increase') {
      const { ability: target, max } = rule;
      const amount = Math.min(rule.amount, Math.max(0, max - scores[target]!));
      applySourced(scores, { type: 'value', target, amount, source: source.entry }, effects);
    }
  }
  for (const grant of grants.filter(isLeast)) {
    const { source } = grant;
    applySourced(scores, grant, effects);
    for (const { rule, source: raiser } of rules) {
      const isRaised =
        rule.kind === 'raise-minimum' && [source.id, source.data?.base].some((id) => rule.items.includes(String(id)));
      if (isRaised) {
        const amount = Math.max(grant.amount, Math.min(rule.max, grant.amount + rule.amount));
        applySourced(scores, { ...grant, amount }, effects, { items: [source, raiser.entry] });
      }
    }
  }
}

export function lentEffects(lent: readonly Lent[]): ItemEffect[] {
  return lent
    .filter(({ source }) => isItem(source))
    .map(({ kind, entry, source }) => ({ target: kind, items: [source], kind: 'lent', entry }));
}

export function spellEffects(bonuses: readonly SpellBonus[]): ItemEffect[] {
  return bonuses
    .filter(({ source }) => isItem(source))
    .map(({ target, amount, spells, source }) => ({ target, items: [source], kind: 'spell-bonus', amount, spells }));
}

export function ruleEffects(rules: readonly ActiveValueRule[]): ItemEffect[] {
  const dice = initiativeDice(rules).filter(({ source }) => isItem(source));
  const others = rules.flatMap(({ rule, source: { entry } }): ItemEffect[] => {
    if (!isItem(entry)) {
      return [];
    }
    if (rule.kind === 'save-advantage') {
      return [{ target: saveAdvantageTarget, items: [entry], kind: 'save-advantage', on: rule.on }];
    }
    if (rule.kind === 'other-weapons') {
      return [{ target: otherWeapons, items: [entry], kind: 'disadvantage' }];
    }
    return rule.kind === 'advantage'
      ? rule.targets.map((target) => ({ target, items: [entry], kind: 'advantage' }))
      : [];
  });
  return [...others, ...dice.map((die): ItemEffect => ({ target: 'initiative', items: [die.source], kind: 'die', die }))];
}

const texts = {
  en: {
    [everySave]: 'Saving Throws',
    [everyCheck]: 'Ability Checks',
    saveAdvantage: 'Advantage on Saving Throws',
    unhindered: 'not reduced by armor',
    proficiency: 'Proficiency',
    language: 'Language',
    otherWeapons: 'Attacks with Other Weapons',
    ofClass: (name: string) => `for ${name} spells`,
    ofSomeSpells: 'for certain spells',
    unpaired: (names: string) => `only while also attuned to ${names}`,
    dormant: { open: 'not attuned', locked: 'attunement not possible', full: 'attuned to too many items' },
  },
  de: {
    [everySave]: 'Rettungswürfe',
    [everyCheck]: 'Attributswürfe',
    saveAdvantage: 'Vorteil auf Rettungswürfe',
    unhindered: 'nicht durch Rüstung verringert',
    proficiency: 'Übung',
    language: 'Sprache',
    otherWeapons: 'Angriffe mit anderen Waffen',
    ofClass: (name: string) => `für Zauber der Klasse ${name}`,
    ofSomeSpells: 'für bestimmte Zauber',
    unpaired: (names: string) => `nur, solange du auch auf ${names} eingestimmt bist`,
    dormant: {
      open: 'nicht eingestimmt',
      locked: 'Einstimmung nicht möglich',
      full: 'auf zu viele Gegenstände eingestimmt',
    },
  },
};

type Locale = keyof typeof texts;

const labels: Record<string, { label: { en: string; de: string } }> = sheetLabels;

function labelOf(target: string, locale: Locale, host: HostApiV1): string {
  const [kind, key = ''] = target.split('.');
  if (target === everySave || target === everyCheck) {
    return texts[locale][target];
  }
  if (target === saveAdvantageTarget || target === otherWeapons || target === 'proficiency' || target === 'language') {
    return texts[locale][target];
  }
  if (kind === 'check' && isAbility(key)) {
    return `${texts[locale][everyCheck]} (${textsFor(locale).abilities[key].name})`;
  }
  if (kind === 'save' && isAbility(key)) {
    return textsFor(locale).saveLabel(textsFor(locale).abilities[key].name);
  }
  const skill = kind === 'skill' && Object.keys(skills).find((slug) => camelCase(slug) === key);
  if (skill) {
    return host.localize(host.entries.get<Entry>(skillId(skill))?.name, locale) || key;
  }
  const label = (labels[target] ?? labels[target.replace(/\.max$/, '')])?.label[locale] ?? target;
  return label.replace(/ \((?:ft\.|Fuß)\)$/, '');
}

function changeText(effect: ItemEffect, locale: Locale, host: HostApiV1): string {
  if (effect.kind === 'advantage') {
    return armorTexts(locale).marks.favorable.label;
  }
  if (effect.kind === 'save-advantage') {
    return saveAdvantageText(effect.on, locale, host);
  }
  if (effect.kind === 'unhindered') {
    return texts[locale].unhindered;
  }
  if (effect.kind === 'disadvantage') {
    return armorTexts(locale).marks.unfavorable.label;
  }
  if (effect.kind === 'lent') {
    return host.localize(effect.entry.name, locale);
  }
  if (effect.kind === 'die') {
    return `+${diceText(effect.die.dice, locale)}`;
  }
  if (effect.kind === 'spell-bonus') {
    const { amount, spells } = effect;
    const name = spells.by === 'class' ? host.entries.get<Entry>(spells.class)?.name : undefined;
    const { ofClass, ofSomeSpells } = texts[locale];
    return `${amount > 0 ? '+' : ''}${amount} ${name ? ofClass(host.localize(name, locale)) : ofSomeSpells}`;
  }
  const { target, kind, amount } = effect;
  const sign = kind === 'bonus' && amount > 0 ? '+' : '';
  const isDistance = distances.some((start) => target.startsWith(start));
  return `${sign}${isDistance ? optionTexts(locale).feet(String(amount)) : amount}`;
}

function inBoth(written: (locale: Locale) => string): LocalizedText {
  return { en: withinLimit(written('en')), de: withinLimit(written('de')) };
}

export function itemTexts(sheet: CharacterSheet, host: HostApiV1): Record<string, LocalizedText> {
  const overrides = overridesOf(sheet.active.character);
  const isSetByHand = (target: string) => targetsIn(target).every((key) => overrides[key] !== undefined);
  const staysForOtherClass = (target: string) =>
    isSpellTarget(target) &&
    Object.keys(sheet.values).some((key) => key.startsWith(`${target}.`) && overrides[key] === undefined);
  const raisesSomeSpell = ({ target, items }: ItemEffect) =>
    sheet.bonusesOfSpells.some(
      (bonus) =>
        bonus.target === target &&
        bonus.source === items[0] &&
        sheet.entries.some(
          (active) =>
            active.entry.type === 'spell' && castSources(active).some((source) => countsForSpell(sheet, bonus, active, source)),
        ),
    );
  const shown = sheet.itemEffects.filter((effect) => {
    const { kind, target } = effect;
    return (
      kind === 'advantage' ||
      kind === 'die' ||
      !isSetByHand(target) ||
      (kind === 'spell-bonus' ? raisesSomeSpell(effect) : staysForOtherClass(target))
    );
  });
  const targets = [...new Set(shown.map(({ target }) => target))];
  const dormant = sheet.entries.flatMap((active) => (active.dormant ? [{ ...active, reason: active.dormant }] : []));
  const unmet = inactiveFeatures(sheet).filter(({ source }) => isItem(source.entry));
  const unpaired = sheet.unpaired.filter(({ source }) => isItem(source.entry));
  const unpairedText = ({ rule, source }: ActiveValueRule, locale: Locale) => {
    const names = missingItems(rule, source, sheet.attuned).map((id) => {
      const name = sheet.active.find(id)?.name;
      return name ? host.localize(name, locale) : id.split(':').at(-1)!;
    });
    const listed = names.join(` ${armorTexts(locale).and} `);
    return `${host.localize(source.entry.name, locale)} (${texts[locale].unpaired(listed)})`;
  };
  const effectLine = (target: string, locale: Locale) => {
    const parts = shown
      .filter((effect) => effect.target === target)
      .map((effect) => {
        const names = effect.items.map(({ name }) => host.localize(name, locale)).join(', ');
        const isFlag = flags.some((start) => target.startsWith(start));
        return isFlag ? `(${names})` : `${changeText(effect, locale, host)} (${names})`;
      });
    const separator = parts[0]!.startsWith('(') ? ' ' : ': ';
    return `${labelOf(target, locale, host)}${separator}${parts.join(', ')}`;
  };
  const inactive = (locale: Locale) => [
    ...dormant.map(({ entry, reason }) => `${host.localize(entry.name, locale)} (${texts[locale].dormant[reason]})`),
    ...unmet.map((found) => inactiveText(found, host, locale)),
    ...new Set(unpaired.map((found) => unpairedText(found, locale))),
  ];
  return {
    ...(targets.length > 0
      ? { itemEffects: inBoth((locale) => targets.map((target) => effectLine(target, locale)).join('\n')) }
      : {}),
    ...(dormant.length + unmet.length + unpaired.length > 0 ? { inactiveItems: inBoth((locale) => inactive(locale).join('\n')) } : {}),
  };
}
