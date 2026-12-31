import type { DamageRoll, Entry, Grant, Roll } from '@lorewyrm/plugin-api';

import { baseItemsOf, isCollective } from './base-items.ts';
import type { ItemLocale } from './item-values.ts';
import { dataOfBase, inEveryLocale, referenceKeys, slugOf, withBonus } from './magic-variants.ts';

const quarterstaff = 'dnd-2024:weapon:quarterstaff';

type BothTexts = Record<ItemLocale, string>;
type Extra = { dice: string; damageType?: string };

type Kind = {
  slug: string;
  label: BothTexts;
  name?: BothTexts;
  rarity: string;
  summary: BothTexts;
  rolls?: Roll[];
  grants?: Grant[];
  valueRules?: object[];
  data?: Record<string, unknown>;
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
  en: { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', 'very-rare': 'Very Rare', legendary: 'Legendary' },
  de: {
    common: 'gewöhnlich',
    uncommon: 'ungewöhnlich',
    rare: 'selten',
    'very-rare': 'sehr selten',
    legendary: 'legendär',
  },
};

function openRarityIn(locale: ItemLocale, varies: string, or: string): RegExp {
  const rarity = `(?:${Object.values(rarityNames[locale]).join('|')}) \\([^)]*\\)`;
  return new RegExp(`, (?:${varies}|${rarity}(?:(?:, ${or} |, | ${or} )${rarity})+)`);
}

const openRarity = {
  en: openRarityIn('en', 'Rarity Varies', 'or'),
  de: openRarityIn('de', 'Seltenheit variiert', 'oder'),
};

function withoutMagic(data: Entry['data']): Record<string, unknown> {
  const { magic: _, ...rest } = data ?? {};
  return rest;
}

function magicOf({ data }: Entry): Magic {
  return (data?.magic ?? {}) as Magic;
}

// Why: by the SRD a rod, a staff, and a wand is an Arcane Focus and a staff also a Quarterstaff, unless its text says otherwise.
function asFocus(entry: Entry): Entry {
  const category = String(entry.data?.category);
  if (entry.type !== 'magic-item' || !['rod', 'staff', 'wand'].includes(category)) return entry;
  const magic = category === 'staff' ? { magic: { base: quarterstaff, ...magicOf(entry) } } : {};
  return { ...entry, data: { spellcastingFocus: ['arcane'], ...entry.data, ...magic } };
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

const headingPattern = /^(\*{2,3})([^*]+?)(?: \([^)]*\))?[.:]\*{2,3}/;
const titlePattern = /^(\*\*)([^*]+)\*\*$/;

function ownParagraphs(text: string, own: ReadonlySet<string>, all: ReadonlySet<string>): string[] {
  let skippedStars = 0;
  return text.split('\n\n').filter((paragraph, index, paragraphs) => {
    const title = titlePattern.exec(paragraph);
    const [, stars = '', heading = ''] = title ?? headingPattern.exec(paragraph) ?? [];
    const name = heading.toLowerCase();
    if (all.has(name)) skippedStars = own.has(name) ? 0 : stars.length;
    else if (title ? paragraphs[index + 1]?.startsWith('|') : stars && stars.length >= skippedStars) skippedStars = 0;
    return !skippedStars;
  });
}

const headingsOf = ({ label, name }: Kind, locale: ItemLocale) =>
  [label, name].flatMap((text) => (text ? [text[locale].toLowerCase()] : []));

function isOpenRarity({ data }: Entry): boolean {
  return Array.isArray(data?.rarity) || data?.rarity === 'rarity-varies';
}

function descriptionOfKind(stem: Entry, kind: Kind, kinds: readonly Kind[], locale: ItemLocale): string {
  const [line, ...rules] = ownParagraphs(
    stem.description![locale]!.replaceAll('\u00a0', ' '),
    new Set(headingsOf(kind, locale)),
    new Set(kinds.flatMap((other) => headingsOf(other, locale))),
  );
  if (isOpenRarity(stem) && !openRarity[locale].test(line!)) {
    throw new Error(`${stem.id}: the first line of the text in "${locale}" has no open rarity to replace: ${line}`);
  }
  return [line!.replace(openRarity[locale], `, ${rarityNames[locale][kind.rarity]}`), ...rules].join('\n\n');
}

function nameOfKind(collective: Entry, stem: Entry, { label, name }: Kind): BothTexts {
  return (
    name ??
    inEveryLocale((locale) => {
      const ofStem = stem.name[locale]!;
      return stem.id === collective.id
        ? `${ofStem} (${label[locale]})`
        : ofStem.replace(/\)$/, `, ${label[locale]})`);
    })
  );
}

function variantOfKind(collective: Entry, stem: Entry, kind: Kind, kinds: readonly Kind[]): Entry {
  const { slug, rarity, summary, grants, valueRules, data } = kind;
  const rarities = Object.keys(rarityNames.en);
  const variant: Entry = {
    ...stem,
    id: `${stem.id.replace(/-1-2-or-3$/, '')}-${slug}`,
    unlisted: true,
    name: nameOfKind(collective, stem, kind),
    description: inEveryLocale((locale) => descriptionOfKind(stem, kind, kinds, locale)),
    summary,
    tags: [...(stem.tags ?? []).filter((tag) => tag !== 'rarity-varies' && !rarities.includes(tag)), rarity],
    ...(grants ? { grants } : {}),
    ...(kind.rolls ? { rolls: kind.rolls } : {}),
    data: {
      ...withoutMagic(stem.data),
      rarity,
      base: collective.id,
      ...(valueRules ? { valueRules } : {}),
      ...data,
    },
  };
  const { rolls, ...withoutRolls } = variant;
  return rolls?.length ? variant : withoutRolls;
}

function itemOnBase(entry: Entry, byId: ReadonlyMap<string, Entry>): Entry {
  const base = entry.data?.baseWeapon;
  return typeof base === 'string' ? onBase(entry, baseOf(entry, base, byId)) : entry;
}

function baseOf(entry: Entry, base: string, byId: ReadonlyMap<string, Entry>): Entry {
  const found = byId.get(base);
  if (!found) throw new Error(`${entry.id}: there is no ${base}, which it names as its base.`);
  return found;
}

function builtFrom(entry: Entry, entries: readonly Entry[], byId: ReadonlyMap<string, Entry>): Entry[] {
  const { base } = magicOf(entry);
  if (base !== undefined) return [onBase(entry, baseOf(entry, base, byId))];
  const plain = { ...entry, data: withoutMagic(entry.data) };
  if (isCollective(entry)) return [plain];
  const bases = baseItemsOf(entry, entries).filter(({ type }) => type === 'weapon' || type === 'armor');
  const [only] = bases;
  if (only && bases.length === 1) return [onBase(entry, only)];
  return [plain, ...bases.map((item) => variantOnBase(entry, item))];
}

export function magicKinds(entries: readonly Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return entries.map(asFocus).flatMap((entry): Entry[] => {
    if (entry.type === 'item') return [itemOnBase(entry, byId)];
    if (entry.type !== 'magic-item') return [entry];
    const { kinds = [] } = magicOf(entry);
    if (kinds.length === 0 && isOpenRarity(entry) && !isCollective(entry)) {
      throw new Error(`${entry.id}: its rarity is open, so it needs kinds or a subtype that names its base items.`);
    }
    const built = builtFrom(entry, entries, byId);
    const stems = built.length > 1 ? built.slice(1) : built;
    return [...built, ...stems.flatMap((stem) => kinds.map((kind) => variantOfKind(entry, stem, kind, kinds)))];
  });
}
