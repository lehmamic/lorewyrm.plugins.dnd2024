import type { DamageRoll, HazardLevelRange, HazardRequest, HostApiV1, PluginV1, Roll } from '@lorewyrm/plugin-api';
import { sum } from '@lorewyrm/plugin-api';

import { isObject, isWhole } from './action-rules';
import { uniqueId } from './entry-rolls';
import {
  areaShapeName,
  type HazardArea,
  type HazardFact,
  isAreaShape,
  scaledText,
  type ValueChanges,
  withFacts,
} from './hazard-texts';
import { optionTexts } from './option-texts';

type Damage = { dice: string; damageType: string };

type HigherLevel = { difficulty?: number; damage: Damage[]; depth?: number; area?: HazardArea };

type Threat = HazardLevelRange & { severity?: string };

type Row = HazardLevelRange & { values: HigherLevel };

type Tier = HazardLevelRange & { severity?: string; values?: HigherLevel };

type Statistics = { ac?: number; hp?: number; damageThreshold?: number };

type Unread = Record<string, unknown>;

const highestLevel = 20;
const rangeText = /^(\d+)-(\d+)$/;
const plainDice = /^\d+d\d+$/;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isPositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isCount = (value: unknown): value is number => isWhole(value) && value > 0;
const objectsIn = (value: unknown): Unread[] => (Array.isArray(value) ? value.filter(isObject) : []);

function readRange(min: unknown, max: unknown): HazardLevelRange | undefined {
  return isCount(min) && isCount(max) && min <= max && max <= highestLevel ? { min, max } : undefined;
}

function readArea(value: unknown): HazardArea | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { shape, size } = value;
  return isAreaShape(shape) && isPositive(size) ? { shape, size } : undefined;
}

function readThreats({ threats, levels }: Unread): Threat[] {
  if (Array.isArray(threats)) {
    return objectsIn(threats).flatMap(({ minLevel, maxLevel, severity }) => {
      const range = readRange(minLevel, maxLevel);
      return range ? [{ ...range, ...(typeof severity === 'string' ? { severity } : {}) }] : [];
    });
  }
  return (Array.isArray(levels) ? levels : []).flatMap((text) => {
    const [, min, max] = rangeText.exec(String(text)) ?? [];
    return readRange(Number(min), Number(max)) ?? [];
  });
}

function readRows({ higherLevels }: Unread): Row[] {
  return objectsIn(higherLevels).flatMap(({ minLevel, maxLevel, difficulty, damage, depth, area }) => {
    const range = readRange(minLevel, maxLevel);
    const readDamage = objectsIn(damage).flatMap(({ dice, damageType }) =>
      typeof dice === 'string' && plainDice.test(dice) && typeof damageType === 'string' && slug.test(damageType)
        ? [{ dice, damageType }]
        : [],
    );
    const values: HigherLevel = {
      damage: readDamage,
      ...(isCount(difficulty) ? { difficulty } : {}),
      ...(isPositive(depth) ? { depth } : {}),
      area: readArea(area),
    };
    return range ? [{ ...range, values }] : [];
  });
}

const lastFrom = <T extends HazardLevelRange>(ranges: readonly T[], level: number): T | undefined =>
  ranges.reduce<T | undefined>((last, range) => (range.min <= level && range.min >= (last?.min ?? 0) ? range : last), undefined);

function tiersOf(threats: readonly Threat[], rows: readonly Row[]): Tier[] {
  const sources: HazardLevelRange[] = [...threats, ...rows];
  if (sources.length === 0) {
    return [];
  }
  const lowest = Math.min(...sources.map(({ min }) => min));
  const base = threats.some(({ min }) => min === lowest) || lowest === 1 ? [] : [{ min: 1, max: lowest - 1 }];
  const ranges = [...base, ...sources];
  const starts = [...new Set(ranges.map(({ min }) => min))].sort((left, right) => left - right);
  return starts.map((min, index) => {
    const end = Math.max(...ranges.filter((range) => range.min <= min && min <= range.max).map(({ max }) => max));
    const severity = lastFrom(threats, min)?.severity;
    const values = lastFrom(rows, min)?.values;
    return {
      min,
      max: Math.min(end, (starts[index + 1] ?? Infinity) - 1),
      ...(severity ? { severity } : {}),
      ...(values ? { values } : {}),
    };
  });
}

function levelOf({ party, level }: Pick<HazardRequest, 'party' | 'level'>): number {
  return level ?? (party.length > 0 ? Math.round(sum(party.map((member) => member.level)) / party.length) : 1);
}

function scaledRolls(rolls: readonly Roll[], { difficulty, damage }: HigherLevel): Roll[] {
  const open = [...damage];
  const withDamage = (roll: DamageRoll): DamageRoll => {
    const at = open.findIndex(({ damageType }) => damageType === roll.damageType);
    return at < 0 ? roll : { ...roll, dice: open.splice(at, 1)[0]!.dice };
  };
  const scaled = rolls.map((roll): Roll => {
    switch (roll.type) {
      case 'damage':
        return { ...withDamage(roll), id: roll.id };
      case 'attack':
        return roll.damage ? { ...roll, damage: roll.damage.map(withDamage) } : roll;
      case 'save':
        return difficulty === undefined ? roll : { ...roll, difficulty };
      case 'check':
        return difficulty === undefined || roll.id !== 'escape' ? roll : { ...roll, difficulty };
      default:
        return roll;
    }
  });
  const taken = new Set(rolls.map(({ id }) => id));
  return [
    ...scaled,
    ...open.map(({ dice, damageType }): Roll => ({ id: uniqueId(damageType, taken), type: 'damage', dice, damageType })),
  ];
}

const damageRollsIn = (rolls: readonly Roll[]) =>
  rolls.flatMap((roll) => (roll.type === 'damage' ? [roll] : roll.type === 'attack' ? (roll.damage ?? []) : []));

function rollChanges(before: readonly Roll[], after: readonly Roll[]): Pick<ValueChanges, 'dice' | 'saves' | 'checks'> {
  const scaledDamage = damageRollsIn(after);
  const difficultyOf = (roll: Roll | undefined) =>
    roll?.type === 'save' || roll?.type === 'check' ? roll.difficulty : undefined;
  const difficultiesOf = (type: Roll['type']) =>
    before.flatMap((roll, index) => {
      const from = difficultyOf(roll);
      const to = difficultyOf(after[index]);
      return roll.type !== type || from === undefined || to === undefined ? [] : [{ from, to }];
    });
  return {
    dice: damageRollsIn(before).map(({ dice }, index) => ({ from: dice, to: scaledDamage[index]!.dice })),
    saves: difficultiesOf('save'),
    checks: difficultiesOf('check'),
  };
}

function readStatistics({ ac, hp, damageThreshold }: Unread): Statistics {
  return {
    ...(isCount(ac) ? { ac } : {}),
    ...(isCount(hp) ? { hp } : {}),
    ...(isCount(damageThreshold) ? { damageThreshold } : {}),
  };
}

function factsOf(
  { ac, hp, damageThreshold, depth, area }: Statistics & Pick<HigherLevel, 'depth' | 'area'>,
  host: HostApiV1,
): HazardFact[] {
  const { feet } = optionTexts(host.locale);
  const facts: [en: string, de: string, value: number | string | undefined, otherLabels?: string[]][] = [
    ['AC', 'RK', ac, ['Armor Class', 'Rüstungsklasse']],
    ['HP', 'TP', hp, ['Hit Points', 'Trefferpunkte']],
    ['Damage Threshold', 'Schadensschwellenwert', damageThreshold],
    ['Depth', 'Tiefe', depth && feet(depth)],
    ['Area of Effect', 'Wirkungsbereich', area && `${host.localize(areaShapeName(area.shape))}, ${feet(area.size)}`],
  ];
  return facts.flatMap(([en, de, value, otherLabels]) =>
    value === undefined ? [] : [{ label: { en, de }, otherLabels, value: String(value) }],
  );
}

type HazardAnswer = ReturnType<NonNullable<PluginV1['hazard']>>;

const changedText = (before: string | undefined, after: string | undefined): Pick<HazardAnswer, 'description'> =>
  after === undefined || after === before ? {} : { description: after };

function scaledHazard({ data = {}, rolls = [], description, ...request }: HazardRequest, host: HostApiV1): HazardAnswer {
  const threats = readThreats(data);
  const tiers = tiersOf(threats, readRows(data));
  const tier = tiers.length > 1 ? (lastFrom(tiers, levelOf(request)) ?? tiers[0]) : undefined;
  const values = tier?.values;
  const statistics = isObject(data.object) ? readStatistics(data.object) : {};
  const depth = isPositive(data.depth) ? data.depth : undefined;
  const area = readArea(data.area);
  const scaled = { depth: values?.depth ?? depth, area: values?.area ?? area };
  const newRolls = values && (values.difficulty !== undefined || values.damage.length > 0) ? scaledRolls(rolls, values) : rolls;
  const text =
    description &&
    scaledText(description, {
      ...rollChanges(rolls, newRolls),
      ...(depth && scaled.depth && depth !== scaled.depth ? { depth: { from: depth, to: scaled.depth } } : {}),
      ...(area && scaled.area && area.size !== scaled.area.size ? { area: { from: area, to: scaled.area } } : {}),
      ...(tier && threats.length === 1 ? { levels: tier } : {}),
    });
  return {
    ...(tier ? { level: tier.min, levels: tiers.map(({ min, max }) => ({ min, max })) } : {}),
    ...(tier || statistics.hp
      ? {
          data: {
            ...data,
            ...(statistics.hp ? { hp: statistics.hp } : {}),
            ...(values?.depth ? { depth: values.depth } : {}),
            ...(values?.area ? { area: values.area } : {}),
            ...(tier ? { levels: [`${tier.min}-${tier.max}`] } : {}),
            ...(tier?.severity ? { severity: [tier.severity] } : {}),
          },
        }
      : {}),
    ...(newRolls === rolls ? {} : { rolls: newRolls }),
    ...changedText(description, text && withFacts(text, factsOf({ ...statistics, ...scaled }, host), host.locale)),
  };
}

export const hazard: NonNullable<PluginV1['hazard']> = (request, host) => {
  const { type, data = {}, description } = request;
  switch (type) {
    case 'trap':
    case 'hazard':
      return scaledHazard(request, host);
    case 'siege-equipment':
      return changedText(description, description && withFacts(description, factsOf(readStatistics(data), host), host.locale));
    default:
      return {};
  }
};
