import type { Entry, Roll } from '@lorewyrm/plugin-api';

import { armorClassText, itemTexts } from '../../src/item-texts.ts';
import { baseItemsOf, isCollective } from './base-items.ts';
import {
  damageText,
  goldValue,
  itemData,
  type ItemLocale,
  itemLocales,
  srdGoldValueByRarity,
  masteryText,
  none,
  propertiesText,
} from './item-values.ts';

type Kind = 'weapon' | 'armor' | 'ammunition';
type ById = ReadonlyMap<string, Entry>;

export const referenceKeys = { weapon: 'baseWeapon', armor: 'baseArmor', ammunition: 'baseAmmunition' } as const;

const summaryTexts = {
  en: {
    weapon: (damage: string, bonus: string) => `${damage} damage and ${bonus} to attack rolls`,
    mastery: 'Mastery',
    armor: (armorClass: string, bonus: string) => `Armor Class ${armorClass}, with the magic bonus of ${bonus}`,
    shield: (armorClass: string, bonus: string) =>
      `${armorClass} bonus to Armor Class (including the magic bonus of ${bonus}) while you hold it, but only if you have training with Shields`,
    ammunition: (bonus: string) =>
      `${bonus} to attack rolls and damage rolls made with it. Once it hits a target, it is no longer magical.`,
  },
  de: {
    weapon: (damage: string, bonus: string) => `${damage} und ${bonus} auf Angriffswürfe`,
    mastery: 'Beherrschung',
    armor: (armorClass: string, bonus: string) => `Rüstungsklasse ${armorClass}, mit dem magischen Bonus von ${bonus}`,
    shield: (armorClass: string, bonus: string) =>
      `Bonus von ${armorClass} auf die Rüstungsklasse (einschließlich des magischen Bonus von ${bonus}), solange du ihn hältst und mit Schilden vertraut bist`,
    ammunition: (bonus: string) =>
      `${bonus} auf Angriffs- und Schadenswürfe mit diesem Geschoss. Sobald es ein Ziel trifft, ist es nicht mehr magisch.`,
  },
};

export const slugOf = ({ id }: Entry) => id.slice(id.lastIndexOf(':') + 1);

export function inEveryLocale(textIn: (locale: ItemLocale) => string): Record<ItemLocale, string> {
  return Object.fromEntries(itemLocales.map((locale) => [locale, textIn(locale)])) as Record<ItemLocale, string>;
}

export function kindOf(base: Entry): Kind {
  if (base.type === 'weapon' || base.type === 'armor') return base.type;
  if (base.type === 'item' && base.tags?.includes('ammunition')) return 'ammunition';
  throw new Error(`${base.id} is no weapon, armor, or ammunition.`);
}

function firstLine(collective: Entry, base: Entry, bonus: number, locale: ItemLocale): string {
  const [line] = collective.description![locale]!.replaceAll('\u00a0', ' ').split('\n\n');
  const type = /^\*([^(]+) \(/.exec(line!)?.[1];
  const rarity = new RegExp(`(?:, or |, | or | oder )([^,()]+) \\(\\+${bonus}\\)`).exec(line!)?.[1];
  if (!type || !rarity) {
    throw new Error(`${collective.id}: the first line of the text in "${locale}" names no rarity for +${bonus}.`);
  }
  return `*${type} (${base.name[locale]}), ${rarity}*`;
}

function descriptionIn(collective: Entry, base: Entry, bonus: number, locale: ItemLocale): string {
  const rules = collective.description![locale]!.split('\n\n').slice(1);
  const ofBase = base.description![locale]!.split('\n\n').filter((paragraph) => paragraph.startsWith('**'));
  return [firstLine(collective, base, bonus, locale), ...rules, ...ofBase].join('\n\n');
}

export function dataOfBase(base: Entry, kind: Kind, bonus: number): Record<string, unknown> {
  const { category, cost: _, bundles: __, ...data } = base.data ?? {};
  switch (kind) {
    case 'weapon':
      return { ...data, baseCategory: category, ...(bonus ? { bonus } : {}) };
    case 'armor': {
      const key = category === 'shield' ? 'armorClassBonus' : 'baseArmorClass';
      return { ...data, baseCategory: category, [key]: (data[key] as number) + bonus };
    }
    case 'ammunition':
      return { ...data, ...(bonus ? { bonus } : {}) };
  }
}

export function withBonus(roll: Roll, bonus: number): Roll {
  if (roll.type !== 'attack') return roll;
  return {
    ...roll,
    bonus: (roll.bonus ?? 0) + bonus,
    ...(roll.damage ? { damage: roll.damage.map((part) => ({ ...part, bonus: (part.bonus ?? 0) + bonus })) } : {}),
  };
}

function summaryIn(variant: Entry, kind: Kind, bonus: number, locale: ItemLocale, byId: ById): string {
  const texts = summaryTexts[locale];
  const added = `+${bonus}`;
  if (kind === 'ammunition') return texts.ammunition(added);
  if (kind === 'weapon') {
    const properties = propertiesText(variant, locale, byId);
    const mastery = masteryText(variant, locale);
    const start = texts.weapon(damageText(variant, locale), added);
    return [
      `${start}${properties === none ? '' : `; ${properties}`}.`,
      ...(mastery === none ? [] : [`${texts.mastery}: ${mastery}.`]),
    ].join(' ');
  }
  const { baseCategory, strength, stealthDisadvantage, ...armor } = variant.data as {
    baseCategory: string;
    strength?: number;
    stealthDisadvantage?: boolean;
  };
  const armorClass = armorClassText({ ...armor, category: baseCategory }, locale)!;
  const words = itemTexts(locale);
  return [
    baseCategory === 'shield' ? texts.shield(armorClass, added) : texts.armor(armorClass, added),
    ...(strength === undefined ? [] : [words.strength(strength).replace(/\.$/, '')]),
    ...(stealthDisadvantage ? [words.stealthDisadvantage] : []),
  ]
    .join('; ')
    .concat('.');
}

function variantOf(collective: Entry, base: Entry, bonus: number, byId: ById): Entry {
  const kind = kindOf(base);
  const rarities = collective.data!.rarity as string[];
  const rarity = rarities[bonus - 1]!;
  const { cost } = itemData(base);
  const { consumable, craftedBy, pieces } = collective.data!;
  const variant: Entry = {
    id: `dnd-2024:magic-item:${slugOf(base)}-${bonus}`,
    type: 'magic-item',
    unlisted: true,
    name: inEveryLocale((locale) => `${base.name[locale]} +${bonus}`),
    description: inEveryLocale((locale) => descriptionIn(collective, base, bonus, locale)),
    tags: [
      ...new Set([
        ...(collective.tags ?? []).filter((tag) => !rarities.includes(tag)),
        rarity,
        ...(base.tags ?? []),
      ]),
    ],
    data: {
      ...dataOfBase(base, kind, bonus),
      category: collective.data!.category,
      subtype: base.name.en,
      rarity,
      attunement: collective.data!.attunement,
      base: collective.id,
      [referenceKeys[kind]]: base.id,
      ...(consumable ? { consumable } : {}),
      ...(pieces ? { pieces } : {}),
      ...(craftedBy ? { craftedBy } : {}),
      ...(cost && kind !== 'ammunition'
        ? { cost: { amount: goldValue(cost, srdGoldValueByRarity[rarity]!), currency: 'gp' } }
        : {}),
    },
    ...(base.rolls ? { rolls: base.rolls.map((roll) => withBonus(roll, bonus)) } : {}),
  };
  return { ...variant, summary: inEveryLocale((locale) => summaryIn(variant, kind, bonus, locale, byId)) };
}

export function magicVariants(entries: readonly Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const variants = entries
    .filter(isCollective)
    .flatMap((collective) =>
      baseItemsOf(collective, entries).flatMap((base) =>
        (collective.data!.rarity as string[]).map((_, index) => variantOf(collective, base, index + 1, byId)),
      ),
    );
  const taken = new Set(byId.keys());
  for (const { id, data } of variants) {
    if (taken.has(id)) throw new Error(`${id}: the variant of ${String(data!.base)} has the id of another entry.`);
    taken.add(id);
  }
  return variants;
}
