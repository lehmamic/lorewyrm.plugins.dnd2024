import type { DamageRoll, Entry, Grant, Roll } from '@lorewyrm/plugin-api';

import { baseItemsOf, isCollective } from './base-items.ts';
import type { ItemLocale } from './item-values.ts';
import { dataOfBase, inEveryLocale, referenceKeys, slugOf, withBonus } from './magic-variants.ts';

type BothTexts = Record<ItemLocale, string>;
type Extra = { dice: string; damageType?: string };

type Kind = {
  slug: string;
  label: BothTexts;
  name?: BothTexts;
  rarity: string;
  summary: BothTexts;
  grants?: Grant[];
  valueRules?: object[];
};

type Magic = {
  base?: string;
  bonus?: number;
  extraDamage?: Extra[];
  damageType?: string;
  properties?: string[];
  range?: { normal: number; long: number };
  without?: string[];
  proficientWith?: string[];
  kinds?: Kind[];
};

const rarityNames: Record<ItemLocale, Record<string, string>> = {
  en: { uncommon: 'Uncommon', rare: 'Rare', 'very-rare': 'Very Rare', legendary: 'Legendary' },
  de: { uncommon: 'ungewöhnlich', rare: 'selten', 'very-rare': 'sehr selten', legendary: 'legendär' },
};

const openRarity = {
  en: /, (?:Rarity Varies|Uncommon \(\+1\), .* \(\+3\))/,
  de: /, (?:Seltenheit variiert|ungewöhnlich \(\+1\), .* \(\+3\))/,
};

function withoutMagic(data: Entry['data']): Record<string, unknown> {
  const { magic: _, ...rest } = data ?? {};
  return rest;
}

function magicOf({ data }: Entry): Magic {
  return (data?.magic ?? {}) as Magic;
}

function attackOf(
  roll: Roll,
  { bonus = 0, extraDamage = [], damageType, properties = [], proficientWith, without = [] }: Magic,
): Roll {
  if (roll.type !== 'attack') return roll;
  const attack = bonus ? withBonus(roll, bonus) : roll;
  if (attack.type !== 'attack') return attack;
  const [first, ...others] = attack.damage ?? [];
  const shared = {
    ...(properties.includes('finesse') ? { finesse: true } : {}),
    ...(without.includes('ammunition') ? { ownAmmunition: true } : {}),
  };
  const normal = first && { ...first, ...(damageType ? { damageType } : {}), data: { ...first.data, ...shared } };
  const extra = extraDamage.map(
    ({ dice, damageType: type = normal?.damageType }, index): DamageRoll => ({
      id: `extra-${index + 1}`,
      type: 'damage',
      dice,
      ...(type ? { damageType: type } : {}),
    }),
  );
  return {
    ...attack,
    data: { ...attack.data, ...shared, ...(proficientWith ? { proficientWith } : {}) },
    damage: [...(normal ? [normal] : []), ...others, ...extra],
  };
}

function ownRolls({ rolls = [], data }: Entry): Roll[] {
  const unarmed = ((data?.valueRules ?? []) as (Extra & { kind: string })[]).filter(({ kind }) => kind === 'unarmed');
  const counted = [...(magicOf({ data } as Entry).extraDamage ?? []), ...unarmed];
  const left = [...rolls];
  for (const { dice, damageType } of counted) {
    const index = left.findIndex((roll) => roll.type === 'damage' && roll.dice === dice && roll.damageType === damageType);
    if (index >= 0) left.splice(index, 1);
  }
  return left;
}

function onBase(item: Entry, base: Entry): Entry {
  const magic = magicOf(item);
  const { bonus = 0, properties = [], range, without = [] } = magic;
  const kind = base.type === 'weapon' ? 'weapon' : 'armor';
  const ofBase = Object.fromEntries(
    Object.entries(dataOfBase(base, kind, bonus)).filter(([key]) => !without.includes(key)),
  );
  const known = (ofBase.properties ?? []) as string[];
  const all = [...known, ...properties.filter((property) => !known.includes(property))];
  return {
    ...item,
    tags: [...new Set([...(item.tags ?? []), ...(base.tags ?? [])])],
    data: {
      ...ofBase,
      ...(all.length > 0 ? { properties: all } : {}),
      ...(range ? { range } : {}),
      ...withoutMagic(item.data),
      [referenceKeys[kind]]: base.id,
    },
    rolls: [...(base.rolls ?? []).map((roll) => attackOf(roll, magic)), ...ownRolls(item)],
  };
}

function variantOnBase(collective: Entry, base: Entry): Entry {
  const { en, de } = collective.name;
  const variant = onBase(collective, base);
  return {
    ...variant,
    id: `${collective.id}-${slugOf(base)}`,
    unlisted: true,
    name: { en: `${en} (${base.name.en})`, de: `${de} (${base.name.de})` },
    description: inEveryLocale((locale) => {
      const [line, ...rules] = collective.description![locale]!.split('\n\n');
      const ofBase = base.description![locale]!.split('\n\n').filter((paragraph) => paragraph.startsWith('**'));
      return [line!.replace(/\(.*?\)/, `(${base.name[locale]})`), ...rules, ...ofBase].join('\n\n');
    }),
    data: { ...variant.data, subtype: base.name.en, base: collective.id },
  };
}

const headingPattern = /^\*{2,3}([^*]+?)(?: \([^)]*\))?[.:]\*{2,3}/;

function ownParagraphs(text: string, own: string, all: ReadonlySet<string>): string[] {
  let isOther = false;
  return text.split('\n\n').filter((paragraph) => {
    const heading = headingPattern.exec(paragraph)?.[1]?.toLowerCase();
    if (heading !== undefined) isOther = heading !== own && all.has(heading);
    return !isOther;
  });
}

function variantOfKind(collective: Entry, kind: Kind, kinds: readonly Kind[]): Entry {
  const { slug, label, name, rarity, summary, grants, valueRules } = kind;
  const rarities = Object.keys(rarityNames.en);
  return {
    ...collective,
    id: `${collective.id.replace(/-1-2-or-3$/, '')}-${slug}`,
    unlisted: true,
    name: name ?? inEveryLocale((locale) => `${collective.name[locale]} (${label[locale]})`),
    description: inEveryLocale((locale) => {
      const headings = new Set(kinds.map((other) => other.label[locale].toLowerCase()));
      const [line, ...rules] = ownParagraphs(
        collective.description![locale]!.replaceAll('\u00a0', ' '),
        label[locale].toLowerCase(),
        headings,
      );
      return [line!.replace(openRarity[locale], `, ${rarityNames[locale][rarity]}`), ...rules].join('\n\n');
    }),
    summary,
    tags: [...(collective.tags ?? []).filter((tag) => tag !== 'rarity-varies' && !rarities.includes(tag)), rarity],
    ...(grants ? { grants } : {}),
    data: {
      ...withoutMagic(collective.data),
      rarity,
      base: collective.id,
      ...(valueRules ? { valueRules } : {}),
    },
  };
}

export function magicKinds(entries: readonly Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return entries.flatMap((entry): Entry[] => {
    if (entry.type !== 'magic-item') return [entry];
    const { base, kinds = [] } = magicOf(entry);
    if (base !== undefined) {
      const found = byId.get(base);
      if (!found) throw new Error(`${entry.id}: there is no ${base}, which it names as its base.`);
      return [onBase(entry, found)];
    }
    const plain = { ...entry, data: withoutMagic(entry.data) };
    if (kinds.length > 0) return [plain, ...kinds.map((kind) => variantOfKind(entry, kind, kinds))];
    if (isCollective(entry)) return [plain];
    const bases = baseItemsOf(entry, entries).filter(({ type }) => type === 'weapon' || type === 'armor');
    const [only] = bases;
    if (only && bases.length === 1) return [onBase(entry, only)];
    return [plain, ...bases.map((item) => variantOnBase(entry, item))];
  });
}

