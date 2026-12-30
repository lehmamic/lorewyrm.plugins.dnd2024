import type { Entry, HostApiV1, LocalizedText, ValueGrant } from '@lorewyrm/plugin-api';

import { values as sheetLabels } from '../pack.json';
import { armorTexts, withinLimit } from './armor-texts';
import { type ActiveEntry, applyValue, overridesOf } from './character';
import { isItem } from './inventory';
import { optionTexts } from './option-texts';
import { type SaveAdvantage, saveAdvantageText } from './save-advantages';
import type { CharacterSheet } from './stats';
import { camelCase, isAbility, skillId, skills, textsFor } from './tables';
import { type ActiveValueRule, everyCheck, everySave, targetsIn } from './value-rules';
import { inactiveFeatures, inactiveText } from './worn-armor';

export type SourcedGrant = ValueGrant & { source: Entry; group?: string };

type Change =
  | { kind: 'bonus' | 'value'; amount: number }
  | { kind: 'save-advantage'; on: readonly SaveAdvantage[] }
  | { kind: 'advantage' }
  | { kind: 'unhindered' };

export type ItemEffect = { target: string; items: readonly Entry[] } & Change;

const saveAdvantageTarget = 'saveAdvantage';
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

export function advantageEffects(rules: readonly ActiveValueRule[]): ItemEffect[] {
  return rules.flatMap(({ rule, source: { entry } }): ItemEffect[] => {
    if (!isItem(entry)) {
      return [];
    }
    if (rule.kind === 'save-advantage') {
      return [{ target: saveAdvantageTarget, items: [entry], kind: 'save-advantage', on: rule.on }];
    }
    return rule.kind === 'advantage'
      ? rule.targets.map((target) => ({ target, items: [entry], kind: 'advantage' }))
      : [];
  });
}

const texts = {
  en: {
    [everySave]: 'Saving Throws',
    [everyCheck]: 'Ability Checks',
    saveAdvantage: 'Advantage on Saving Throws',
    unhindered: 'not reduced by armor',
    dormant: { open: 'not attuned', locked: 'attunement not possible', full: 'attuned to too many items' },
  },
  de: {
    [everySave]: 'Rettungswürfe',
    [everyCheck]: 'Attributswürfe',
    saveAdvantage: 'Vorteil auf Rettungswürfe',
    unhindered: 'nicht durch Rüstung verringert',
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
  if (target === saveAdvantageTarget) {
    return texts[locale].saveAdvantage;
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
  const shown = sheet.itemEffects.filter(({ target, kind }) => kind === 'advantage' || !isSetByHand(target));
  const targets = [...new Set(shown.map(({ target }) => target))];
  const dormant = sheet.entries.flatMap((active) => (active.dormant ? [{ ...active, reason: active.dormant }] : []));
  const unmet = inactiveFeatures(sheet).filter(({ source }) => isItem(source.entry));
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
  ];
  return {
    ...(targets.length > 0
      ? { itemEffects: inBoth((locale) => targets.map((target) => effectLine(target, locale)).join('\n')) }
      : {}),
    ...(dormant.length + unmet.length > 0 ? { inactiveItems: inBoth((locale) => inactive(locale).join('\n')) } : {}),
  };
}
