import type {
  CraftingRecipe,
  CraftingRequirement,
  Entry,
  EntryFilter,
  EntryId,
  HostApiV1,
  LocalizedText,
  PluginV1,
} from '@lorewyrm/plugin-api';

import { withinLimit } from './armor-texts';
import { type ActiveCharacter, activeCharacter, entriesOfTypes, idsWithRole, proficiencyFactor } from './character';
import { copperOf, isPrice, type Price, priceOfCopper, priceTerms, priceText } from './coins';
import { type CraftingTexts, craftingTexts, oneOf } from './crafting-texts';
import { fitsFilter } from './entry-filter';
import { equippedCharacter } from './stats';
import { skillId, systemId } from './tables';

type Bundle = { count: number; cost: Price; for?: LocalizedText };

type ItemData = {
  cost?: Partial<Price>;
  unsoldPrice?: Partial<Price>;
  bundles?: Bundle[];
  base?: EntryId;
  crafting?: { cost: Price; days: number };
  scrollLevel?: number;
  craftedBy?: CraftedBy;
};

type CraftedBy = { creatures: LocalizedText; ids?: EntryId[] };

type MagicItemData = {
  category?: string;
  rarity?: string | string[];
  baseWeapon?: EntryId;
  baseArmor?: EntryId;
  baseAmmunition?: EntryId;
  baseItem?: EntryId;
  consumable?: boolean;
  pieces?: number;
  casts?: EntryId[];
};

type ToolData = { crafts?: EntryFilter[]; craftsMagic?: string[] };

type NeededTool =
  | { kind: 'one-of'; tools: readonly [Entry, ...Entry[]] }
  | { kind: 'by-kind'; tools: readonly [Entry, ...Entry[]] }
  | { kind: 'game-master' };

type Context = {
  host: HostApiV1;
  language: 'en' | 'de';
  texts: CraftingTexts;
  find: ActiveCharacter['find'];
  tools: readonly Entry[];
  heldTools: ReadonlySet<string>;
  prepared: ReadonlySet<string>;
  owned: ReadonlySet<string>;
  isProficient: (id: string) => boolean;
};

type Terms = { gold: number; days: number };

const termsByRarity: Partial<Record<string, Terms>> = {
  common: { gold: 50, days: 5 },
  uncommon: { gold: 200, days: 10 },
  rare: { gold: 2000, days: 50 },
  'very-rare': { gold: 20000, days: 125 },
  legendary: { gold: 100000, days: 250 },
};

const termsByScrollLevel: readonly Terms[] = [
  { gold: 15, days: 1 },
  { gold: 25, days: 1 },
  { gold: 100, days: 3 },
  { gold: 150, days: 5 },
  { gold: 1000, days: 10 },
  { gold: 1500, days: 25 },
  { gold: 10000, days: 40 },
  { gold: 12500, days: 50 },
  { gold: 15000, days: 60 },
  { gold: 50000, days: 120 },
];

// Why: the host finds an entry only by its id, so the plugin names the tools of the SRD that make something. A tool of
// a content pack counts as soon as the character has it.
const craftingTools = [
  'alchemists-supplies',
  'brewers-supplies',
  'calligraphers-supplies',
  'carpenters-tools',
  'cartographers-tools',
  'cobblers-tools',
  'cooks-utensils',
  'disguise-kit',
  'glassblowers-tools',
  'herbalism-kit',
  'jewelers-tools',
  'leatherworkers-tools',
  'masons-tools',
  'painters-supplies',
  'poisoners-kit',
  'potters-tools',
  'smiths-tools',
  'tinkers-tools',
  'weavers-tools',
  'woodcarvers-tools',
].map((slug) => `${systemId}:tool:${slug}`);

const consumableCategories = ['potion', 'scroll'];
const preparedRoles = ['cantrip', 'prepared', 'always-prepared'];
const arcana = skillId('arcana');
const copperPerGold = 100;
const copperPerDay = 10 * copperPerGold;
const textLimit = 500;

const itemDataOf = ({ data }: Entry) => (data ?? {}) as ItemData;
const toolDataOf = ({ data }: Entry) => (data ?? {}) as ToolData;

function contextOf(active: ActiveCharacter, host: HostApiV1): Context {
  const { entries, inventory } = equippedCharacter(active);
  const { find } = active;
  const language = host.locale.split('-')[0] === 'de' ? 'de' : 'en';
  const held = Object.values(inventory).flatMap((item) =>
    'entry' in item && find(item.entry)?.type === 'tool' ? item.entry : [],
  );
  const own = entriesOfTypes(entries, ['tool']).map(({ entry }) => entry.id);
  return {
    host,
    language,
    texts: craftingTexts(language),
    find,
    tools: [...new Set([...craftingTools, ...own, ...held])].flatMap((id) => find(id) ?? []),
    heldTools: new Set(held),
    prepared: new Set(idsWithRole(entries, preparedRoles)),
    owned: new Set(entries.map(({ entry }) => entry.id)),
    isProficient: (id) => proficiencyFactor(entries, id) > 0,
  };
}

function crafts(tool: Entry, item: Entry): boolean {
  const { base } = itemDataOf(item);
  return !!toolDataOf(tool).crafts?.some(
    (filter) => fitsFilter(item, filter) || (base !== undefined && !!filter.ids?.includes(base)),
  );
}

function neededTool(kind: 'one-of' | 'by-kind', [first, ...more]: readonly Entry[]): NeededTool {
  return first ? { kind, tools: [first, ...more] } : { kind: 'game-master' };
}

function namesOf(entries: readonly Entry[], { host, texts }: Context): string {
  return oneOf(
    entries.map(({ name }) => host.localize(name)),
    texts,
  );
}

function toolRequirements(needed: NeededTool, context: Context): CraftingRequirement[] {
  const { texts, isProficient, heldTools } = context;
  if (needed.kind === 'game-master') {
    return [{ text: texts.gameMasterTool, met: true }];
  }
  const { kind, tools } = needed;
  if (kind === 'by-kind') {
    return [{ text: texts.toolByKind(namesOf(tools, context)), met: tools.some(({ id }) => isProficient(id)) }];
  }
  const known = tools.filter(({ id }) => isProficient(id));
  const usable = known.length > 0 ? known : tools;
  return [
    { text: texts.proficiency(namesOf(usable, context)), met: known.length > 0 },
    { text: texts.atHand(namesOf(usable, context)), met: usable.some(({ id }) => heldTools.has(id)) },
  ];
}

function helpersFor(days: number, who: string, { texts }: Context): Pick<CraftingRecipe, 'helpers'> {
  return days > 1 ? { helpers: { pace: [2], note: texts.helper(who) } } : {};
}

function makingOf({ cost }: Pick<Bundle, 'cost'>) {
  const worth = copperOf(cost);
  return { cost: priceOfCopper(Math.floor(worth / 2)), days: Math.max(1, Math.ceil(worth / copperPerDay)) };
}

function bundlesOf(entry: Entry): Bundle[] {
  const { cost, unsoldPrice, bundles = [] } = itemDataOf(entry);
  const price = cost ?? unsoldPrice;
  return price ? (isPrice(price) ? [{ count: 1, cost: price }] : []) : bundles.filter((bundle) => isPrice(bundle.cost));
}

function bundleNotes([first, ...others]: readonly Bundle[], { host, language, texts }: Context): string[] {
  if (!first || others.length === 0) {
    return [];
  }
  return [
    texts.bundle(first.count, host.localize(first.for)),
    ...others.map((bundle) => {
      const { cost, days } = makingOf(bundle);
      return texts.otherBundle(bundle.count, host.localize(bundle.for), priceText(cost, language), days);
    }),
  ];
}

function plainRecipe(entry: Entry, context: Context): CraftingRecipe | undefined {
  const { tools, texts } = context;
  const fixed = itemDataOf(entry).crafting;
  const bundles = fixed ? [] : bundlesOf(entry);
  const [bundle] = bundles;
  if (!fixed && !bundle) {
    return undefined;
  }
  const { cost, days } = fixed ?? makingOf(bundle!);
  const quantity = bundle?.count ?? 1;
  return {
    requirements: toolRequirements(neededTool('one-of', tools.filter((tool) => crafts(tool, entry))), context),
    cost: priceTerms(cost),
    days,
    ...helpersFor(days, texts.helperTool, context),
    ...(quantity > 1 ? { quantity } : {}),
    note: [...bundleNotes(bundles, context), texts.materials].join(' '),
  };
}

function scrollRecipe(entry: Entry, level: number, context: Context): CraftingRecipe | undefined {
  const { host, texts, find, tools, prepared, isProficient } = context;
  const terms = termsByScrollLevel[level];
  if (!terms) {
    return undefined;
  }
  const scribing = tools.filter((tool) => crafts(tool, entry));
  const spells = [...prepared]
    .flatMap((id) => find(id) ?? [])
    .filter(({ data }) => data?.level === level)
    .map(({ name }) => host.localize(name));
  const wanted = texts.preparedOfLevel(level);
  return {
    requirements: [
      {
        text: scribing.length > 0 ? texts.arcanaOr(namesOf(scribing, context)) : texts.arcana,
        met: isProficient(arcana) || scribing.some(({ id }) => isProficient(id)),
      },
      {
        text: withinLimit(spells.length > 0 ? `${wanted}: ${spells.join(', ')}` : wanted, textLimit),
        met: spells.length > 0,
      },
    ],
    cost: priceTerms({ amount: terms.gold, currency: 'gp' }),
    days: terms.days,
    note: `${texts.components} ${texts.materials}`,
  };
}

function toolOfMagicItem(category: string | undefined, base: Entry | undefined, { tools }: Context): NeededTool {
  const ofCategory = tools.filter((tool) => category !== undefined && toolDataOf(tool).craftsMagic?.includes(category));
  switch (category) {
    case 'armor':
    case 'weapon':
      return base
        ? neededTool('one-of', ofCategory.filter((tool) => crafts(tool, base)))
        : neededTool('by-kind', ofCategory);
    case 'wondrous-item':
      return neededTool('one-of', tools.filter((tool) => ofCategory.includes(tool) || (base && crafts(tool, base))));
    default:
      return neededTool('one-of', ofCategory);
  }
}

function copperOfBase(base: Entry, pieces: number): number {
  const [bundle] = bundlesOf(base);
  return bundle ? Math.ceil((copperOf(bundle.cost) * pieces) / bundle.count) : 0;
}

function magicRecipe(entry: Entry, context: Context): CraftingRecipe | undefined {
  const { host, language, texts, find, prepared, isProficient } = context;
  const data = (entry.data ?? {}) as MagicItemData;
  const { category, rarity, pieces = 1, casts = [] } = data;
  const terms = typeof rarity === 'string' ? termsByRarity[rarity] : undefined;
  if (!terms) {
    return undefined;
  }
  const isHalved = data.consumable === true || consumableCategories.includes(category ?? '');
  const copper = (terms.gold * copperPerGold) / (isHalved ? 2 : 1);
  const days = Math.floor(terms.days / (isHalved ? 2 : 1));
  const baseId = data.baseWeapon ?? data.baseArmor ?? data.baseAmmunition ?? data.baseItem;
  const base = (baseId && find(baseId)) || undefined;
  const ofBase = base ? copperOfBase(base, pieces) : 0;
  const isOpenBase = !base && ['armor', 'weapon', 'wondrous-item'].includes(category ?? '');
  const spells = casts.flatMap((id) => find(id) ?? []);
  const moneyText = (amount: number) => priceText(priceOfCopper(amount), language);
  return {
    requirements: [
      { text: texts.arcana, met: isProficient(arcana) },
      ...toolRequirements(toolOfMagicItem(category, base, context), context),
      ...spells.map(({ id, name }) => ({ text: texts.prepared(host.localize(name)), met: prepared.has(id) })),
    ],
    cost: priceTerms(priceOfCopper(copper + ofBase)),
    days,
    ...helpersFor(days, texts.helperMagic, context),
    ...(pieces > 1 ? { quantity: pieces } : {}),
    note: [
      ...(base && ofBase > 0 ? [texts.base(host.localize(base.name), moneyText(ofBase), moneyText(copper))] : []),
      ...(isOpenBase ? [texts.openBase] : []),
      ...(isOpenBase && category === 'wondrous-item' ? [texts.openTool] : []),
      ...(spells.length > 0 ? [texts.everyDay] : []),
      texts.magicMaterials,
    ].join(' '),
  };
}

function creatorRequirement({ creatures, ids = [] }: CraftedBy, { host, texts, owned }: Context): CraftingRequirement {
  return {
    text: withinLimit(texts.craftedOnlyBy(host.localize(creatures)), textLimit),
    met: ids.some((id) => owned.has(id)),
  };
}

function recipeByKind(entry: Entry, context: Context): CraftingRecipe | undefined {
  const { scrollLevel, crafting: fixed } = itemDataOf(entry);
  if (scrollLevel !== undefined) {
    return scrollRecipe(entry, scrollLevel, context);
  }
  return entry.type === 'magic-item' && !fixed ? magicRecipe(entry, context) : plainRecipe(entry, context);
}

function recipeOf(entry: Entry, context: Context): CraftingRecipe | undefined {
  const recipe = recipeByKind(entry, context);
  const { craftedBy } = itemDataOf(entry);
  return recipe && craftedBy
    ? { ...recipe, requirements: [creatorRequirement(craftedBy, context), ...(recipe.requirements ?? [])] }
    : recipe;
}

export const crafting: NonNullable<PluginV1['crafting']> = ({ character, entries }, host) => {
  const context = contextOf(activeCharacter(character, host, { isTolerant: true }), host);
  return Object.fromEntries(
    entries.flatMap((id) => {
      const entry = context.find(id);
      const recipe = entry ? recipeOf(entry, context) : undefined;
      return recipe ? [[id, recipe] as const] : [];
    }),
  );
};
