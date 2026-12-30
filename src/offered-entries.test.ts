import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  type HostApiV1,
  isLimitBroken,
  type LocalizedText,
  matchesFilter,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { offeredLists } from '../tools/release/offered-lists.ts';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';
import { pack, packEntries } from './test/pack';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });
const srd = new Map(packEntries.map((entry) => [entry.id, entry]));

const invent = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local.split(':')[1]! },
  ...rest,
});

function appWith(extra: Entry[], locale?: string) {
  const host = testHost({ extra, locale });
  const replaced = new Set(extra.map((entry) => entry.id));
  const withOffered = offeredLists({
    pack,
    entries: [...packEntries.filter((entry) => !replaced.has(entry.id)), ...extra],
    options: (request) => options(request, host),
  });
  return {
    host,
    withOffered,
    at: (request: StepRequest) => {
      const sent = withOffered(request);
      return { ...options(sent, host), issues: validateStep(sent, host) };
    },
  };
}

type Answer = ReturnType<ReturnType<typeof appWith>['at']>;

function lockOf({ states }: Answer, key: string, local: string): string | undefined {
  return states?.[id(key)]?.limits?.find(({ options: named, max }) => max === 0 && named.includes(id(local)))?.reason;
}

function codesAt({ issues }: Answer, key: string): string[] {
  return issues.filter(({ choice }) => choice === id(key)).map(({ code }) => code);
}

function character(classSlug: string, level: number, choices: Record<string, ChoiceSelection> = {}): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level,
    values: { str: 13, dex: 14, con: 12, int: 10, wis: 12, cha: 16 },
    entries: [{ id: id(`class:${classSlug}`) }],
    choices: Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection])),
  };
}

const create = (step: string, draft: CharacterDraft): StepRequest => ({ workflow: 'create', step, character: draft });

const highest = JSON.parse(
  readFileSync(`${import.meta.dirname}/test/level-20-characters.snap.json`, 'utf8'),
) as CharacterDraft[];
const places = pack.workflows!.flatMap(({ id: workflow, steps }) => steps.map((step) => ({ workflow, step: step.id })));

describe('an entry of a content pack', () => {
  const twinned = [
    'spell:fire-bolt',
    'spell:sacred-flame',
    'spell:cure-wounds',
    'spell:fireball',
    'spell:hold-person',
    'spell:wish',
    'weapon:longsword',
    'weapon:longbow',
    'weapon:club',
    'monster:eagle',
    'monster:brown-bear',
    'monster:wolf',
    'feat:grappler',
    'feat:archery',
    'feat:boon-of-fate',
    'feature:warlock-devils-sight',
    'feature:warlock-thirsting-blade',
    'feature:warlock-witch-sight',
  ];
  const twinOf = (local: string) => `${local}-of-glass`;
  const twins = twinned.map((local) => ({ ...srd.get(id(local))!, id: id(twinOf(local)) }));
  const { at } = appWith(twins);

  it('is locked before the pick like an SRD entry with the same facts', () => {
    const drafts = [1, 4, 11, 19].flatMap((level) => highest.map((draft) => ({ ...draft, level })));
    const locked = new Set<string>();
    const different: string[] = [];

    for (const draft of drafts) {
      for (const step of ['class', 'spells']) {
        const { choices = [], states = {} } = at(create(step, draft));
        const taken = new Set([
          ...Object.values(draft.choices).flatMap(({ entries = [] }) => entries),
          ...Object.values(states).flatMap(({ owned = [] }) => owned.map((row) => row.id.replace('owned:', ''))),
        ]);
        for (const { key } of choices) {
          for (const local of twinned.filter((name) => !taken.has(id(name)))) {
            const reasonsOf = (name: string) =>
              (states[key]?.limits ?? []).flatMap((limit) => (limit.options.includes(id(name)) ? limit.reason : []));
            const reasons = reasonsOf(local);
            if (reasons.length > 0) {
              locked.add(local.split(':')[0]!);
            }
            if (reasonsOf(twinOf(local)).join() !== reasons.join()) {
              different.push(`${draft.entries![0]!.id} ${draft.level} ${key} ${local}: ${reasons.join()}`);
            }
          }
        }
      }
    }

    expect(different).toEqual([]);
    expect([...locked].sort()).toEqual(['feat', 'feature', 'monster', 'spell', 'weapon']);
  });

  const glassOath = invent('feat:glass-oath', {
    tags: ['general'],
    prerequisites: { all: [{ value: 'level', min: 4 }, { value: 'str', min: 15 }] },
  });
  const oathReasons: LocalizedText = {
    en: 'From level 4, needs Strength 15 or higher.',
    de: 'Ab Stufe 4, benötigt Stärke 15 oder höher.',
  };

  const risen = (str: number, dex: number): StepRequest => {
    const scores = { str, dex, con: 13, int: 8, wis: 10, cha: 12 };
    const choices = {
      'create#ability-method': { options: ['standard-array'] },
      'create#standard-array': { assign: scores },
    };
    return {
      workflow: 'level-up',
      step: 'features',
      character: { ...character('fighter', 4), values: scores, choices },
      kept: { choices, entries: [] },
    };
  };

  it.each(['en', 'de'] as const)('names its unmet prerequisite before the pick in %s', (locale) => {
    const answer = appWith([glassOath], locale).at(risen(14, 15));

    expect(lockOf(answer, 'class:fighter#feat-4', 'feat:glass-oath')).toBe(oathReasons[locale]);
  });

  it('is free once the character meets its prerequisite', () => {
    expect(lockOf(appWith([glassOath]).at(risen(15, 14)), 'class:fighter#feat-4', 'feat:glass-oath')).toBe(undefined);
  });
});

describe('a choice whose rule locks every entry of the SRD', () => {
  const own = 'feature:glass-eye#slow-spell';
  const feature = invent('feature:glass-eye', {
    data: { choiceRules: [{ choice: 'slow-spell', castingTime: '9 days' }] },
    choices: [{ id: 'slow-spell', type: 'pick', count: 1, from: { types: ['spell'], tags: ['cantrip', 'wizard'] } }],
  });
  const beam = (castingTime: string) =>
    invent('spell:glass-beam', { tags: ['cantrip', 'wizard'], data: { level: 0, castingTime } });
  const draft = (choices: Record<string, ChoiceSelection> = {}) => {
    const whole = character('fighter', 1, choices);
    return { ...whole, entries: [...whole.entries!, { id: feature.id }] };
  };

  it('is blocked without an entry that fits', () => {
    const quick = appWith([feature, beam('Action')]).at(create('spells', draft()));

    expect(codesAt(appWith([feature]).at(create('spells', draft())), own)).toEqual(['blocked']);
    expect(codesAt(quick, own)).toEqual(['blocked']);
    expect(lockOf(quick, own, 'spell:glass-beam')).toMatch(/\S/);
    expect(lockOf(quick, own, 'spell:glass-beam')).toBe(lockOf(quick, own, 'spell:fire-bolt'));
  });

  it('is open when a content pack brings the only entry that fits', () => {
    const app = appWith([feature, beam('9 days')]);
    const answer = app.at(create('spells', draft()));

    expect(codesAt(answer, own)).toEqual(['missing']);
    expect(lockOf(answer, own, 'spell:glass-beam')).toBe(undefined);
    expect(lockOf(answer, own, 'spell:fire-bolt')).toMatch(/\S/);
    expect(codesAt(app.at(create('spells', draft({ [own]: picks('spell:glass-beam') }))), own)).toEqual([]);
  });

  it('stays open for a stored character that picked that entry', () => {
    const { host } = appWith([feature, beam('9 days')]);
    const request = create('spells', draft({ [own]: picks('spell:glass-beam') }));

    expect(validateStep(request, host).filter(({ choice }) => choice === id(own))).toEqual([]);
  });
});

describe('a choice of a picked entry', () => {
  const invocations = 'class:warlock#eldritch-invocations-1';
  const cantrips = 'class:warlock#cantrips-1';
  const own = 'feature:warlock-agonizing-blast#cantrip';
  const dart = invent('spell:glass-dart', {
    tags: ['warlock', 'cantrip'],
    data: { level: 0, castingTime: '9 days' },
    rolls: [{ id: 'damage', type: 'damage', dice: '1d6' }],
  });
  const { at } = appWith([dart]);
  const isShown = ({ choices }: Answer, entry: Entry) => {
    const { choice } = choices!.find(({ key }) => key === id(own))!;
    return choice.type === 'pick' && matchesFilter(entry, choice.from);
  };

  it.each([
    ['locked while the character does not know it', ['spell:eldritch-blast'], 'You don’t know this cantrip.'],
    ['free once the character knows it', ['spell:eldritch-blast', 'spell:glass-dart'], undefined],
  ])('shows a cantrip of a content pack %s', (_, known, reason) => {
    const answer = at(
      create(
        'spells',
        character('warlock', 2, {
          [invocations]: picks('feature:warlock-agonizing-blast'),
          [cantrips]: picks(...known),
        }),
      ),
    );

    expect(isShown(answer, dart)).toBe(true);
    expect(lockOf(answer, own, 'spell:glass-dart')).toBe(reason);
  });

  it('does not lock its entry while only a content pack has what fits', () => {
    const chime = invent('feature:glass-chime', {
      tags: ['eldritch-invocation'],
      data: {
        class: 'warlock',
        prerequisiteNote: { en: 'a slow cantrip' },
        choiceRules: [{ choice: 'slow', castingTime: '9 days' }],
      },
      choices: [{ id: 'slow', type: 'pick', count: 1, from: { types: ['spell'], tags: ['cantrip', 'warlock'] } }],
    });
    const app = appWith([dart, chime]);
    const open = app.at(create('class', character('warlock', 1)));
    const picked = app.at(create('class', character('warlock', 1, { [invocations]: picks('feature:glass-chime') })));

    expect(lockOf(open, invocations, 'feature:glass-chime')).toBe(undefined);
    expect(codesAt(picked, invocations)).toEqual([]);
  });
});

describe('the replacements of a level-up', () => {
  const invocations = ['class:warlock#eldritch-invocations-1', 'class:warlock#eldritch-invocations-2'];
  const gleam = (slug: string) =>
    invent(`feature:${slug}`, { tags: ['eldritch-invocation'], data: { class: 'warlock' } });
  const { at } = appWith([gleam('glass-gleam'), gleam('glass-glow')]);
  const before = character('warlock', 3, {
    [invocations[0]!]: picks('feature:warlock-armor-of-shadows'),
    [invocations[1]!]: picks('feature:warlock-eldritch-mind', 'feature:warlock-mask-of-many-faces'),
  });
  const request: StepRequest = {
    workflow: 'level-up',
    step: 'features',
    character: before,
    kept: { choices: before.choices, entries: [] },
  };

  it('count the entries of a content pack before the pick', () => {
    const limits = at(request).states![id(invocations[1]!)]!.limits!;
    const earlier = before.choices[id(invocations[1]!)]!.entries;
    const isRefused = (...slugs: string[]) => {
      const picked = slugs.map((slug) => id(`feature:${slug}`));
      return limits.some((limit) => isLimitBroken(limit, picked, earlier));
    };

    expect(isRefused('warlock-eldritch-mind', 'glass-gleam')).toBe(false);
    expect(isRefused('glass-glow', 'glass-gleam')).toBe(true);
  });

  it('leave the other choice of the group no second one', () => {
    const swapped = {
      ...before,
      choices: { ...before.choices, [id(invocations[0]!)]: picks('feature:glass-gleam') },
    };
    const limits = at({ ...request, character: swapped }).states![id(invocations[1]!)]!.limits!;

    expect(limits.find(({ options: named }) => named.includes(id('feature:glass-glow')))).toMatchObject({ max: 0 });
  });
});

describe('a class of a content pack', () => {
  const tinker = invent('class:tinker', {
    name: { en: 'Tinker' },
    data: { hitDie: 8, savingThrows: ['int', 'con'], multiclass: { prerequisites: { value: 'int', min: 13 } } },
  });

  it.each([
    [12, 'Tinker: Needs Intelligence 13 or higher.'],
    [13, undefined],
  ])('is locked by its prerequisite before the pick at a level-up, with Intelligence %i', (int, reason) => {
    const draft = leveled([['fighter', 1]], { values: { str: 13, dex: 13, con: 13, int, wis: 13, cha: 13 } });
    const { states } = appWith([tinker]).at({ workflow: 'level-up', step: 'class', character: { ...draft, level: 2 } });
    const limits = states!['level-up#class']!.limits ?? [];

    expect(limits.find((limit) => limit.max === 0 && limit.options.includes(tinker.id))?.reason).toBe(reason);
  });
});

describe('a rare language of a content pack', () => {
  const glimmer = invent('language:glimmer', { name: { en: 'Glimmer' }, tags: ['rare'] });
  const { at } = appWith([glimmer]);
  const stateFor = (ruleOptions?: StepRequest['ruleOptions']) =>
    at({ ...create('species', character('fighter', 1)), ruleOptions }).states!['create#languages']!;

  it('is locked before the pick like one of the SRD', () => {
    const withBoth = stateFor().limits!.filter(({ options: named }) => named.includes(id('language:abyssal')));

    expect(withBoth.length).toBeGreaterThan(0);
    expect(withBoth.every(({ options: named }) => named.includes(glimmer.id))).toBe(true);
  });

  it('asks before the pick where the game master allows one', () => {
    const { options: marks = {} } = stateFor({ 'rare-languages': true });

    expect(marks[glimmer.id]?.confirm?.description).toContain('Glimmer is a rare language');
    expect(marks[glimmer.id]?.confirm?.title).toBe(marks[id('language:abyssal')]?.confirm?.title);
  });
});

describe('the lists of the app', () => {
  const reading = (host: HostApiV1) => {
    const read = new Set<string>();
    const get = ((entry: string) => {
      read.add(entry);
      return host.entries.get(entry);
    }) as HostApiV1['entries']['get'];
    return { read, host: { ...host, entries: { get } } };
  };

  it('let the plugin read only the entries that its table lacks', () => {
    const longsword = srd.get(id('weapon:longsword'))!;
    const covered = { ...longsword, tags: ['simple', 'melee'] };
    const blade = invent('weapon:glass-blade', { tags: ['martial', 'melee'] });
    const { host, withOffered } = appWith([covered, blade]);
    const request = create('class', character('rogue', 1));
    const sent = withOffered(request);
    const [without, with_] = [request, sent].map((given) => {
      const recorded = reading(host);
      // Why: the plugin remembers what it calculated for a draft, so each call gets its own.
      options({ ...given, character: structuredClone(given.character) }, recorded.host);
      return recorded.read;
    });

    expect(Object.values(sent.offered!).flat()).toEqual(expect.arrayContaining([covered.id, blade.id]));
    expect([...with_!].filter((entry) => !without!.has(entry))).toEqual([blade.id]);
  });

  it('change no answer for a character with only the SRD', () => {
    const { host, withOffered } = appWith([]);

    for (const draft of highest) {
      for (const place of places) {
        const request: StepRequest = {
          ...place,
          character: draft,
          ...(place.workflow === 'level-up' ? { kept: { choices: draft.choices, entries: [] } } : {}),
        };
        const sent = withOffered(request);
        expect(options(sent, host)).toEqual(options(request, host));
        expect(validateStep(sent, host)).toEqual(validateStep(request, host));
      }
    }
  });
});
