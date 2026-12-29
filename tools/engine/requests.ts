import type { CharacterDraft, Entry, PluginOperation, PluginPack, StepRequest } from '@lorewyrm/plugin-api';

import { type AutoPlay, createAutoPlayer, type PlayedLevel } from '../../src/test/auto-player';
import { testHost } from '../../src/test/characters';
import { pack, packEntries } from '../../src/test/pack';
import { classOf, ofType } from '../../src/test/play-every-subclass';
import { withEverySwap } from '../../src/test/swaps';

export type EngineRequest = {
  character: string;
  group: string;
  operation: PluginOperation;
  input: unknown;
  expectsNoIssue: boolean;
};

type PluginWorkflow = NonNullable<PluginPack['workflows']>[number];

type Origin = Pick<AutoPlay, 'speciesId' | 'backgroundId'>;

const playedToLevel20: readonly Origin[] = [
  { speciesId: 'dnd-2024:species:tiefling', backgroundId: 'dnd-2024:background:acolyte' },
  { speciesId: 'dnd-2024:species:elf', backgroundId: 'dnd-2024:background:sage' },
];

const ruleOptions = Object.fromEntries((pack.ruleOptions ?? []).map((option) => [option.id, option.default]));

const host = testHost();
const { playLevels, playToLevel20 } = createAutoPlayer(packEntries, host);

function workflowOf(kind: PluginWorkflow['kind']): PluginWorkflow {
  const workflow = pack.workflows?.find((candidate) => candidate.kind === kind);
  if (!workflow) {
    throw new Error(`pack.json has no workflow of the kind ${kind}.`);
  }
  return workflow;
}

const workflows = { create: workflowOf('create'), levelUp: workflowOf('advance'), change: workflowOf('custom') };

function nameOf(id: string): string {
  const entry = packEntries.find((candidate) => candidate.id === id);
  if (!entry) {
    throw new Error(`The SRD pack has no entry ${id}.`);
  }
  return entry.name.en!;
}

function keptOf({ choices, entries }: CharacterDraft): StepRequest['kept'] {
  return { choices, entries: entries.map(({ id }) => id) };
}

function stepRequests(
  name: string,
  workflow: PluginWorkflow,
  character: CharacterDraft,
  before?: CharacterDraft,
): EngineRequest[] {
  const kept = before ? { kept: keptOf(before) } : {};
  return workflow.steps.map(({ id: step }) => ({
    character: name,
    group: `${workflow.id} ${step}`,
    operation: 'validateStep',
    input: { workflow: workflow.id, step, character, ruleOptions, ...kept } satisfies StepRequest,
    expectsNoIssue: workflow === workflows.create,
  }));
}

function finishedRequests(name: string, character: CharacterDraft): EngineRequest[] {
  const issues = stepRequests(name, workflows.create, character);
  return [
    ...issues,
    ...issues.map((request) => ({ ...request, operation: 'options' as const, expectsNoIssue: false })),
  ];
}

function sheetRequests(name: string, character: CharacterDraft): EngineRequest[] {
  const request = (operation: PluginOperation, input: unknown): EngineRequest => ({
    character: name,
    group: operation,
    operation,
    input,
    expectsNoIssue: false,
  });
  return [
    request('deriveStats', character),
    request('describeRolls', { character }),
    request('validateChoices', character),
  ];
}

function swapRequests(name: string, draft: CharacterDraft, before: CharacterDraft): EngineRequest[] {
  const swapped = withEverySwap(draft, before, packEntries, host);
  return swapped
    ? stepRequests(`${name}, replaced picks`, workflows.levelUp, swapped, before)
        .filter(({ group }) => / (features|spells)$/.test(group))
        .map((request) => ({ ...request, group: `${request.group} swap` }))
    : [];
}

const magicItems = [
  'longbow-1',
  'arrow-2',
  'dagger-1',
  'holy-avenger-longsword',
  'chain-mail-1',
  'shield-3',
  'gloves-of-thievery',
  'goggles-of-night',
  'cloak-of-elvenkind',
  'belt-of-giant-strength-storm',
  'stone-of-good-luck-luckstone',
  'ring-of-protection',
];

function withMagicItems(character: CharacterDraft): CharacterDraft {
  const inventory = Object.fromEntries(
    magicItems.map((slug, index) => [
      slug,
      {
        entry: `dnd-2024:magic-item:${slug}`,
        quantity: 1,
        equipped: true,
        states: { attuned: index >= magicItems.length - 3 },
      },
    ]),
  );
  return { ...character, play: { ...character.play, inventory } };
}

const purchases = ['weapon:longsword', 'armor:chain-mail', 'armor:shield', 'item:arrow', 'tool:lute'];

function withPurchases(character: CharacterDraft): CharacterDraft {
  const bought = purchases.map((slug) => ({ id: `dnd-2024:${slug}`, as: 'purchased', quantity: 1 }));
  return { ...character, entries: [...character.entries, ...bought] };
}

function magicItemRequests(name: string, finished: CharacterDraft): EngineRequest[] {
  const character = withPurchases(withMagicItems(finished));
  const carrier = `${name}, magic items and purchases`;
  return [...stepRequests(carrier, workflows.change, character, character), ...sheetRequests(carrier, character)];
}

const repeatedInvocations: Record<string, string> = {
  'class:warlock#eldritch-invocations-5': 'feature:warlock-agonizing-blast',
  'class:warlock#eldritch-invocations-7': 'feature:warlock-agonizing-blast',
  'class:warlock#eldritch-invocations-9': 'feature:warlock-repelling-blast',
  'class:warlock#eldritch-invocations-12': 'feature:warlock-repelling-blast',
  'class:warlock#eldritch-invocations-15': 'feature:warlock-lessons-of-the-first-ones',
  'class:warlock#eldritch-invocations-18': 'feature:warlock-lessons-of-the-first-ones',
};

const picksOfRepeated: Record<string, string> = {
  'feature:warlock-agonizing-blast#cantrip': 'spell:eldritch-blast',
  'class:warlock#eldritch-invocations-7-cantrip': 'spell:chill-touch',
  'class:warlock#eldritch-invocations-18-feat': 'feat:magic-initiate-cleric',
};

// Why: a choice can name only some of its picks here, because the open ones cost as much as the others.
function repeatedRequests(name: string, finished: CharacterDraft): EngineRequest[] {
  if (finished.entries[0]?.id !== 'dnd-2024:class:warlock') {
    return [];
  }
  const choices = { ...finished.choices };
  for (const [key, entry] of Object.entries({ ...repeatedInvocations, ...picksOfRepeated })) {
    choices[`dnd-2024:${key}`] = { entries: [`dnd-2024:${entry}`] };
  }
  const character = withPurchases(withMagicItems({ ...finished, choices }));
  return stepRequests(`${name}, repeated invocations, magic items and purchases`, workflows.change, character, character);
}

function laterRequests(name: string, { draft, finished }: PlayedLevel, before: CharacterDraft | undefined) {
  return [
    ...(before ? stepRequests(name, workflows.levelUp, draft, before) : []),
    ...(before ? swapRequests(name, draft, before) : []),
    ...stepRequests(name, workflows.change, finished, finished),
    ...sheetRequests(name, finished),
  ];
}

function plans(subclass: Entry): AutoPlay[] {
  return ofType(packEntries, 'species').flatMap((species) =>
    ofType(packEntries, 'background').map((background) => ({
      classId: classOf(subclass),
      subclassId: subclass.id,
      speciesId: species.id,
      backgroundId: background.id,
    })),
  );
}

function isPlayedToLevel20({ speciesId, backgroundId }: AutoPlay): boolean {
  return playedToLevel20.some((origin) => origin.speciesId === speciesId && origin.backgroundId === backgroundId);
}

function* requestsOf(plan: AutoPlay): Generator<EngineRequest> {
  let before: CharacterDraft | undefined;
  for (const level of playLevels(plan)) {
    const origin = [plan.classId, plan.speciesId, plan.backgroundId].map(nameOf).join(', ');
    const name = `${origin}, level ${level.draft.level}`;
    if (!before) {
      yield* stepRequests(name, workflows.create, level.draft);
      if (!isPlayedToLevel20(plan)) {
        return;
      }
    }
    yield* laterRequests(name, level, before);
    if (level.finished.level === 20) {
      yield* finishedRequests(name, playToLevel20(plan).draft);
      yield* magicItemRequests(name, level.finished);
      yield* repeatedRequests(name, level.finished);
    }
    before = level.finished;
  }
}

export function* engineRequests(): Generator<EngineRequest> {
  for (const plan of ofType(packEntries, 'subclass').flatMap(plans)) {
    yield* requestsOf(plan);
  }
}
