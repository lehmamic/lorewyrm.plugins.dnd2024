import type {
  CraftingPrice,
  CraftingRequirement,
  Entry,
  EntryId,
  FacilityOrder,
  FacilitySize,
  FacilityTerms,
  HoldingYield,
  HostApiV1,
  LocalizedText,
  PluginV1,
  Prerequisite,
} from '@lorewyrm/plugin-api';
import { meetsPrerequisite } from '@lorewyrm/plugin-api';

import { type ActiveCharacter, activeCharacter, characterLevel } from './character';
import { ownedOf } from './choices';
import { flattened, prerequisiteNoteOf, requirementText } from './prerequisites';

const characterValues = { cp: 'copper', sp: 'silver', ep: 'electrum', gp: 'gold', pp: 'platinum' } as const;

type Coin = keyof typeof characterValues;

type Price = { amount: number; currency: Coin };

type YieldData =
  | Exclude<HoldingYield, { money: unknown }>
  | { money: number | string; times?: number; currency: Coin };

type BuildTerms = { cost?: Price; days?: number };
type SizeData = { id: string; enlarge?: BuildTerms } & BuildTerms;
type KindSize = SizeData & { name: LocalizedText; squares?: number };

type Kind = {
  id: string;
  name: LocalizedText;
  counts?: { level: number; max: number }[];
  copies?: number;
  sizes: KindSize[];
};

type OrderData = {
  id: string;
  name?: LocalizedText;
  description?: LocalizedText;
  level?: number;
  days?: number;
  cost?: Price;
  yields?: YieldData[];
};

type FacilityOrderData = OrderData & { activity?: string; sizes?: string[] };

type BastionRulesData = {
  level: number;
  turnDays: number;
  note?: LocalizedText;
  kinds: Kind[];
  orders?: OrderData[];
  events?: EntryId[];
};

type BastionFacilityData = {
  level?: number;
  kind?: string;
  cost?: Price;
  squares?: number;
  buildDays?: number;
  activities?: string[];
  copies?: number;
  sizes?: SizeData[];
  orders?: FacilityOrderData[];
};

const free: Price = { amount: 0, currency: 'gp' };

const notChecked: LocalizedText = { en: 'The sheet does not check it.', de: 'Der Bogen prüft sie nicht.' };

type Context = {
  rules: BastionRulesData;
  level: number;
  host: HostApiV1;
  active: () => ActiveCharacter;
};

function firstOfEachId<T extends { id: string }>(items: readonly T[]): T[] {
  return items.filter((item, index) => items.findIndex(({ id }) => id === item.id) === index);
}

function priceTerms({ amount, currency }: Price): CraftingPrice {
  return { amount, currency: characterValues[currency] };
}

function yieldTerms(given: YieldData): HoldingYield {
  if (!('money' in given)) {
    return given;
  }
  const { money, times, currency } = given;
  return { money, ...(times === undefined ? {} : { times }), currency: characterValues[currency] };
}

function levelRequirement(min: number, { level, host }: Context): CraftingRequirement {
  const text = requirementText({ prerequisites: { value: 'level', min } }, { find: () => undefined });
  return { text: host.localize(text), met: level >= min };
}

function prerequisiteRequirements(prerequisites: Prerequisite, { host, active }: Context): CraftingRequirement[] {
  const found = active();
  const owned = ownedOf(found, found.level);
  return flattened([prerequisites]).map((part) => ({
    text: host.localize(requirementText({ prerequisites: part }, { find: (id) => found.find(id) ?? undefined })),
    met: meetsPrerequisite(part, owned),
  }));
}

function noteRequirement(note: LocalizedText, { host }: Context): CraftingRequirement {
  const text = requirementText({ note }, { find: () => undefined });
  return { text: `${host.localize(text)} ${host.localize(notChecked)}`, met: true };
}

function requirementsOf(entry: Entry, { level }: BastionFacilityData, context: Context): CraftingRequirement[] {
  const note = prerequisiteNoteOf(entry);
  return [
    ...(level === undefined ? [] : [levelRequirement(level, context)]),
    ...(entry.prerequisites ? prerequisiteRequirements(entry.prerequisites, context) : []),
    ...(note ? [noteRequirement(note, context)] : []),
  ];
}

function sizesOf(kind: Kind, { sizes: own, squares, cost, buildDays }: BastionFacilityData): FacilitySize[] {
  const all = firstOfEachId(kind.sizes);
  const offered = all.filter((size) =>
    own
      ? own.some(({ id }) => id === size.id)
      : squares === undefined || size.squares === undefined || size.squares <= squares,
  );
  return offered.map((size, index) => {
    const override = own?.find(({ id }) => id === size.id);
    const isSmallest = index === 0;
    // Why: the price of the rules leads from the size before, so it would be wrong after a skipped size.
    const isNextSize = all[all.indexOf(size) - 1] === offered[index - 1];
    const enlarge = isSmallest ? undefined : (override?.enlarge ?? (isNextSize ? size.enlarge : undefined));
    return {
      id: size.id,
      name: size.name,
      cost: priceTerms(override?.cost ?? (isSmallest ? cost : undefined) ?? size.cost ?? free),
      days: override?.days ?? (isSmallest ? buildDays : undefined) ?? size.days ?? 0,
      ...(enlarge ? { enlarge: { cost: priceTerms(enlarge.cost ?? free), days: enlarge.days ?? 0 } } : {}),
    };
  });
}

function orderData({ activities = [], orders: own = [] }: BastionFacilityData, { rules }: Context): FacilityOrderData[] {
  const ofRules = new Map(firstOfEachId(rules.orders ?? []).map((order) => [order.id, order]));
  const activityOf = ({ activity, id }: FacilityOrderData) => activity ?? id;
  const completed = (order: FacilityOrderData): FacilityOrderData => {
    const base = ofRules.get(activityOf(order));
    return {
      id: order.id,
      name: order.name ?? base?.name,
      description: order.description ?? base?.description,
      level: order.level ?? base?.level,
      days: order.days ?? base?.days,
      cost: order.cost ?? base?.cost,
      yields: order.yields ?? base?.yields,
      sizes: order.sizes,
    };
  };
  const ofActivities = activities.flatMap((slug) => {
    const replacing = own.filter((order) => activityOf(order) === slug);
    return replacing.length > 0 ? replacing : ofRules.has(slug) ? [{ id: slug }] : [];
  });
  return [...ofActivities, ...own.filter((order) => !activities.includes(activityOf(order)))].map(completed);
}

function ordersOf(data: BastionFacilityData, sizes: readonly FacilitySize[], context: Context): FacilityOrder[] {
  const { rules, host } = context;
  const orders = orderData(data, context).flatMap((order): FacilityOrder[] => {
    const { id, name, description, level, days, cost, yields } = order;
    const only = order.sizes && sizes.map((size) => size.id).filter((size) => order.sizes!.includes(size));
    if (!name || only?.length === 0) {
      return [];
    }
    return [
      {
        id,
        name,
        days: days ?? rules.turnDays,
        ...(description ? { description: host.localize(description) } : {}),
        ...(cost ? { cost: priceTerms(cost) } : {}),
        ...(yields ? { yields: yields.map(yieldTerms) } : {}),
        ...(level === undefined ? {} : { requirements: [levelRequirement(level, context)] }),
        ...(only ? { sizes: only } : {}),
      },
    ];
  });
  return firstOfEachId(orders);
}

function facilityTerms(entry: Entry, context: Context): FacilityTerms | undefined {
  const data = (entry.data ?? {}) as BastionFacilityData;
  const kind = context.rules.kinds.find(({ id }) => id === data.kind);
  if (!kind) {
    return undefined;
  }
  const sizes = sizesOf(kind, data);
  if (sizes.length === 0) {
    return undefined;
  }
  const copies = data.copies ?? kind.copies;
  const requirements = requirementsOf(entry, data, context);
  const orders = ordersOf(data, sizes, context);
  return {
    ...(kind.counts ? { limit: kind.id } : {}),
    ...(copies === undefined ? {} : { copies }),
    ...(requirements.length > 0 ? { requirements } : {}),
    sizes,
    ...(orders.length > 0 ? { orders } : {}),
  };
}

function limitsOf({ rules, level, host }: Context) {
  return firstOfEachId(rules.kinds).flatMap(({ id, name, counts }) => {
    if (!counts) {
      return [];
    }
    const reached = counts.filter((count) => count.level <= level).sort((left, right) => left.level - right.level);
    return [{ id, label: host.localize(name), max: reached.at(-1)?.max ?? 0 }];
  });
}

export const holding: NonNullable<PluginV1['holding']> = ({ character, facilities, rules: ruleIds }, host) => {
  const rules = ruleIds[0] ? (host.entries.get<Entry>(ruleIds[0])?.data as BastionRulesData | undefined) : undefined;
  const level = characterLevel(character);
  if (!rules || level < rules.level) {
    return {};
  }
  let active: ActiveCharacter | undefined;
  const context: Context = {
    rules,
    level,
    host,
    active: () => (active ??= activeCharacter(character, host, { isTolerant: true })),
  };
  const limits = limitsOf(context);
  const offered = facilities.flatMap((id) => {
    const entry = host.entries.get<Entry>(id);
    const terms = entry ? facilityTerms(entry, context) : undefined;
    return terms ? [[id, terms] as const] : [];
  });
  return {
    holding: {
      turnDays: rules.turnDays,
      ...(limits.length > 0 ? { limits } : {}),
      facilities: Object.fromEntries(offered),
      ...(rules.events ? { events: rules.events } : {}),
      ...(rules.note ? { note: host.localize(rules.note) } : {}),
    },
  };
};
