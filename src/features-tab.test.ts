import { describe, expect, it } from 'vitest';

import {
  changesOf,
  type CharacterDraft,
  type Choice,
  type ChoiceSelection,
  type Entry,
  type Grant,
  matchesFilter,
} from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { offeredChoices } from './choices';
import { deriveStats } from './stats';
import plugin from './system';
import { armored } from './test/armored';
import { createAutoPlayer } from './test/auto-player';
import { fighter, testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { options, validateStep } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;

const host = testHost();
const { playToLevel20 } = createAutoPlayer(packEntries, host);
const creationSteps = ['class', 'background', 'species', 'abilities', 'equipment', 'spells'];
const local = (id: string) => id.split(':').pop()!;
const byId = (id: string) => packEntries.find((entry) => entry.id === id)!;
const text = (value: string) => ({ en: value, de: `${value} (de)` });

const characters = ofType(packEntries, 'subclass').map((subclass) => ({
  classId: local(classOf(subclass)),
  draft: playToLevel20({
    classId: classOf(subclass),
    subclassId: subclass.id,
    backgroundId: 'dnd-2024:background:sage',
    speciesId: 'dnd-2024:species:human',
  }).draft,
}));
const of = (classId: string) => characters.find((character) => character.classId === classId)!.draft;

function hero(classId: string, speciesId: string, level: number, more: Partial<CharacterDraft> = {}): CharacterDraft {
  return fighter({
    level,
    entries: [{ id: `dnd-2024:class:${classId}` }, { id: `dnd-2024:species:${speciesId}` }],
    ...more,
  });
}

const species = ofType(packEntries, 'species').map(({ id }) => local(id));
const speciesAtLevel20 = ofType(packEntries, 'species').map(
  ({ id }) =>
    playToLevel20({
      classId: 'dnd-2024:class:fighter',
      subclassId: ofType(packEntries, 'subclass').find((subclass) => classOf(subclass) === 'dnd-2024:class:fighter')!
        .id,
      backgroundId: 'dnd-2024:background:sage',
      speciesId: id,
    }).draft,
);

function listed(draft: CharacterDraft, extra: Entry[] = []) {
  const stats = deriveStats(draft, extra.length > 0 ? testHost({ extra }) : host);
  const groupOf = new Map(stats.entries!.map(({ id, group }) => [id, group]));
  return { stats, groupOf, ids: stats.entries!.map(({ id }) => id) };
}

function featuresOf(draft: CharacterDraft) {
  return activeCharacter(draft, host).entries.filter(({ entry }) => entry.type === 'feature' || entry.type === 'feat');
}

function offersOf(draft: CharacterDraft) {
  return offeredChoices(activeCharacter(draft, host));
}

function issuesOf(character: CharacterDraft, on = host) {
  return creationSteps.flatMap((step) => validateStep({ workflow: 'create', step, character }, on));
}

function createOptions(character: CharacterDraft, on = host) {
  const found = creationSteps.map((step) => options({ workflow: 'create', step, character }, on));
  return {
    choices: found.flatMap(({ choices = [] }) => choices),
    states: Object.assign({}, ...found.map(({ states }) => states)) as NonNullable<(typeof found)[number]['states']>,
  };
}

describe('the groups of the features', () => {
  it.each([...characters.map(({ draft }) => draft), ...speciesAtLevel20])(
    'put every feature with a text into exactly one group, and leave out those only for prerequisites',
    (draft) => {
      const { stats, groupOf, ids } = listed(draft);
      const groups = stats.groups!.map(({ id }) => id);
      const features = featuresOf(draft).map(({ entry }) => entry);

      const unlisted = features.filter(({ data }) => data?.prerequisiteOnly);

      expect(
        features
          .filter((entry) => entry.description && !unlisted.includes(entry))
          .filter(({ id }) => !groups.includes(groupOf.get(id)!)),
      ).toEqual([]);
      expect(unlisted.filter(({ id }) => ids.includes(id))).toEqual([]);
      expect(new Set(ids).size).toBe(ids.length);
    },
  );

  it.each([...characters.map(({ draft }) => draft), ...speciesAtLevel20])(
    'show every limited use at a row of a group',
    (draft) => {
      const { stats, groupOf } = listed(draft);
      const elsewhere = /^(hitPoints|hitDice|deathSaves\.|spellSlots\.|pactSlots|attunement)/;
      const shown = new Set(
        stats.actions!.filter(({ entry }) => entry && groupOf.get(entry)).map(({ resource }) => resource),
      );

      expect(Object.keys(stats.resources!).filter((key) => !elsewhere.test(key) && !shown.has(key))).toEqual([]);
    },
  );

  it('are named after the class and the species, with the feats last', () => {
    expect(
      listed(
        hero('paladin', 'dwarf', 1, {
          entries: [
            { id: 'dnd-2024:class:paladin' },
            { id: 'dnd-2024:species:dwarf' },
            { id: 'dnd-2024:background:soldier' },
          ],
        }),
      ).stats.groups,
    ).toEqual([
      { id: 'class-paladin', label: { en: 'Class: Paladin', de: 'Klasse: Paladin' } },
      { id: 'species-dwarf', label: { en: 'Species: Dwarf', de: 'Spezies: Zwerg' } },
      { id: 'feats', label: { en: 'Feats', de: 'Talente' } },
      { id: 'spell-level-1', label: { en: 'Level 1', de: '1. Grad' }, resources: ['spellSlots.level1'] },
    ]);
  });

  it.each(species)('show every trait of the %s as a row of its species', (speciesId) => {
    const traits = ofType(packEntries, 'feature').filter(({ data }) => data?.species === speciesId);
    const { groupOf } = listed(hero('fighter', speciesId, 20));

    expect(traits.length).toBeGreaterThan(0);
    expect(traits.filter(({ id }) => groupOf.get(id) !== `species-${speciesId}`)).toEqual([]);
  });

  it.each([
    ['dragonborn', 'dragonborn-draconic-flight'],
    ['goliath', 'goliath-large-form'],
  ])('show a trait of the %s from level 5', (speciesId, trait) => {
    const has = (level: number) => listed(hero('fighter', speciesId, level)).ids.includes(`dnd-2024:feature:${trait}`);

    expect([has(4), has(5)]).toEqual([false, true]);
  });

  it('order the rows of a group by the level that gives them', () => {
    for (const { draft } of characters) {
      const { stats } = listed(draft);
      const levelOf = new Map(featuresOf(draft).map(({ entry, sources }) => [entry.id, sources[0]!.step?.at]));
      for (const group of stats.groups!.filter(({ id }) => id.startsWith('class-'))) {
        const rows = stats.entries!.filter((entry) => entry.group === group.id);
        const levels = rows.flatMap(({ id }) => levelOf.get(id) ?? []);

        expect(levels).toEqual([...levels].sort((left, right) => left - right));
      }
    }
  });

  it('put a feat of a background, a class level and a species with the feats', () => {
    const draft = hero('fighter', 'human', 4, {
      entries: [
        { id: 'dnd-2024:class:fighter' },
        { id: 'dnd-2024:species:human' },
        { id: 'dnd-2024:background:soldier' },
      ],
      choices: {
        'dnd-2024:species:human#versatile': { entries: ['dnd-2024:feat:skilled'] },
        'dnd-2024:feature:fighter-fighting-style#fighting-style': { entries: ['dnd-2024:feat:defense'] },
      },
    });
    const { groupOf } = listed(draft);

    expect(['savage-attacker', 'skilled', 'defense'].map((feat) => groupOf.get(`dnd-2024:feat:${feat}`))).toEqual([
      'feats',
      'feats',
      'feats',
    ]);
  });

  it('put what a feat brings with the feats, and leave an addition of the game master alone', () => {
    const brought: Entry = {
      id: 'dnd-2024:feature:glass-brought',
      type: 'feature',
      name: text('a'),
      description: text('a'),
    };
    const added: Entry = { ...brought, id: 'dnd-2024:feature:glass-added' };
    const feat: Entry = {
      id: 'dnd-2024:feat:glass-gift',
      type: 'feat',
      name: text('b'),
      description: text('b'),
      grants: [{ type: 'entry', entry: brought.id }],
    };
    const draft = hero('fighter', 'human', 1, { additions: [{ id: feat.id }, { id: added.id }] });
    const { groupOf, ids } = listed(draft, [brought, added, feat]);

    expect([groupOf.get(feat.id), groupOf.get(brought.id)]).toEqual(['feats', 'feats']);
    expect(ids).toContain(added.id);
    expect(groupOf.get(added.id)).toBeUndefined();
  });

  it('leave out a feature without a text and one that only prerequisites ask for', () => {
    const feature = (slug: string, rest: Partial<Entry>): Entry => ({
      id: `dnd-2024:feature:${slug}`,
      type: 'feature',
      name: text(slug),
      ...rest,
    });
    const shown = feature('glass-shown', { description: text('a') });
    const extra = [
      shown,
      feature('glass-bare', {}),
      feature('glass-asked', { description: text('b'), data: { prerequisiteOnly: true } }),
    ];
    const { ids } = listed(hero('fighter', 'human', 1, { additions: extra.map(({ id }) => ({ id })) }), extra);

    expect(ids.filter((id) => id.includes('glass'))).toEqual([shown.id]);
  });

  it('keep an inactive feature listed and name it', () => {
    const { stats, ids } = listed(armored({ classId: 'barbarian', level: 5, wear: ['plate'] }));

    expect(ids).toContain('dnd-2024:feature:barbarian-fast-movement');
    expect(stats.texts!.inactiveFeatures!.en).toContain(byId('dnd-2024:feature:barbarian-fast-movement').name.en);
  });
});

const repeatable = 'dnd-2024:feat:ability-score-improvement';

function withRepeatedFeats(draft: CharacterDraft, feat = repeatable, choiceId = 'abilities'): CharacterDraft {
  const slots = Object.keys(draft.choices).filter(
    (key) => /:class:[^#]+#feat-\d+(-other)?$/.test(key) && draft.choices[key]!.entries,
  );
  const picks = slots.flatMap((key): [string, ChoiceSelection][] => [
    [key, { entries: [feat] }],
    [`${key}-${choiceId}`, { assign: { con: 1, wis: 1 } }],
  ]);
  return { ...draft, choices: { ...draft.choices, ...Object.fromEntries(picks) } };
}

function rowsOfFeatChoices(draft: CharacterDraft, on = host) {
  const feats = activeCharacter(draft, on).entries.filter(({ entry }) => entry.type === 'feat');
  const keys = new Set(feats.flatMap(({ choices }) => choices.map(({ key }) => key)));
  return createOptions(draft, on)
    .choices.filter(({ key }) => keys.has(key))
    .map(({ key, choice }) => ({ key, row: choice.feature ?? key.slice(0, key.lastIndexOf('#')) }));
}

describe('the choices of a feat', () => {
  it.each([...characters.map(({ draft }) => draft), ...speciesAtLevel20])(
    'stand at a row of a group, also when the feat is taken again',
    (draft) => {
      const again = withRepeatedFeats(draft);
      const slots = Object.keys(again.choices).filter((key) => again.choices[key]!.entries?.includes(repeatable));

      for (const character of [draft, again]) {
        const { groupOf } = listed(character);

        expect(rowsOfFeatChoices(character).filter(({ row }) => !groupOf.get(row))).toEqual([]);
      }
      expect(slots.length).toBeGreaterThan(1);
      expect(rowsOfFeatChoices(again)).toEqual(
        expect.arrayContaining(slots.map((slot) => ({ key: `${slot}-abilities`, row: repeatable }))),
      );
    },
  );

  it('stand at the repeated feat of a content pack, or at the entry that the choice names', () => {
    const feat = (slug: string, feature?: string): Entry => ({
      id: `dnd-2024:feat:${slug}`,
      type: 'feat',
      name: text(slug),
      description: text(slug),
      tags: ['general'],
      data: { category: 'general', repeatable: true },
      choices: [
        { id: 'glass', type: 'assign', targets: ['con', 'wis'], patterns: [[1, 1]], ...(feature ? { feature } : {}) },
      ],
    });
    const trait = 'dnd-2024:feature:fighter-second-wind';
    const [own, named] = [feat('glass-own'), feat('glass-named', trait)];
    const book = testHost({ extra: [own!, named!] });
    const rowsOf = ({ id }: Entry) =>
      rowsOfFeatChoices(withRepeatedFeats(of('fighter'), id, 'glass'), book)
        .filter(({ key }) => key.endsWith('-glass'))
        .map(({ row }) => row);

    expect(rowsOf(own!).length).toBeGreaterThan(1);
    expect(new Set(rowsOf(own!))).toEqual(new Set([own!.id]));
    expect(new Set(rowsOf(named!))).toEqual(new Set([trait]));
  });
});

type Rule = Partial<Record<string, number | 'all'>>;

const long = (count: number | 'all' = 'all'): Rule => ({ 'long-rest': count });
const either: Rule = { 'short-rest': 'all', 'long-rest': 'all' };
const memorize: Rule = { 'short-rest': 1, 'long-rest': 'all' };

const preparedAt = {
  cleric: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 18, 19, 20],
  druid: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 18, 19, 20],
  paladin: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19],
  ranger: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19],
  wizard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20],
};
const preparedRules: [keyof typeof preparedAt, Rule][] = [
  ['cleric', long()],
  ['druid', long()],
  ['paladin', long(1)],
  ['ranger', long(1)],
  ['wizard', memorize],
];
const preparedChanges = Object.fromEntries(
  preparedRules.flatMap(([classId, rule]) =>
    preparedAt[classId].map((level) => [`${classId}#prepared-spells-${level}`, rule]),
  ),
);

const changeable: Record<string, Rule> = {
  ...preparedChanges,
  ...Object.fromEntries([1, 4, 10].map((level) => [`wizard#cantrips-${level}`, long(1)])),
  ...Object.fromEntries([1, 4, 10].map((level) => [`barbarian#weapon-mastery-${level}`, long(1)])),
  ...Object.fromEntries([1, 4, 10, 16].map((level) => [`fighter#weapon-mastery-${level}`, long(1)])),
  'paladin-weapon-mastery#weapon-mastery': long(),
  'ranger-weapon-mastery#weapon-mastery': long(),
  'rogue-weapon-mastery#weapon-mastery': long(),
  'druid-wild-shape#known-forms': long(1),
  'druid-wild-shape#known-forms-4': long(1),
  'druid-wild-shape#known-forms-8': long(1),
  'circle-of-the-land-circle-of-the-land-spells#land': long(),
  'wizard-spell-mastery#level-1-spell': long(1),
  'wizard-spell-mastery#level-2-spell': long(1),
  'elf#high-elf-cantrip': long(1),
  'hunter-hunters-prey#hunters-prey': either,
  'hunter-defensive-tactics#defensive-tactics': either,
  'fiend-patron-fiendish-resilience#fiendish-resilience': either,
  'warlock-pact-of-the-tome#tome-cantrips': either,
  'warlock-pact-of-the-tome#tome-rituals': either,
};

describe('the choices of the SRD that can change at a rest', () => {
  it('are these, with their rests and amounts, and no other', () => {
    const owners = packEntries.filter(
      ({ choices, grants, progression }) => choices || grants || progression?.steps.some((step) => step.choices),
    );
    const found = owners.flatMap((entry) => {
      const nested = (entry.choices ?? []).flatMap((choice) =>
        choice.type === 'pick'
          ? (choice.options ?? [])
              .filter((option) => option.grants?.some((grant) => grant.type === 'choice'))
              .map(
                (option) => [`${entry.id}#${choice.id}`, { options: [option.id] }] satisfies [string, ChoiceSelection],
              )
          : [],
      );
      const draft = fighter({ level: 20, entries: [{ id: entry.id }], choices: Object.fromEntries(nested) });
      return offeredChoices(activeCharacter(draft, host))
        .filter(({ key }) => key.startsWith(`${entry.id}#`))
        .flatMap(({ key, choice }) => {
          const changes = choice.type === 'pick' ? changesOf(choice).filter(({ at }) => at !== 'level-up') : [];
          const rule = Object.fromEntries(changes.map(({ at, count = 'all' }) => [at, count]));
          return changes.length > 0 ? [[local(key), rule] as const] : [];
        });
    });

    expect(Object.fromEntries(found)).toEqual(changeable);
  });

  const preparedOfWizard = (level: number) =>
    offersOf({ ...of('wizard'), level }).find(({ key }) => key === 'dnd-2024:class:wizard#prepared-spells-1')!
      .choice as PickChoice;

  it('let a wizard swap one prepared spell after a short rest from level 5 on', () => {
    expect(changesOf(preparedOfWizard(4))).toEqual([{ at: 'long-rest' }]);
    expect(changesOf(preparedOfWizard(5))).toEqual([
      { at: 'short-rest', count: 1, feature: 'dnd-2024:feature:wizard-memorize-spell' },
      { at: 'long-rest' },
    ]);
  });

  const glassClass: Entry = {
    id: 'dnd-2024:class:glassmage',
    type: 'class',
    name: text('glassmage'),
    data: { hitDie: 6, savingThrows: ['int', 'wis'], choiceRules: [{ choice: 'listed', change: 'long-rest' }] },
    grants: [{ type: 'entry', entry: 'dnd-2024:feature:glass-study' }],
    choices: [
      {
        id: 'listed',
        type: 'pick',
        count: 1,
        list: 'glassmage-prepared-spells',
        grantAs: 'prepared',
        from: { types: ['spell'], tags: ['wizard', 'level-1'] },
      },
      { id: 'loose', type: 'pick', count: 1, grantAs: 'prepared', from: { types: ['spell'], tags: ['wizard'] } },
    ],
  };
  const glassStudy: Entry = {
    id: 'dnd-2024:feature:glass-study',
    type: 'feature',
    name: text('glass-study'),
    data: { listChanges: [{ list: 'glassmage-prepared-spells', change: 'short-rest', changeCount: 2 }] },
  };

  it('come to the list that a feature of a content pack names, and not to a class choice without a list', () => {
    const book = testHost({ extra: [glassClass, glassStudy] });
    const offered = offeredChoices(activeCharacter(fighter({ entries: [{ id: glassClass.id }] }), book));
    const changesAt = (choice: string) =>
      changesOf(offered.find(({ key }) => key === `${glassClass.id}#${choice}`)!.choice as PickChoice);

    expect(changesAt('listed')).toEqual([{ at: 'short-rest', count: 2, feature: glassStudy.id }, { at: 'long-rest' }]);
    expect(changesAt('loose')).toEqual([]);
  });

  it.each(characters)('take one swap in each list of a $classId and pass every step', ({ draft }) => {
    const swapped = new Set<string>();
    let changed = draft;
    for (const { key, choice } of offersOf(draft)) {
      if (choice.type !== 'pick' || !choice.from?.types?.includes('spell') || changesOf(choice).length === 0) {
        continue;
      }
      const name = choice.list ?? key;
      if (swapped.has(name)) {
        continue;
      }
      const offer = offersOf(changed).find((found) => found.key === key)!.choice as PickChoice;
      const next = packEntries.find(
        (entry) =>
          matchesFilter(entry, offer.from) &&
          !picksOf(changed, key).includes(entry.id) &&
          issuesOf(withPick(changed, key, 0, entry.id)).length === 0,
      );

      expect(next, key).toBeDefined();
      changed = withPick(changed, key, 0, next!.id);
      swapped.add(name);
    }

    expect(issuesOf(draft)).toEqual([]);
    expect(issuesOf(changed)).toEqual([]);
  });
});

// Why: its two spells have different levels, so the list only shares the number of changes after a rest.
const masteryList = 'wizard-spell-mastery';
const listClasses = ['barbarian', 'bard', 'druid', 'fighter', 'rogue', 'sorcerer', 'warlock', 'wizard'];

function listsOf(draft: CharacterDraft) {
  const lists = new Map<string, (ReturnType<typeof offersOf>[number] & { isJoined: boolean })[]>();
  for (const step of creationSteps) {
    const { choices = [] } = options({ workflow: 'create', step, character: draft }, host);
    for (const { key, choice } of choices) {
      if (choice.type === 'pick' && choice.list) {
        const offer = offersOf(draft).find((found) => found.key === key)!;
        const isJoined = step === 'abilities' || step === 'spells';
        lists.set(choice.list, [...(lists.get(choice.list) ?? []), { ...offer, choice, isJoined }]);
      }
    }
  }
  lists.delete(masteryList);
  return [...lists.values()].map((members) => members as ((typeof members)[number] & { choice: PickChoice })[]);
}

// Why: a spell in a spellbook needs a slot at the Wizard level that adds it, and that changes at every odd level up to 17.
function fieldsOfList<M extends { key: string; choice: PickChoice }>(members: M[]): M[][] {
  const wizardLevel = (key: string) => Number(/-(\d+)$/.exec(key)?.[1] ?? 3);
  const fields = new Map<number, M[]>();
  for (const member of members) {
    const isOfSpellbook = member.choice.grantAs === 'spellbook';
    const field = isOfSpellbook ? Math.min(9, Math.ceil(wizardLevel(member.key) / 2)) : 0;
    fields.set(field, [...(fields.get(field) ?? []), member]);
  }
  return [...fields.values()];
}

const picksOf = (draft: CharacterDraft, key: string) => draft.choices[key]!.entries!;

function withPick(draft: CharacterDraft, key: string, index: number, id: string): CharacterDraft {
  const entries = picksOf(draft, key).map((own, found) => (found === index ? id : own));
  return { ...draft, choices: { ...draft.choices, [key]: { entries } } };
}

// Why: a cantrip that a feat teaches too is marked with the feat, also in a joined field.
function isOnlyFrom(draft: CharacterDraft, id: string, members: readonly { key: string }[]): boolean {
  const found = activeCharacter(draft, host).entries.find(({ entry }) => entry.id === id);
  return !!found?.sources.every(({ from }) => members.some(({ key }) => key === from));
}

describe('the choices of one list', () => {
  const spellLists: [string, string[]][] = [
    ['bard', ['cantrips', 'prepared-spells']],
    ['cleric', ['cantrips', 'prepared-spells']],
    ['druid', ['cantrips', 'prepared-spells']],
    ['paladin', ['prepared-spells']],
    ['ranger', ['prepared-spells']],
    ['sorcerer', ['cantrips', 'prepared-spells']],
    ['warlock', ['cantrips', 'prepared-spells']],
    ['wizard', ['cantrips', 'prepared-spells', 'spellbook']],
  ];

  it.each(spellLists)('are one per kind of spell for a %s, with its feature', (classId, kinds) => {
    const ofClass = offersOf(of(classId)).flatMap(({ key, choice }) =>
      key.startsWith('dnd-2024:class:') && choice.type === 'pick' && choice.from?.types?.includes('spell')
        ? [choice]
        : [],
    );
    const feature = `dnd-2024:feature:${classId}-${classId === 'warlock' ? 'pact-magic' : 'spellcasting'}`;

    expect(new Set(ofClass.map(({ list }) => list))).toEqual(new Set(kinds.map((kind) => `${classId}-${kind}`)));
    expect(new Set(ofClass.map((choice) => choice.feature))).toEqual(new Set([feature]));
  });

  it.each([
    ['cleric', 'divine-order', 'thaumaturge'],
    ['druid', 'primal-order', 'magician'],
  ])('put the extra cantrip of a %s to the cantrips of the class', (classId, choiceId, option) => {
    const order = `dnd-2024:feature:${classId}-${choiceId}`;
    const draft = fighter({
      entries: [{ id: `dnd-2024:class:${classId}` }],
      choices: { [`${order}#${choiceId}`]: { options: [option] } },
    });
    const offers = offersOf(draft);
    const extra = offers.find(({ key }) => key === `${order}#${option}-cantrip`)!.choice as PickChoice;
    const ofClass = offers.find(({ key }) => key === `dnd-2024:class:${classId}#cantrips-1`)!.choice;

    expect(extra.list).toBe(`${classId}-cantrips`);
    expect(changesOf(extra)).toEqual([{ at: 'level-up', count: 1 }]);
    expect(changesOf(extra)).toEqual(changesOf(ofClass));
  });

  it.each(listClasses)('of a %s have equal offers in create, marked only where the app shows two', (classId) => {
    const draft = of(classId);
    const lists = listsOf(draft);
    const { states } = createOptions(draft);

    expect(lists.length).toBeGreaterThan(0);
    expect(lists.every((members) => members.length > 1)).toBe(true);
    for (const members of lists.flatMap(fieldsOfList)) {
      expect(new Set(members.map(({ choice }) => JSON.stringify(choice.from))).size).toBe(1);
      for (const { key, choice, isJoined } of members) {
        const occasions = JSON.stringify(changesOf(choice));
        const inField = members
          .filter((member) => JSON.stringify(changesOf(member.choice)) === occasions)
          .flatMap((member) => picksOf(draft, member.key))
          .filter((id) => isOnlyFrom(draft, id, members));
        const marked = states?.[key]?.owned?.map(({ id }) => id) ?? [];

        expect(picksOf(draft, key).every((id) => matchesFilter(byId(id), (choice as PickChoice).from))).toBe(true);
        const marksOfOthers = inField.filter((id) => !picksOf(draft, key).includes(id));
        expect(marked.filter((id) => inField.includes(id)).sort()).toEqual(isJoined ? [] : marksOfOthers.sort());
      }
    }
  });

  it.each(listClasses)('of a %s take one swap in each, and refuse the pick of another', (classId) => {
    const draft = of(classId);

    expect(issuesOf(draft)).toEqual([]);
    for (const members of listsOf(draft)) {
      const taken = members.flatMap(({ key }) => picksOf(draft, key));
      for (const [index, { key, choice }] of members.entries()) {
        const ofList = (character: CharacterDraft) =>
          issuesOf(character).filter((issue) => members.some((member) => member.key === issue.choice));
        const free = packEntries
          .filter((entry) => matchesFilter(entry, choice.from) && !taken.includes(entry.id))
          .some(({ id }) => ofList(withPick(draft, key, 0, id)).length === 0);
        const other = members[(index + 1) % members.length]!;
        const doubled = withPick(draft, key, 0, picksOf(draft, other.key)[0]!);

        expect(free, `${key} can swap`).toBe(true);
        expect(issuesOf(doubled).map(({ code }) => code)).toContain('not-allowed');
      }
    }
  });

  it('share the one change of Spell Mastery after a Long Rest, each with the spells of its own level', () => {
    const offers = offersOf(of('wizard')).flatMap(({ choice }) =>
      choice.type === 'pick' && choice.list === masteryList ? [choice] : [],
    );

    expect(offers.map(({ from }) => from?.tags)).toEqual([
      ['wizard', 'level-1'],
      ['wizard', 'level-2'],
    ]);
    expect(offers.map((choice) => changesOf(choice))).toEqual([
      [{ at: 'long-rest', count: 1 }],
      [{ at: 'long-rest', count: 1 }],
    ]);
  });

  it('leave out the picks of the others in level-up and list them as owned', () => {
    const draft = { ...of('fighter'), level: 4 };
    const [first, second] = ['weapon-mastery-1', 'weapon-mastery-4'].map((id) => `dnd-2024:class:fighter#${id}`);
    const { [second!]: _, ...choices } = draft.choices;
    const found = options({ workflow: 'level-up', step: 'features', character: { ...draft, choices } }, host);
    const choice = found.choices!.find(({ key }) => key === second)!.choice as PickChoice;

    expect(choice.from!.exceptIds).toEqual(expect.arrayContaining(picksOf(draft, first!)));
    expect(found.states?.[second!]?.owned?.map(({ id }) => id).sort()).toEqual(picksOf(draft, first!).sort());
  });

  const forms = ['known-forms', 'known-forms-4', 'known-forms-8'].map(
    (id) => `dnd-2024:feature:druid-wild-shape#${id}`,
  );
  const offersForm = (choice: Choice, id: string) =>
    choice.type === 'pick' && matchesFilter(byId(id), choice.from as PickChoice['from']);

  it('hide the forms of the others in level-up', () => {
    const [first, second] = forms;
    const { [second!]: _, ...choices } = of('druid').choices;
    const character = { ...of('druid'), level: 4, choices };
    const { choice } = options({ workflow: 'level-up', step: 'features', character }, host).choices!.find(
      ({ key }) => key === second,
    )!;

    expect(picksOf(character, first!).filter((id) => offersForm(choice, id))).toEqual([]);
  });

  it('lock a beast without a challenge rating, and leave a fly open that has one', () => {
    const [first] = forms;
    const { [first!]: _, ...choices } = of('druid').choices;
    const character = { ...of('druid'), level: 8, choices };
    const [insect, fly] = ['giant-insect', 'giant-fly'].map((id) => `dnd-2024:monster:${id}`);
    const { choices: offered, states } = options({ workflow: 'change-choices', step: 'class', character }, host);
    const { choice } = offered!.find(({ key }) => key === first)!;
    const locks = (states?.[first!]?.limits ?? []).filter(({ max }) => max === 0);
    const reasonFor = (id?: string) => locks.find((lock) => lock.options.includes(id!))?.reason;

    expect([insect, fly].map((id) => offersForm(choice, id!))).toEqual([true, true]);
    expect(reasonFor(insect)).toMatch(/Challenge Rating/);
    expect(reasonFor(fly)).toBeUndefined();
  });

  it('leave the beast without a challenge rating open where no level limits the rating', () => {
    const shape = byId('dnd-2024:feature:druid-wild-shape');
    const unlimited = JSON.parse(
      JSON.stringify(shape).replaceAll(/"maxChallengeRating":("[^"]*"|[\d.]+),?/g, ''),
    ) as Entry;
    const [first] = forms;
    const { [first!]: _, ...choices } = of('druid').choices;
    const { states } = options(
      { workflow: 'change-choices', step: 'class', character: { ...of('druid'), level: 8, choices } },
      testHost({ extra: [unlimited] }),
    );

    expect(JSON.stringify(unlimited)).not.toContain('maxChallengeRating');
    expect(
      (states?.[first!]?.limits ?? []).flatMap((limit) => (limit.max === 0 ? limit.options : [])),
    ).not.toContain('dnd-2024:monster:giant-insect');
  });

  it('offer the forms of one field equally in change-choices, and keep a noted double pick', () => {
    const draft = of('druid');
    const offered = (character: CharacterDraft, key: string) =>
      options({ workflow: 'change-choices', step: 'class', character }, host).choices!.find(
        (found) => found.key === key,
      )!.choice as PickChoice;
    const filters = forms.map((key) => JSON.stringify(offered(draft, key).from));

    expect(new Set(filters).size).toBe(1);
    expect(forms.flatMap((key) => picksOf(draft, key)).every((id) => offersForm(offered(draft, forms[0]!), id))).toBe(
      true,
    );

    const double = picksOf(draft, forms[0]!)[0]!;
    const migrated = plugin.migrate!(withPick(draft, forms[1]!, 0, double), '1.11.0', host);

    expect(offersForm(offered(migrated, forms[1]!), double)).toBe(true);
    expect(validateStep({ workflow: 'change-choices', step: 'class', character: migrated }, host)).toEqual([]);
  });

  it('take a repeatable feat twice, and another feat only once', () => {
    const feat = (slug: string, isRepeatable: boolean): Entry => ({
      id: `dnd-2024:feat:${slug}`,
      type: 'feat',
      name: text(slug),
      tags: ['glass'],
      data: { category: 'general', repeatable: isRepeatable },
      choices: [{ id: 'bonus', type: 'assign', targets: ['con', 'wis'], patterns: [[1]] }],
    });
    const pick = (id: string): Choice => ({
      id,
      type: 'pick',
      count: 1,
      list: 'glassfolk-gifts',
      from: { types: ['feat'], tags: ['glass'] },
    });
    const [again, once] = [feat('glass-again', true), feat('glass-once', false)];
    const folk: Entry = {
      id: 'dnd-2024:species:glassfolk',
      type: 'species',
      name: text('Glassfolk'),
      choices: [pick('first'), pick('second')],
    };
    const book = testHost({ extra: [again!, once!, folk] });
    const keys = ['first', 'second'].map((id) => `${folk.id}#${id}`);
    const twice = ({ id }: Entry) =>
      hero('fighter', 'glassfolk', 1, { choices: Object.fromEntries(keys.map((key) => [key, { entries: [id] }])) });
    const refused = (entry: Entry) => issuesOf(twice(entry), book).filter(({ choice }) => keys.includes(choice!));

    expect(refused(again!)).toEqual([]);
    expect(refused(once!).map(({ code }) => code)).toEqual(['not-allowed', 'not-allowed']);
  });

  it('give each chosen weapon its mastery and explanation, in both languages', () => {
    const draft = of('fighter');
    const weapon = picksOf(draft, 'dnd-2024:class:fighter#weapon-mastery-4')[0]!;
    const described = (locale: string) =>
      createOptions(draft, testHost({ locale })).states['dnd-2024:class:fighter#weapon-mastery-1']!.options![weapon]!
        .description!;

    expect(described('en')).toMatch(/^(Cleave|Graze|Nick|Push|Sap|Slow|Topple|Vex): \S/);
    expect(described('de')).not.toBe(described('en'));
  });

  it('keep a double pick that a character already had, and refuse a new one', () => {
    const [first, second] = ['known-forms', 'known-forms-4'].map((id) => `dnd-2024:feature:druid-wild-shape#${id}`);
    const before = of('druid');
    const old = withPick(before, second!, 0, picksOf(before, first!)[0]!);
    const migrated = plugin.migrate!(old, '1.11.0', host);
    const fresh = withPick(migrated, second!, 1, picksOf(migrated, first!)[1]!);

    expect(migrated.choices).toEqual(old.choices);
    expect(issuesOf(migrated)).toEqual([]);
    expect(issuesOf(fresh).map(({ code }) => code)).toContain('not-allowed');
    expect(plugin.migrate!(migrated, '1.11.0', host)).toEqual(migrated);
  });
});

describe('a spell that a change after a rest gives too', () => {
  const landKey = 'dnd-2024:feature:circle-of-the-land-circle-of-the-land-spells#land';
  const { choices = [], progression } = byId(landKey.split('#')[0]!);
  const optionsOf = (choice: Choice) => (choice.type === 'pick' ? (choice.options ?? []) : []);
  const lands = choices.flatMap(optionsOf);
  const everyLevel = [...choices, ...(progression?.steps ?? []).flatMap((step) => step.choices ?? [])];
  const spellsOf = (land: string) =>
    everyLevel
      .flatMap(optionsOf)
      .filter(({ id }) => id === land)
      .flatMap(({ grants = [] }) => grants)
      .flatMap((grant) => (grant.type === 'entry' && grant.entry ? [grant.entry] : []));
  const swaps = lands.flatMap(({ id: from }) =>
    lands.filter(({ id }) => id !== from).map(({ id: to }) => ({ from, to })),
  );
  const withLand = (draft: CharacterDraft, land: string): CharacterDraft => ({
    ...draft,
    choices: { ...draft.choices, [landKey]: { options: [land as 'land'] } },
  });
  const preparing = (draft: CharacterDraft) =>
    offersOf(draft).filter(({ key }) => key.startsWith('dnd-2024:class:') && key.includes('#prepared-spells-'));

  function withPrepared(draft: CharacterDraft, spells: string[]): CharacterDraft {
    const free = preparing(draft).reverse();
    return spells.reduce((character, id) => {
      const place = free.findIndex(({ choice }) => matchesFilter(byId(id), (choice as PickChoice).from));
      return place < 0 ? character : withPick(character, free.splice(place, 1)[0]!.key, 0, id);
    }, draft);
  }

  function heldButNotOffered(draft: CharacterDraft): string[] {
    const { choices: offered, states } = createOptions(draft);
    return preparing(draft).flatMap(({ key }) => {
      const { choice } = offered.find((found) => found.key === key)!;
      const locked = (states[key]?.limits ?? []).filter(({ max }) => max === 0).flatMap((limit) => limit.options);
      return picksOf(draft, key).filter(
        (id) => locked.includes(id) || !matchesFilter(byId(id), (choice as PickChoice).from),
      );
    });
  }

  it.each(swaps)('stays prepared after the swap from $from to $to', ({ from, to }) => {
    const spells = spellsOf(to).filter((id) => !spellsOf(from).includes(id));
    const before = withPrepared(withLand(of('druid'), from), spells);
    const prepared = preparing(before).flatMap(({ key }) => picksOf(before, key));

    expect(spells.some((id) => prepared.includes(id))).toBe(true);
    expect(issuesOf(before)).toEqual([]);
    expect(issuesOf(withLand(before, to))).toEqual([]);
    expect(heldButNotOffered(withLand(before, to))).toEqual([]);
  });

  const masteryKey = 'dnd-2024:feature:wizard-spell-mastery#level-1-spell';

  function takingAPreparedSpell(takingKey: string) {
    const draft = of('wizard');
    const taking = offersOf(draft).find(({ key }) => key === takingKey)!.choice as PickChoice;
    const canBeTaken = (id: string) =>
      matchesFilter(byId(id), taking.from) && (takingKey !== masteryKey || byId(id).data?.castingTime === 'Action');
    const from = preparing(draft).find(({ key }) => picksOf(draft, key).some(canBeTaken))!;
    const spell = picksOf(draft, from.key).find(canBeTaken)!;
    return { draft: withPick(draft, takingKey, 0, spell), from: from.key, spell };
  }

  it('stays prepared when Spell Mastery takes it, and is not offered to another choice', () => {
    const { draft, from, spell } = takingAPreparedSpell(masteryKey);
    const other = preparing(draft).find(({ key }) => key !== from)!;

    expect(issuesOf(draft)).toEqual([]);
    expect(heldButNotOffered(draft)).toEqual([]);
    expect(matchesFilter(byId(spell), (other.choice as PickChoice).from)).toBe(false);
  });

  it('is refused in both choices of one list that hold it', () => {
    const { draft, from, spell } = takingAPreparedSpell(masteryKey);
    const other = preparing(draft).find(({ key }) => key !== from)!.key;

    expect(issuesOf(withPick(draft, other, 0, spell)).map(({ choice }) => choice)).toEqual([from, other]);
  });

  const paladinSpells = (level: number) => `dnd-2024:class:paladin#prepared-spells-${level}`;

  function paladin(level: number, prepared: Record<number, string[]>): CharacterDraft {
    const picks = Object.entries({ 1: ['bless', 'cure-wounds'], 2: ['command'], 3: ['heroism'], ...prepared }).map(
      ([at, slugs]) => [paladinSpells(Number(at)), { entries: slugs.map((slug) => `dnd-2024:spell:${slug}`) }],
    );
    return { ...of('paladin'), level, choices: { ...of('paladin').choices, ...Object.fromEntries(picks) } };
  }

  it('stays prepared when the subclass gives it later, so that a change after a rest passes', () => {
    const draft = paladin(3, { 1: ['shield-of-faith', 'cure-wounds'] });
    const masteries = offersOf(draft).find(({ choice }) => choice.type === 'pick' && choice.grantAs === 'mastery')!;
    const weapon = packEntries.find(
      ({ id, type }) =>
        type === 'weapon' &&
        !picksOf(draft, masteries.key).includes(id) &&
        matchesFilter(byId(id), (masteries.choice as PickChoice).from),
    )!;

    expect(issuesOf(draft)).toEqual([]);
    expect(issuesOf(withPick(draft, masteries.key, 0, weapon.id))).toEqual([]);
    expect(heldButNotOffered(draft)).toEqual([]);
  });

  it('stays prepared when Signature Spells takes it', () => {
    const { draft } = takingAPreparedSpell('dnd-2024:feature:wizard-signature-spells#signature-spells');

    expect(issuesOf(draft)).toEqual([]);
    expect(heldButNotOffered(draft)).toEqual([]);
  });

  const signatureKey = 'dnd-2024:feature:wizard-signature-spells#signature-spells';

  it.each([
    { takingKey: masteryKey, level: 19 },
    { takingKey: masteryKey, level: 20 },
    { takingKey: signatureKey, level: 20 },
  ])('stays prepared in the choice of level $level when $takingKey takes it', ({ takingKey, level }) => {
    const { draft, from, spell } = takingAPreparedSpell(takingKey);
    const holder = `dnd-2024:class:wizard#prepared-spells-${level}`;
    const freed = withPick(draft, from, picksOf(draft, from).indexOf(spell), picksOf(draft, holder)[0]!);
    const held = withPick(freed, holder, 0, spell);
    const others = preparing(held).filter(({ key }) => key !== holder);

    expect(issuesOf(held)).toEqual([]);
    expect(heldButNotOffered(held)).toEqual([]);
    expect(others.filter(({ choice }) => matchesFilter(byId(spell), (choice as PickChoice).from))).toEqual([]);
  });

  it('is refused when two choices that draw from the spellbook always prepare it', () => {
    const glass: Entry = {
      id: 'dnd-2024:feature:glass-mastery',
      type: 'feature',
      name: text('Glass Mastery'),
      data: { choiceRules: [{ choice: 'spell', requiresRole: 'spellbook' }] },
      choices: [{ id: 'spell', type: 'pick', count: 1, from: { types: ['spell'] }, grantAs: 'always-prepared' }],
    };
    const { draft, spell } = takingAPreparedSpell(masteryKey);
    const both: CharacterDraft = {
      ...draft,
      entries: [...draft.entries, { id: glass.id }],
      choices: { ...draft.choices, [`${glass.id}#spell`]: { entries: [spell] } },
    };

    expect(issuesOf(both, testHost({ extra: [glass] }))).toContainEqual(
      expect.objectContaining({ choice: masteryKey, code: 'not-allowed' }),
    );
  });

  it.each([3, 4])('is refused in a choice of level %i when the subclass gives it at level 3', (level) => {
    const draft = paladin(level, { [level]: ['shield-of-faith'] });

    expect(issuesOf(draft)).toContainEqual(
      expect.objectContaining({ choice: paladinSpells(level), code: 'not-allowed' }),
    );
  });

  it('is refused in both of two choices of a class', () => {
    const refused = issuesOf(paladin(3, { 2: ['cure-wounds'] })).filter(({ code }) => code === 'not-allowed');

    expect(refused.map(({ choice }) => choice)).toEqual([paladinSpells(1), paladinSpells(2)]);
  });

  const refusedCantrip = (character: CharacterDraft, key: string) =>
    issuesOf(character).some(({ choice, code }) => choice === key && code === 'not-allowed');

  it('is refused when two choices that change pick it', () => {
    const tome = 'dnd-2024:feature:warlock-pact-of-the-tome';
    const keys = [`${tome}#tome-cantrips`, 'dnd-2024:species:elf#high-elf-cantrip'];
    const [light, mending, message] = ['light', 'mending', 'message'].map((id) => `dnd-2024:spell:${id}`);
    const elf = (cantrip: string) =>
      hero('warlock', 'elf', 1, {
        entries: [{ id: 'dnd-2024:class:warlock' }, { id: 'dnd-2024:species:elf' }, { id: tome }],
        choices: {
          'dnd-2024:species:elf#lineage': { options: ['high-elf'] },
          [keys[0]!]: { entries: [light!, mending!, message!] },
          [keys[1]!]: { entries: [cantrip] },
        },
      });

    expect(keys.map((key) => refusedCantrip(elf(light!), key))).toEqual([true, true]);
    expect(keys.map((key) => refusedCantrip(elf('dnd-2024:spell:prestidigitation'), key))).toEqual([false, false]);
  });

  it('is refused when a fixed source gives it', () => {
    const key = 'dnd-2024:class:cleric#cantrips-1';
    const cleric = (speciesId: string) =>
      hero('cleric', speciesId, 1, {
        choices: {
          [key]: { entries: ['thaumaturgy', 'light', 'guidance'].map((id) => `dnd-2024:spell:${id}`) },
        },
      });

    expect(refusedCantrip(cleric('tiefling'), key)).toBe(true);
    expect(refusedCantrip(cleric('human'), key)).toBe(false);
  });
});

describe('the uses that a rest gives back', () => {
  const partly = [
    { rest: 'short-rest', amount: 1 },
    { rest: 'long-rest', amount: 'all' },
  ];

  it.each([
    ['barbarian', 'rage'],
    ['fighter', 'secondWind'],
    ['druid', 'wildShape'],
    ['cleric', 'channelDivinity'],
    ['paladin', 'channelDivinity'],
  ])('give a %s one use of %s back after a short rest', (classId, resource) => {
    expect(deriveStats(of(classId), host).resources![resource]!.recharges).toEqual(partly);
  });

  it('name one rest for every other resource', () => {
    const some = ['rage', 'secondWind', 'wildShape', 'channelDivinity'];
    const parted = characters.flatMap(({ draft }) =>
      Object.entries(deriveStats(draft, host).resources!)
        .filter(([key, { recharges }]) => recharges && !some.includes(key))
        .map(([key]) => key),
    );

    expect(parted).toEqual([]);
  });

  it.each([
    [1, 'long-rest'],
    [5, 'short-rest'],
  ])('leave the Bardic Inspiration of level %i with its rest', (level, recharge) => {
    expect(deriveStats(hero('bard', 'human', level), host).resources!.bardicInspiration).toMatchObject({ recharge });
  });

  function glass(recharge: string, recovers: { rest: string; amount: number }[]) {
    const entry: Entry = {
      id: 'dnd-2024:feature:glass-flask',
      type: 'feature',
      name: text('a'),
      data: {
        uses: [{ resource: 'glass', max: { kind: 'fixed', amount: 3 }, recharge }],
        recovers: recovers.map((rule) => ({ resource: 'glass', ...rule })),
      },
    };
    const draft = fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id: entry.id }] });
    return deriveStats(draft, testHost({ extra: [entry] })).resources!.glass;
  }

  it('count the greatest part of several rules', () => {
    const rules = [1, 2].map((amount) => ({ rest: 'short-rest', amount }));

    expect(glass('long-rest', rules)).toEqual({
      max: 3,
      recharges: [
        { rest: 'short-rest', amount: 2 },
        { rest: 'long-rest', amount: 'all' },
      ],
    });
  });

  it.each([
    ['short-rest', 'short-rest'],
    ['short-rest', 'long-rest'],
    ['long-rest', 'long-rest'],
  ])('keep a resource of a %s that a rule for the %s gives nothing more', (recharge, rest) => {
    expect(glass(recharge, [{ rest, amount: 1 }])).toEqual({ max: 3, recharge });
  });
});

describe('the cantrip of the High Elf', () => {
  const key = 'dnd-2024:species:elf#high-elf-cantrip';
  const prestidigitation = 'dnd-2024:spell:prestidigitation';
  const elf = (choices: CharacterDraft['choices'] = {}) =>
    hero('fighter', 'elf', 1, {
      choices: {
        'dnd-2024:species:elf#lineage': { options: ['high-elf'] },
        'dnd-2024:species:elf#spellcasting-ability': { options: ['int'] },
        ...choices,
      },
    });
  const spellsStep = (character: CharacterDraft) =>
    validateStep({ workflow: 'create', step: 'spells', character }, host);

  it('is chosen when a new elf is created', () => {
    expect(spellsStep(elf())).toEqual([expect.objectContaining({ choice: key, code: 'missing' })]);
    expect(spellsStep(elf({ [key]: { entries: ['dnd-2024:spell:light'] } }))).toEqual([]);
  });

  it('stays Prestidigitation for an elf of an earlier version', () => {
    const migrated = plugin.migrate!(elf(), '1.11.0', host);

    expect(migrated.choices[key]).toEqual({ entries: [prestidigitation] });
    expect(listed(migrated).ids).toContain(prestidigitation);
    expect(spellsStep(migrated)).toEqual([]);
    expect(plugin.migrate!(migrated, '1.11.0', host)).toEqual(migrated);
  });

  it('keeps another selection', () => {
    const draft = elf({ [key]: { entries: ['dnd-2024:spell:light'] } });

    expect(plugin.migrate!(draft, '1.11.0', host).choices).toEqual(draft.choices);
  });

  it('is not given to another lineage', () => {
    const drow = hero('fighter', 'elf', 1, { choices: { 'dnd-2024:species:elf#lineage': { options: ['drow'] } } });

    expect(plugin.migrate!(drow, '1.11.0', host)).toEqual(drow);
  });
});

function withoutNewFields(entry: Entry): Entry {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.filter((item) => (item as Partial<Grant> & { as?: string }).as !== 'species-trait').map(strip);
    }
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    const isPick = (value as { type?: unknown }).type === 'pick';
    const gone = ['changeCount', 'initial', ...(isPick ? ['feature', 'list'] : [])];
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !gone.includes(key))
        .map(([key, found]) => [key, strip(found)]),
    );
  };
  return strip(entry) as Entry;
}

describe('a content pack', () => {
  const stripped = testHost({
    extra: packEntries.filter(({ type }) => type === 'class' || type === 'species').map(withoutNewFields),
  });

  function kept(draft: CharacterDraft, on: typeof host) {
    const { resources, actions } = deriveStats(draft, on);
    const offers = offeredChoices(activeCharacter(draft, on));
    return {
      resources,
      actions: actions!.map(({ id }) => id),
      choices: offers.map(({ key }) => key),
      masteryRests: offers.flatMap(({ choice }) =>
        choice.type === 'pick' && choice.grantAs === 'mastery' ? [changesOf(choice).map(({ at }) => at)] : [],
      ),
    };
  }

  it.each([...characters.map(({ draft }) => draft), ...speciesAtLevel20])(
    'that replaces an SRD class and species without the new fields loses nothing',
    (draft) => {
      expect(kept(draft, stripped)).toEqual(kept(draft, host));
    },
  );

  it('that replaces a species without its trait entries keeps the action at the species', () => {
    const { actions } = deriveStats(hero('fighter', 'dragonborn', 20), stripped);

    expect(actions!.find(({ id }) => id === 'dragonborn-breath-weapon')!.entry).toBe('dnd-2024:species:dragonborn');
  });

  it('that uses the new fields gets its trait, its list and its recovery', () => {
    const trait: Entry = {
      id: 'dnd-2024:feature:glassfolk-shine',
      type: 'feature',
      name: text('Shine'),
      description: text('Shine'),
      data: { species: 'glassfolk' },
    };
    const pick = (id: string): Choice => ({
      id,
      type: 'pick',
      count: 1,
      list: 'glassfolk-tools',
      feature: trait.id,
      from: { types: ['tool'] },
    });
    const folk: Entry = {
      id: 'dnd-2024:species:glassfolk',
      type: 'species',
      name: text('Glassfolk'),
      grants: [{ type: 'entry', entry: trait.id, as: 'species-trait' } satisfies Grant],
      choices: [pick('first'), pick('second')],
      data: {
        choiceRules: ['first', 'second'].map((choice) => ({ choice, change: 'short-rest', changeCount: 1 })),
        actions: [{ id: 'shine', feature: trait.id, resource: 'shine', text: text('Shine.') }],
        uses: [{ resource: 'shine', max: { kind: 'fixed', amount: 2 }, recharge: 'long-rest' }],
        recovers: [{ resource: 'shine', rest: 'short-rest', amount: 1 }],
      },
    };
    const book = testHost({ extra: [trait, folk] });
    const character = hero('fighter', 'glassfolk', 1);
    const stats = deriveStats(character, book);
    const offered = options({ workflow: 'create', step: 'skills', character }, book).choices ?? [];
    const own = [...offered, ...createOptions(character, book).choices].find(({ key }) => key === `${folk.id}#first`)!;

    expect(stats.groups!.map(({ id }) => id)).toContain('species-glassfolk');
    expect(stats.actions!.find(({ resource }) => resource === 'shine')!.entry).toBe(trait.id);
    expect(stats.resources!.shine!.recharges).toHaveLength(2);
    expect(changesOf(own.choice as PickChoice)).toEqual([
      { at: 'short-rest', count: 1 },
      { at: 'long-rest', count: 1 },
    ]);
  });
});
