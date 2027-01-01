import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type CharacterDraft,
  type ContentPack,
  type Entry,
  matchesFilter,
  type PluginOperation,
  type PluginPack,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { type AutoPlay, createAutoPlayer, type PlayedLevel } from '../../src/test/auto-player';
import { testHost } from '../../src/test/characters';
import { keptOf, keptOfLevelUp } from '../../src/test/kept';
import { pack, packEntries } from '../../src/test/pack';
import { classOf, ofType, severalClasses } from '../../src/test/play-every-subclass';
import { withEverySwap } from '../../src/test/swaps';
import { options } from '../../src/workflow';
import { offeredLists } from '../release/offered-lists.ts';
import { everyCombination, wearingMagicItems } from './several-classes';

export type EngineRequest = {
  character: string;
  group: string;
  operation: PluginOperation;
  input: unknown;
  locale?: string;
  offered?: StepRequest['offered'];
  expectsNoIssue: boolean;
  limit?: number;
};

type PluginWorkflow = NonNullable<PluginPack['workflows']>[number];

type Origin = Pick<AutoPlay, 'speciesId' | 'backgroundId'>;

const playedToLevel20: readonly Origin[] = [
  { speciesId: 'dnd-2024:species:tiefling', backgroundId: 'dnd-2024:background:acolyte' },
  { speciesId: 'dnd-2024:species:elf', backgroundId: 'dnd-2024:background:sage' },
];

const ruleOptions = Object.fromEntries((pack.ruleOptions ?? []).map((option) => [option.id, option.default]));

const samplePack = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../fixtures/content-packs/dnd-2024-bastions/pack.json'), 'utf8'),
) as ContentPack;

const host = testHost();
const { playLevels, playToLevel, playToLevel20 } = createAutoPlayer(packEntries, host);
const withOffered = offeredLists({ pack, entries: packEntries, options: (request) => options(request, host) });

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

function stepRequests(
  name: string,
  workflow: PluginWorkflow,
  character: CharacterDraft,
  before?: CharacterDraft,
): EngineRequest[] {
  const kept = before ? { kept: workflow === workflows.levelUp ? keptOfLevelUp(before) : keptOf(before) } : {};
  return workflow.steps.flatMap(({ id: step }) => {
    const isLevelOfClass = workflow === workflows.levelUp && step === 'class';
    const { offered, ...input } = withOffered({ workflow: workflow.id, step, character, ruleOptions, ...kept });
    const request: EngineRequest = {
      character: name,
      group: `${workflow.id} ${step}`,
      operation: 'validateStep',
      input,
      offered,
      expectsNoIssue: workflow === workflows.create,
    };
    return isLevelOfClass
      ? [request, { ...request, group: `${request.group} options`, operation: 'options' as const }]
      : [request];
  });
}

function finishedRequests(name: string, character: CharacterDraft): EngineRequest[] {
  const issues = stepRequests(name, workflows.create, character);
  return [
    ...issues,
    ...issues.map((request) => ({ ...request, operation: 'options' as const, expectsNoIssue: false })),
  ];
}

const bastion = {
  facilities: ofType(samplePack.entries, 'bastion-facility').map(({ id }) => id),
  rules: ofType(samplePack.entries, 'bastion-rules').map(({ id }) => id),
};

const spellsOf = ({ data }: Entry) => (data?.casts as string[] | undefined)?.length ?? 0;

// Why: the app asks for one recipe at a time, and each spell of a magic item is an entry more to read.
const crafted = packEntries.reduce((dearest, entry) => (spellsOf(entry) > spellsOf(dearest) ? entry : dearest)).id;

function sheetRequest(name: string, operation: PluginOperation, input: unknown): EngineRequest {
  return { character: name, group: operation, operation, input, expectsNoIssue: false };
}

const classesOf = ({ entries }: CharacterDraft) =>
  entries.filter(({ id }) => packEntries.find((entry) => entry.id === id)?.type === 'class').map(({ id }) => id);

// Why: README.md lists these sheets with their values.
const listedLimit = 28;
const listedFrom: Record<string, number> = {
  'dnd-2024:class:druid': 10,
  'dnd-2024:class:warlock': 12,
  'dnd-2024:class:sorcerer': 17,
  'dnd-2024:class:wizard': 16,
  'dnd-2024:class:bard': 20,
  'dnd-2024:class:cleric': 20,
  'dnd-2024:class:paladin': 20,
};
const severalClassesFrom = 6;

function isListed(character: CharacterDraft): boolean {
  const classes = classesOf(character);
  const from = classes.length > 1 ? severalClassesFrom : listedFrom[classes[0]!];
  const isCopying = classes.length > 1 && Boolean(character.additions?.length);
  return (character.level ?? 1) >= (from ?? Infinity) || isCopying;
}

function deriveRequest(name: string, character: CharacterDraft, group = 'deriveStats'): EngineRequest {
  return { ...sheetRequest(name, 'deriveStats', character), group, ...(isListed(character) ? { limit: listedLimit } : {}) };
}

function sheetRequests(name: string, character: CharacterDraft): EngineRequest[] {
  return [
    deriveRequest(name, character),
    sheetRequest(name, 'describeRolls', { character }),
    sheetRequest(name, 'validateChoices', character),
    sheetRequest(name, 'holding', { character, ...bastion }),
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
  return [
    ...stepRequests(carrier, workflows.change, character, character),
    ...sheetRequests(carrier, character),
    sheetRequest(carrier, 'crafting', { character, entries: [crafted] }),
  ];
}

const repeatedInvocations: Record<string, string> = {
  'class:warlock#eldritch-invocations-5': 'feature:warlock-agonizing-blast',
  'class:warlock#eldritch-invocations-7': 'feature:warlock-agonizing-blast',
  'class:warlock#eldritch-invocations-9': 'feature:warlock-repelling-blast',
  'class:warlock#eldritch-invocations-12': 'feature:warlock-repelling-blast',
  'class:warlock#eldritch-invocations-15': 'feature:warlock-lessons-of-the-first-ones',
  'class:warlock#eldritch-invocations-18': 'feature:warlock-lessons-of-the-first-ones',
};

const idsOf = (locals: string[]) => locals.map((local) => `dnd-2024:${local}`);

const picksOfRepeated: Record<string, string[]> = {
  'feature:warlock-agonizing-blast#cantrip': ['spell:eldritch-blast', 'spell:chill-touch'],
  'feature:warlock-lessons-of-the-first-ones#feat': ['feat:magic-initiate-cleric', 'feat:skilled'],
};

const cantripKey = 'dnd-2024:class:warlock#cantrips-1';
const legacyKey = 'dnd-2024:species:tiefling#legacy';

// Why: a choice can name only some of its picks here, because the open ones cost as much as the others.
function repeatedRequests(name: string, finished: CharacterDraft): EngineRequest[] {
  if (finished.entries[0]?.id !== 'dnd-2024:class:warlock') {
    return [];
  }
  const choices: CharacterDraft['choices'] = { ...finished.choices, [cantripKey]: { entries: idsOf(['spell:eldritch-blast', 'spell:chill-touch']) } };
  for (const [key, entry] of Object.entries(repeatedInvocations)) {
    choices[`dnd-2024:${key}`] = { entries: idsOf([entry]) };
  }
  for (const [key, entries] of Object.entries(picksOfRepeated)) {
    choices[`dnd-2024:${key}`] = { entries: idsOf(entries) };
  }
  const title = `${name}, repeated invocations, magic items and purchases`;
  const isTiefling = finished.entries.some(({ id }) => id === 'dnd-2024:species:tiefling');
  const carrying = (changed: CharacterDraft['choices']) =>
    withPurchases(withMagicItems({ ...finished, choices: { ...choices, ...changed } }));
  const ofLegacy = carrying({
    [cantripKey]: { entries: idsOf(['spell:eldritch-blast', 'spell:mage-hand']) },
    [legacyKey]: { options: ['chthonic'] },
  });
  const character = carrying({});
  const replaced = carrying({ [cantripKey]: { entries: idsOf(['spell:eldritch-blast', 'spell:mage-hand']) } });
  const otherLegacy = { ...ofLegacy, choices: { ...ofLegacy.choices, [legacyKey]: { options: ['infernal'] } } };
  return [
    ...stepRequests(title, workflows.change, character, character),
    ...stepRequests(`${title}, replaced cantrip`, workflows.change, replaced, character),
    ...(isTiefling ? stepRequests(`${title}, replaced legacy`, workflows.change, otherLegacy, ofLegacy) : []),
  ];
}

// Why: every spell that a wizard can write into the spell book is the worst case of the additions of the player.
const copiedSpells = packEntries
  .filter(({ type, tags }) => type === 'spell' && tags?.includes('wizard') && tags.includes('leveled'))
  .map(({ id }) => ({ id, as: 'spellbook' }));

function copiedRequests(name: string, { draft, finished }: PlayedLevel, before: CharacterDraft): EngineRequest[] {
  if (!finished.entries.some(({ id }) => id === 'dnd-2024:class:wizard')) {
    return [];
  }
  const writing = (character: CharacterDraft) => ({ ...character, additions: copiedSpells });
  const title = `${name}, every spell in the spellbook`;
  const character = writing(finished);
  return [
    ...stepRequests(title, workflows.levelUp, writing(draft), writing(before)),
    ...stepRequests(title, workflows.change, character, character),
    ...sheetRequests(title, character),
  ];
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
    const classes = new Set([plan.classId, ...Object.values(plan.classAt ?? {})]);
    const origin = [...classes, plan.speciesId, plan.backgroundId].map(nameOf).join(', ');
    const name = `${origin}, level ${level.draft.level}`;
    if (!before) {
      yield* stepRequests(name, workflows.create, level.draft);
      if (!isPlayedToLevel20(plan)) {
        return;
      }
    }
    yield* laterRequests(name, level, before);
    if (level.finished.level === 5) {
      yield* copiedRequests(name, level, before!);
    }
    if (level.finished.level === 20) {
      yield* finishedRequests(name, playToLevel20(plan).draft);
      yield* magicItemRequests(name, level.finished);
      yield* repeatedRequests(name, level.finished);
    }
    before = level.finished;
  }
}

const higherStart: AutoPlay = {
  classId: 'dnd-2024:class:wizard',
  subclassId: 'dnd-2024:subclass:evoker',
  ...playedToLevel20[0]!,
  startLevel: 17,
};

function listRequests(name: string, character: CharacterDraft): EngineRequest[] {
  const step = { workflow: workflows.create.id, step: 'equipment', character, ruleOptions };
  return (options(step, host).choices ?? []).flatMap(({ key, choice }) =>
    key.startsWith('create#magic-items-') && choice.type === 'pick'
      ? [
          {
            character: name,
            group: `describeOptions ${key}`,
            operation: 'describeOptions' as const,
            input: { entries: packEntries.filter((entry) => matchesFilter(entry, choice.from)).map(({ id }) => id) },
            expectsNoIssue: false,
          },
        ]
      : [],
  );
}

function* higherStartRequests(plan: AutoPlay): Generator<EngineRequest> {
  const name = `${nameOf(plan.classId)}, started on level ${plan.startLevel}`;
  const { draft } = playToLevel(plan, plan.startLevel!);
  yield* finishedRequests(name, draft);
  yield* stepRequests(name, workflows.change, draft, draft);
  yield* sheetRequests(name, draft);
  yield* listRequests(name, draft);
}

function hazardRequests(): EngineRequest[] {
  return ofType(packEntries, 'trap').flatMap(({ id, type, name, description, data, rolls }) =>
    ['en', 'de'].flatMap((locale) =>
      [1, 5, 11, 17].map((level) => ({
        character: `${name.en}, level ${level}, ${locale}`,
        group: 'hazard',
        operation: 'hazard' as const,
        input: { entry: id, type, name: name[locale], description: description?.[locale], data, rolls, party: [{ level }] },
        locale,
        expectsNoIssue: false,
      })),
    ),
  );
}

const wizardId = 'dnd-2024:class:wizard';

// Why: a wizard copies spells of the levels that its own wizard levels give slots for.
function copiedUpTo(wizardLevels: number) {
  const highest = Math.min(9, Math.ceil(wizardLevels / 2));
  return packEntries
    .filter(({ type, tags }) => type === 'spell' && tags?.includes('wizard') && tags.includes('leveled'))
    .filter(({ data }) => Number(data?.level) <= highest)
    .map(({ id }) => ({ id, as: 'spellbook' }));
}

function* combinationRequests(): Generator<EngineRequest> {
  for (const plan of everyCombination()) {
    const { draft } = playToLevel20({ ...plan, ...playedToLevel20[0]! });
    const classes = [plan.classId, ...Object.values(plan.classAt ?? {})];
    const name = `${[...new Set(classes)].map(nameOf).join(', ')}, level 20`;
    const wizardLevels = classes.filter((id) => id === wizardId).length;
    yield deriveRequest(name, draft, 'deriveStats several classes');
    yield deriveRequest(`${name}, nine worn magic items`, wearingMagicItems(draft), 'deriveStats several classes');
    if (wizardLevels > 0) {
      const copying = { ...draft, additions: [...(draft.additions ?? []), ...copiedUpTo(wizardLevels)] };
      yield deriveRequest(`${name}, every spell it can copy in the spellbook`, copying, 'deriveStats several classes');
    }
  }
}

export function* engineRequests(): Generator<EngineRequest> {
  for (const plan of ofType(packEntries, 'subclass').flatMap(plans)) {
    yield* requestsOf(plan);
  }
  for (const plan of severalClasses(packEntries)) {
    yield* requestsOf({ ...plan, ...playedToLevel20[0]! });
  }
  yield* higherStartRequests(higherStart);
  yield* hazardRequests();
  yield* combinationRequests();
}
