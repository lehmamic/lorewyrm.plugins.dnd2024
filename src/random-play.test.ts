import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  countRange,
  type Entry,
  isLimitBroken,
  matchesFilter,
  type StepOptions,
  traceEntries,
} from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';
import { activeCharacter } from './character';
import { classLevel, levelsFor, levelUpWorkflow } from './class-levels';
import { LevelUpStep } from './level-up';
import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { keptOf, keptOfLevelUp } from './test/kept';
import { packEntries } from './test/pack';
import { randomOf } from './test/random';
import { options, validateStep } from './workflow';

type StepChoice = NonNullable<StepOptions['choices']>[number];

const changeWorkflow = 'change-choices';
const creationSteps = ['class', 'background', 'species', 'abilities', 'equipment', 'spells', 'details'];
const host = testHost();
const find = (entryId: string) => (entryId.includes(':') ? host.entries.get<Entry>(entryId) : null);
const id = (local: string) => `dnd-2024:${local}`;
const plays = Number(process.env.RANDOM_PLAYS ?? 2);
const firstSeed = Number(process.env.RANDOM_SEED ?? 1);
const maxRounds = 80;

const isRepeatable = (entry: Entry | null) => (entry?.data as { repeatable?: boolean } | undefined)?.repeatable === true;
const trace = (draft: CharacterDraft) => traceEntries(draft, find, levelsFor(draft, find));
const idsIn = (selection: ChoiceSelection | undefined) => [...(selection?.entries ?? []), ...(selection?.options ?? [])];

type Plan = {
  classSlug: string;
  speciesSlug: string;
  backgroundSlug: string;
  seed: number;
  takesClasses?: boolean;
};

function play({ classSlug, speciesSlug, backgroundSlug, seed, takesClasses }: Plan) {
  const random = randomOf(seed);
  const problems: string[] = [];
  const counts = { repeats: 0, swaps: 0, changes: 0, dropped: 0, undone: 0, back: 0, classes: 0 };
  let kept: { choices: CharacterDraft['choices']; entries: string[] } | undefined;
  let workflow = createWorkflow;

  // The app drops every selection whose entry the character no longer has.
  function withoutOrphans(draft: CharacterDraft): CharacterDraft {
    const traced = new Set<string>(trace(draft).map((entry) => entry.id));
    const choices = Object.fromEntries(
      Object.entries(draft.choices).filter(([key]) => {
        const owner = key.slice(0, key.lastIndexOf('#'));
        return !owner.includes(':') || traced.has(owner);
      }),
    );
    return { ...draft, choices };
  }

  function select(draft: CharacterDraft, key: string, selection: ChoiceSelection): CharacterDraft {
    const next = withoutOrphans({ ...draft, choices: { ...draft.choices, [key]: selection } });
    const lost = Object.keys(draft.choices).filter((other) => !next.choices[other]);
    const isFirstAnswer = key === `${levelUpWorkflow}#class` && !draft.choices[key];
    const isReplaced = isFirstAnswer || idsIn(draft.choices[key]).some((pick) => !idsIn(selection).includes(pick));
    counts.dropped += lost.length;
    if (!next.choices[key]) {
      problems.push(`${workflow} ${draft.level}: the app drops the pick of ${key}`);
    }
    if (lost.length > 0 && !isReplaced) {
      problems.push(`${workflow} ${draft.level}: ${lost.join(', ')} lost by a new pick in ${key}`);
    }
    return next;
  }

  const optionsOf = (draft: CharacterDraft, step: string) => options({ workflow, step, character: draft, kept }, host);

  function issuesOf(draft: CharacterDraft, step: string) {
    const { states = {} } = optionsOf(draft, step);
    const broken = Object.entries(states).flatMap(([choice, { limits = [] }]) =>
      limits
        .filter((limit) => isLimitBroken(limit, idsIn(draft.choices[choice]), idsIn(kept?.choices[choice])))
        .map(({ reason }) => ({ code: 'limit', choice, message: reason })),
    );
    return [...validateStep({ workflow, step, character: draft, kept }, host), ...broken];
  }

  function freeIds(draft: CharacterDraft, { key, choice }: StepChoice, { choices = [], states = {} }: StepOptions) {
    if (choice.type !== 'pick') {
      return { free: [], limits: [], inField: [] };
    }
    const members = choices.filter(
      (other) => other.key !== key && choice.list && other.choice.type === 'pick' && other.choice.list === choice.list,
    );
    const inField = members.flatMap((member) => idsIn(draft.choices[member.key]));
    const limits = states[key]?.limits ?? [];
    const owned = (states[key]?.owned ?? []).filter(({ repeatable }) => !repeatable).map((found) => found.id);
    const all = choice.options
      ? choice.options.map((option) => option.id)
      : packEntries.filter((entry) => matchesFilter(entry, choice.from)).map((entry) => entry.id);
    const free = all.filter(
      (pick) =>
        !owned.includes(pick) && !inField.includes(pick) && !limits.some((limit) => isLimitBroken(limit, [pick], [])),
    );
    return { free, limits, inField };
  }

  function answer(draft: CharacterDraft, step: string, open: StepChoice, shown: StepOptions, isFresh: boolean) {
    const { key, choice } = open;
    switch (choice.type) {
      case 'pick': {
        const { free, limits } = freeIds(draft, open, shown);
        const { min, max } = countRange(choice.count);
        const before = isFresh ? [] : idsIn(draft.choices[key]).filter((pick) => free.includes(pick)).slice(0, max);
        const others = random.shuffled(free.filter((pick) => !before.includes(pick)));
        const wanted = Math.max(before.length, random.next() < 0.8 ? max : min);
        const first = others.filter((pick) => isRepeatable(find(pick)) && random.next() < 0.7);
        const picked = [...first, ...others.filter((pick) => !first.includes(pick))].reduce(
          (picks, pick) =>
            picks.length >= wanted || limits.some((limit) => isLimitBroken(limit, [...picks, pick], []))
              ? picks
              : [...picks, pick],
          before,
        );
        return select(draft, key, choice.options ? { options: picked } : { entries: picked });
      }
      case 'assign': {
        const candidates = Array.from({ length: 40 }, () => {
          const targets = random.shuffled(choice.targets);
          const pattern = random.one(choice.patterns);
          return select(draft, key, {
            assign: Object.fromEntries(pattern.map((amount, index) => [targets[index]!, amount])),
          });
        });
        return (
          candidates.find((candidate) => !issuesOf(candidate, step).some((issue) => issue.choice === key)) ??
          candidates[0]!
        );
      }
      case 'roll':
        return select(draft, key, { rolls: [1 + Math.floor(random.next() * 6)] });
      case 'table':
        return select(draft, key, { options: [random.one(choice.rows).result.id] });
      case 'budget':
        return select(draft, key, { spend: {} });
    }
  }

  // The app drops what was chosen for the class before when the level goes to another one.
  function pickClass(draft: CharacterDraft): CharacterDraft {
    const shown = optionsOf(draft, LevelUpStep.Class);
    const openKeys = (character: CharacterDraft) =>
      new Set<string>(trace(character).flatMap((entry) => entry.choices.map(({ key }) => key)));
    const before = openKeys(draft);
    const next = answer(draft, LevelUpStep.Class, shown.choices![0]!, shown, true);
    const after = openKeys(next);
    const choices = Object.fromEntries(
      Object.entries(next.choices).filter(([key]) => !before.has(key) || after.has(key)),
    );
    counts.classes++;
    return { ...next, choices };
  }

  // A player who cannot go on takes another entry where the open choice comes from.
  function goBack(draft: CharacterDraft, key: string): CharacterDraft {
    const owner = key.slice(0, key.lastIndexOf('#'));
    const from = trace(draft)
      .find((entry) => entry.id === owner)
      ?.sources.map((source) => source.from)
      .filter((source) => source.includes('#') && draft.choices[source]);
    const pick = from && from.length > 0 ? random.one(from) : undefined;
    if (!pick) {
      return draft;
    }
    counts.back++;
    const { [pick]: _, ...choices } = draft.choices;
    return withoutOrphans({ ...draft, choices });
  }

  // A player who swapped away what other picks need takes the swap back.
  function withoutSwaps(draft: CharacterDraft): CharacterDraft {
    counts.undone++;
    const former = { ...draft, choices: { ...draft.choices, ...kept!.choices } };
    return withoutOrphans(former);
  }

  function finish(start: CharacterDraft, steps: readonly string[]): CharacterDraft {
    let draft = start;
    const failed = new Map<string, number>();
    for (let round = 0; round < maxRounds; round++) {
      let isClean = true;
      if (kept && round > 0 && round % 20 === 0) {
        draft = withoutSwaps(draft);
      }
      for (const step of steps) {
        const shown = optionsOf(draft, step);
        const issues = issuesOf(draft, step);
        const open = shown.choices?.find(
          (offered) => (!draft.choices[offered.key] && offered.choice.type !== 'budget' && !('optional' in offered.choice && offered.choice.optional)) || issues.some(({ choice }) => choice === offered.key),
        );
        if (!open) {
          if (issues.length > 0) {
            isClean = false;
            const { choice } = issues[0]!;
            if (choice) draft = goBack(draft, choice);
          }
          continue;
        }
        isClean = false;
        const tries = (failed.get(open.key) ?? 0) + 1;
        failed.set(open.key, tries);
        if (tries % 6 === 0) {
          draft = goBack(draft, open.key);
        } else {
          draft = answer(draft, step, open, shown, tries % 3 === 0);
        }
      }
      if (isClean) {
        return draft;
      }
    }
    const left = steps.flatMap((step) =>
      issuesOf(draft, step).map(({ code, choice, message }) => `${step} ${choice} ${code} ${message}`),
    );
    problems.push(`${workflow} ${draft.level} cannot be finished: ${left.join(' | ')}`);
    return draft;
  }

  // Replaces one pick of an earlier choice, as a level-up or "Change choices" lets a player do.
  function replaceOne(draft: CharacterDraft, steps: readonly string[]): CharacterDraft {
    const step = random.one(steps);
    const shown = optionsOf(draft, step);
    const earlier = (shown.choices ?? []).filter(
      ({ key, choice }) => kept?.choices[key] && !key.endsWith('#ability-method') && choice.type === 'pick' && idsIn(draft.choices[key]).length > 0,
    );
    if (earlier.length === 0) {
      return draft;
    }
    const open = random.one(earlier);
    const picks = idsIn(draft.choices[open.key]);
    const others = freeIds(draft, open, shown).free.filter((pick) => !picks.includes(pick));
    const repeats = others.filter((pick) => isRepeatable(find(pick)));
    if (others.length === 0) {
      return draft;
    }
    const next = repeats.length > 0 && random.next() < 0.5 ? random.one(repeats) : random.one(others);
    const gone = random.one(picks);
    const changed = picks.map((pick) => (pick === gone ? next : pick));
    const selection = open.choice.type === 'pick' && open.choice.options ? { options: changed } : { entries: changed };
    counts[workflow === levelUpWorkflow ? 'swaps' : 'changes']++;
    return select(draft, open.key, selection);
  }

  function check(draft: CharacterDraft) {
    const traced = trace(draft);
    const known = new Set<string>(traced.map((entry) => entry.id));
    // Why: the pick of a choice that a replaced option brought stays stored, but counts for nothing.
    const isOfReplacedOption = (key: string) => {
      const [owner, choiceId] = key.split('#');
      const isOpen = traced.some((entry) => entry.choices.some((open) => open.key === key));
      return !isOpen && JSON.stringify(find(owner!) ?? '').includes(`"choice":{"id":"${choiceId}"`);
    };
    for (const key of Object.keys(draft.choices).filter((choice) => !isOfReplacedOption(choice))) {
      const owner = key.slice(0, key.lastIndexOf('#'));
      if (owner.includes(':') && !known.has(owner)) {
        problems.push(`${draft.level}: nothing owns ${key}`);
      }
      for (const pick of draft.choices[key]!.entries ?? []) {
        if (!traced.some((entry) => entry.id === pick && entry.sources.some(({ from }) => from === key))) {
          problems.push(`${draft.level}: ${pick} has no origin in ${key}`);
        }
      }
    }
    const stats = deriveStats(draft, host);
    for (const entry of stats.entries ?? []) {
      const found = traced.find((one) => one.id === entry.id);
      const isNamedByRole = entry.roles?.some((role) => role.startsWith('from-'));
      // Why: the sheet lists the rule of the Spellcasting Focus only to link to it, so the character does not own it.
      const isLinkOnly = entry.id === id('language:common') || entry.roles?.includes('spellcasting-focus');
      if (!isLinkOnly && !isNamedByRole && !found?.sources.length) {
        problems.push(`${draft.level}: ${entry.id} has no origin`);
      }
    }
    for (const { entry, sources } of traced) {
      if (isRepeatable(entry) && sources.length > 1) {
        counts.repeats++;
        for (const choice of entry!.choices ?? []) {
          const picks = idsIn(draft.choices[`${entry!.id}#${choice.id}`]);
          if (choice.type === 'pick' && picks.length !== countRange(choice.count).min * sources.length) {
            problems.push(`${draft.level}: ${entry!.id}#${choice.id} has ${picks.length} picks for ${sources.length} times`);
          }
        }
      }
    }
  }

  let draft: CharacterDraft = {
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    choices: {
      [`${createWorkflow}#ability-method`]: { options: ['standard-array'] },
      [`${createWorkflow}#standard-array`]: { assign: { str: 13, dex: 14, con: 12, int: 10, wis: 8, cha: 15 } },
    },
    entries: [classSlug, backgroundSlug, speciesSlug].map((local) => ({ id: id(local) })),
  };
  draft = finish(draft, creationSteps);
  check(draft);
  for (let level = 2; level <= 20 && problems.length === 0; level++) {
    kept = keptOfLevelUp(draft);
    workflow = levelUpWorkflow;
    draft = { ...draft, level };
    if (takesClasses && random.next() < 0.8) {
      draft = pickClass(draft);
    }
    if (random.next() < 0.6) {
      draft = finish(draft, Object.values(LevelUpStep));
      if (takesClasses && random.next() < 0.4) {
        draft = finish(pickClass(draft), Object.values(LevelUpStep));
      }
      const swapped = replaceOne(draft, [LevelUpStep.Features, LevelUpStep.Spells]);
      const isRefused = Object.values(LevelUpStep).some((step) =>
        issuesOf(swapped, step).some(({ code }) => code === 'too-many-changes'),
      );
      draft = isRefused ? draft : swapped;
    }
    draft = finish(draft, Object.values(LevelUpStep));
    const ofLevel = activeCharacter(draft, host).classByLevel.at(-1)!.id;
    if (!draft.entries.some((entry) => entry.id === ofLevel)) {
      draft = { ...draft, entries: [...draft.entries, { id: ofLevel }] };
    }
    const choices = Object.fromEntries(
      Object.entries(draft.choices).map(([key, selection]) => [
        key.replace(/^level-up#/, `${levelUpWorkflow}@${level}#`),
        selection,
      ]),
    );
    draft = { ...draft, choices };
    check(draft);
    if (random.next() < 0.4) {
      kept = keptOf(draft);
      workflow = changeWorkflow;
      for (let count = 0; count < 1 + random.next() * 2; count++) {
        draft = replaceOne(draft, creationSteps);
      }
      draft = finish(draft, creationSteps);
      check(draft);
    }
  }
  return { draft, problems, counts };
}

const species = packEntries.filter(({ type }) => type === 'species').map((entry) => entry.id.slice('dnd-2024:'.length));
const backgrounds = packEntries
  .filter(({ type }) => type === 'background')
  .map((entry) => entry.id.slice('dnd-2024:'.length));

describe('random characters with repeated picks', () => {
  const plans = ['class:warlock', 'class:fighter', 'class:rogue', 'class:bard'].flatMap((classSlug, index) =>
    Array.from({ length: plays }, (_, turn) => ({
      classSlug,
      speciesSlug: turn % 2 === 0 ? 'species:human' : species[(turn + index) % species.length]!,
      backgroundSlug: backgrounds[(turn + index) % backgrounds.length]!,
      seed: firstSeed + index * 100_000 + turn,
    })),
  );

  const totals: Record<string, number> = {};

  it.each(plans)(
    'a $speciesSlug $classSlug of $backgroundSlug with seed $seed can be finished on every level',
    (plan) => {
      const { problems, counts } = play(plan);
      for (const [name, count] of Object.entries(counts)) {
        totals[name] = (totals[name] ?? 0) + count;
      }

      expect(problems).toEqual([]);
    },
    120_000,
  );

  it('repeats, swaps and changes picks', () => {
    expect(Math.min(totals.repeats!, totals.swaps!, totals.changes!)).toBeGreaterThan(0);
  });
});

describe('random characters with random classes', () => {
  const plans = ['class:fighter', 'class:warlock', 'class:rogue', 'class:sorcerer'].flatMap((classSlug, index) =>
    Array.from({ length: plays }, (_, turn) => ({
      classSlug,
      speciesSlug: species[(turn + index) % species.length]!,
      backgroundSlug: backgrounds[(turn + index) % backgrounds.length]!,
      seed: firstSeed + (index + 10) * 100_000 + turn,
      takesClasses: true,
    })),
  );

  it.each(plans)(
    'a $classSlug of $backgroundSlug with seed $seed takes levels in allowed classes up to level 20',
    (plan) => {
      const { draft, problems, counts } = play(plan);
      const { classByLevel } = activeCharacter(draft, host);
      const levels = [...new Set(classByLevel.map((entry) => entry.id))].map((of) => classLevel(classByLevel, of));

      expect(problems).toEqual([]);
      expect(counts.classes).toBeGreaterThan(0);
      expect(levels.length).toBeGreaterThan(1);
      expect(levels.reduce((total, level) => total + level, 0)).toBe(20);
    },
    120_000,
  );
});
