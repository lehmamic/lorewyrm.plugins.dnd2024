import type { CharacterSheet } from './stats';
import { isSize, type Size } from './statblock-texts';

const poundsPerStrength = [
  ['tiny', 7.5],
  ['medium', 15],
  ['large', 30],
  ['huge', 60],
  ['gargantuan', 120],
] as const;

const carriedAs = (size: Size | undefined) =>
  size === undefined || size === 'small' || size === 'small-or-medium' ? 'medium' : size;

export function sizeOf({ active, entries }: Pick<CharacterSheet, 'active' | 'entries'>): Size | undefined {
  const species = entries.find(({ entry }) => entry.type === 'species')?.entry;
  if (!species) {
    return undefined;
  }
  const sizes = [(species.data as { size?: string | string[] } | undefined)?.size ?? []].flat();
  const chosen = active.character.choices[`${species.id}#size`]?.options?.[0];
  return [chosen, sizes.length === 1 ? sizes[0] : undefined].find((size) => size !== undefined && isSize(size)) as
    Size | undefined;
}

export function carryingCapacity({
  active,
  entries,
  valueRules,
  values,
}: Pick<CharacterSheet, 'active' | 'entries' | 'valueRules' | 'values'>): number {
  const size = carriedAs(sizeOf({ active, entries }));
  const steps = valueRules.reduce((total, { rule }) => (rule.kind === 'carrying-size' ? total + rule.steps : total), 0);
  const row = poundsPerStrength.findIndex(([name]) => name === size) + steps;
  const [, pounds] = poundsPerStrength[Math.min(row, poundsPerStrength.length - 1)]!;
  return Math.floor(values.str! * pounds);
}
