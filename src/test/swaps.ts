import {
  type CharacterDraft,
  type Entry,
  type HostApiV1,
  isLimitBroken,
  matchesFilter,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import type { PickChoice } from '../choice-steps';
import type { LevelUpStep } from '../level-up';
import { options, validateStep } from '../workflow';

export type Swap = { key: string; choice: PickChoice; draft: CharacterDraft; ids: string[] };

export function levelUpRequest(draft: CharacterDraft, before: CharacterDraft, step: LevelUpStep): StepRequest {
  return { workflow: 'level-up', step, character: draft, kept: { choices: before.choices, entries: [] } };
}

export function* swapsOf(
  request: StepRequest,
  { choices = [], states = {} }: StepOptions,
  entries: readonly Entry[],
): Generator<Swap> {
  const { character, kept } = request;
  for (const { key, choice } of choices) {
    const picked = character.choices[key]?.entries ?? [];
    if (!kept?.choices[key] || choice.type !== 'pick' || !choice.from || picked.length === 0) {
      continue;
    }
    const owned = new Set(states[key]?.owned?.map(({ id }) => id));
    for (const { id } of entries.filter((entry) => matchesFilter(entry, choice.from) && !owned.has(entry.id))) {
      if (!picked.includes(id)) {
        const ids = [...picked.slice(0, -1), id];
        yield { key, choice, ids, draft: { ...character, choices: { ...character.choices, [key]: { entries: ids } } } };
      }
    }
  }
}

export function isRefusedByLimits(request: StepRequest, key: string, host: HostApiV1): boolean {
  const picked = request.character.choices[key]?.entries ?? [];
  const kept = request.kept?.choices[key]?.entries ?? [];
  const limits = options(request, host).states?.[key]?.limits ?? [];
  return limits.some((limit) => isLimitBroken(limit, picked, kept));
}

export function issuesAt(request: StepRequest, key: string, host: HostApiV1): string[] {
  return validateStep(request, host).flatMap(({ choice, code }) => (choice === key ? code : []));
}

// Why: one swap in every list is the most that a level allows, and the case that costs the engine most.
export function withEverySwap(
  draft: CharacterDraft,
  before: CharacterDraft,
  entries: readonly Entry[],
  host: HostApiV1,
): CharacterDraft | undefined {
  let swapped = draft;
  for (const step of ['features', 'spells'] as const) {
    const swappedGroups = new Set<string>();
    const start = levelUpRequest(swapped, before, step);
    for (const { key, choice, ids } of swapsOf(start, options(start, host), entries)) {
      const group = choice.list ?? key.split('#')[0]!;
      if (swappedGroups.has(group)) {
        continue;
      }
      const next = { ...swapped, choices: { ...swapped.choices, [key]: { entries: ids } } };
      const request = levelUpRequest(next, before, step);
      if (issuesAt(request, key, host).length === 0 && !isRefusedByLimits(request, key, host)) {
        swapped = next;
        swappedGroups.add(group);
      }
    }
  }
  return swapped === draft ? undefined : swapped;
}
