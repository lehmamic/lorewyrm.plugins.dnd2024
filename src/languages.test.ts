import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type Choice,
  countRange,
  type Entry,
  type EntryFilter,
  entrySections,
  isLimitBroken,
  type PluginPack,
  type StepIssue,
  type StepOptions,
  type StepRequest,
  sum,
} from '@lorewyrm/plugin-api';
import { createFakeHost, readPluginDirectory } from '@lorewyrm/plugin-api/testing';

import { deriveStats } from './stats';
import plugin from './system';
import { fighter, testHost } from './test/characters';
import { pack } from './test/pack';
import { options } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;
type ChoiceState = NonNullable<StepOptions['states']>[string];
type Offer = { key: string; choice: PickChoice; state: ChoiceState };
type Request = Partial<Pick<StepRequest, 'workflow' | 'step' | 'ruleOptions' | 'kept'>> & { locale?: string };

const id = (local: string) => `dnd-2024:${local}`;
const language = (slug: string) => id(`language:${slug}`);
const languages = (...slugs: string[]) => ({ entries: slugs.map(language) });

const createKey = 'create#languages';
const rogueKey = id('feature:rogue-thieves-cant#language');
const rangerKey = id('feature:ranger-deft-explorer#languages');
const allowed = { 'rare-languages': true };
const rare = [
  'abyssal',
  'celestial',
  'deep-speech',
  'druidic',
  'infernal',
  'primordial',
  'sylvan',
  'thieves-cant',
  'undercommon',
].map(language);

const entry = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local.split(':')[1]!, de: local.split(':')[1]! },
  ...rest,
});
const speaks = (local: string, count = 1, from: Omit<EntryFilter, 'types'> = {}): Entry =>
  entry(local, { choices: [{ id: 'tongue', type: 'pick', count, from: { types: ['language'], ...from } }] });
const ordinary = (local: string, rest: Pick<PickChoice, 'from' | 'grantAs' | 'options'>): Entry =>
  entry(local, { choices: [{ id: 'tongue', type: 'pick', count: 1, ...rest }] });
const learnsAtTwo = (local: string, ...features: string[]): Entry =>
  entry(local, {
    progression: {
      track: 'level',
      steps: [{ at: 2, grants: features.map((feature) => ({ type: 'entry' as const, entry: id(feature) })) }],
    },
  });
const tongueOf = (local: string) => id(`${local}#tongue`);

const invented: Entry[] = [
  entry('language:glimmer', { tags: ['rare'] }),
  entry('language:pebble-talk', { tags: ['standard'] }),
  entry('language:hum'),
  speaks('feature:lorekeeper'),
  speaks('feature:envoy', 1, { ids: [language('elvish'), language('abyssal')] }),
  speaks('feature:trader', 1, { tags: ['standard'] }),
  speaks('feature:hermit', 1, { anyTags: ['rare'] }),
  speaks('feature:pilgrim', 1, { exceptIds: [language('abyssal')] }),
  speaks('feat:polyglot'),
  speaks('species:chatter-folk'),
  speaks('background:courier'),
  speaks('subclass:chronicler'),
  entry('feature:translator', {
    choices: [{ id: 'kit', type: 'pick', count: 1, from: { types: ['language', 'tool'] } }],
  }),
  ordinary('feature:mixer', { from: { types: ['language', 'tool'] } }),
  ordinary('feature:scribe', { from: { types: ['language'] }, grantAs: 'proficiency' }),
  ordinary('feature:drifter', { from: { types: ['language'] }, options: [{ id: 'none', label: { en: 'None' } }] }),
  ordinary('feature:keeper', {
    from: { types: ['language', 'tool'], ids: [language('hum'), language('elvish'), language('glimmer')] },
  }),
  speaks('feature:hum-singer', 1, { ids: [language('hum')] }),
  speaks('feature:grove-friend', 2, { ids: [language('druidic'), language('elvish')] }),
  speaks('feature:gatekeeper', 1, { ids: [language('abyssal')] }),
  entry('feature:dabbler', {
    choices: [{ id: 'tongue', type: 'pick', count: 1, optional: true, from: { types: ['language'] } }],
  }),
  entry('feature:wanderer', {
    choices: [{ id: 'tongue', type: 'pick', count: { min: 1, max: 2 }, from: { types: ['language'] } }],
  }),
  entry('feature:elf-friend', {
    choices: [
      { id: 'tongue', type: 'pick', count: 1, optional: true, from: { types: ['language'], ids: [language('elvish')] } },
    ],
  }),
  learnsAtTwo('species:late-singer', 'feature:hum-singer'),
  learnsAtTwo('species:late-gatekeeper', 'feature:gatekeeper'),
  learnsAtTwo('species:late-scholar', 'feature:lorekeeper'),
  learnsAtTwo('species:late-dabbler', 'feature:dabbler'),
  learnsAtTwo('species:late-pair', 'feature:gatekeeper', 'feature:lorekeeper'),
  ordinary('feature:hummer', { from: { types: ['language', 'tool'], ids: [language('hum')] } }),
];

const host = testHost({ extra: invented });
const { bundle, compendium, snapshots } = readPluginDirectory(`${import.meta.dirname}/..`);
const server = createFakeHost({ entries: [...compendium, ...invented] });
server.load(bundle);

function character(
  owned: string[],
  choices: CharacterDraft['choices'] = {},
  rest: Partial<CharacterDraft> = {},
): CharacterDraft {
  return fighter({ entries: owned.map((local) => ({ id: id(local) })), choices, ...rest });
}

function fieldsOf(
  draft: CharacterDraft,
  { workflow = 'create', step = 'species', locale, ...rules }: Request = {},
): Offer[] {
  const result = options(
    { workflow, step, character: draft, ...rules },
    locale ? testHost({ extra: invented, locale }) : host,
  );
  return (result.choices ?? []).flatMap(({ key, choice }) =>
    choice.type === 'pick' && choice.from?.types?.join() === 'language'
      ? [{ key, choice, state: result.states![key]! }]
      : [],
  );
}

function offerOf(draft: CharacterDraft, request: Request = {}): Offer | undefined {
  const fields = fieldsOf(draft, request);
  const [first] = fields;
  if (!first) {
    return undefined;
  }
  const counts = fields.map(({ choice }) => countRange(choice.count));
  const min = sum(counts.map((count) => count.min));
  const max = sum(counts.map((count) => count.max));
  const owned = new Map(fields.flatMap(({ state }) => state.owned ?? []).map((row) => [row.id, row]));
  return {
    key: first.key,
    choice: { ...first.choice, count: min === max ? max : { min, max } },
    state: {
      description: fields.map(({ state }) => state.description).join(' '),
      owned: [...owned.values()],
      options: Object.assign({}, ...fields.map(({ state }) => state.options)),
    },
  };
}

function play(draft: CharacterDraft, slugs: readonly string[], request: Request = {}) {
  let current = draft;
  const accepted: string[] = [];
  const reasons: string[] = [];
  for (const id of slugs.map(language)) {
    const open = fieldsOf(current, request).flatMap(({ key, choice, state }) => {
      const picks = current.choices[key]?.entries ?? [];
      return picks.length < countRange(choice.count).max && !choice.from!.exceptIds!.includes(id)
        ? [
            {
              key,
              picks: [...picks, id],
              broken: (state.limits ?? []).find((limit) => isLimitBroken(limit, [...picks, id])),
            },
          ]
        : [];
    });
    const field = open.find(({ broken }) => !broken);
    if (field) {
      current = { ...current, choices: { ...current.choices, [field.key]: { entries: field.picks } } };
      accepted.push(id);
    } else {
      reasons.push(...open.slice(0, 1).map(({ broken }) => broken!.reason));
    }
  }
  return { draft: current, accepted, reasons };
}

const levelUp = (draft: CharacterDraft, request: Request = {}) =>
  offerOf(draft, { workflow: 'level-up', step: 'features', ...request });

function isRefused(draft: CharacterDraft, ...slugs: string[]): boolean {
  return play(draft, slugs).accepted.length < slugs.length;
}

function reasonsAgainst(draft: CharacterDraft, ...slugs: string[]): string[] {
  return play(draft, slugs).reasons;
}

function mostRare(draft: CharacterDraft, request: Request = {}): number {
  return play(
    draft,
    rare.map((entryId) => entryId.split(':')[2]!),
    request,
  ).accepted.length;
}

const confirmed = ({ state }: Offer) => Object.keys(state.options ?? {}).sort();
const owned = ({ state }: Offer) => state.owned!.map(({ label, origin }) => [label, origin]);

function issuesOf(draft: CharacterDraft, request: Partial<StepRequest> = {}): StepIssue[] {
  const step = { workflow: 'create', step: 'species', character: draft, ...request };
  const found = server.call('dnd-2024', 'validateStep', step) as StepIssue[];
  return found.filter(({ choice }) => choice !== undefined && /#(languages?|tongue)$/.test(choice));
}

// Why: the drafts store all picks where earlier versions did, and migrate hands them out.
const migrate = (draft: CharacterDraft) => plugin.migrate!(draft, '1.4.0', host);
const codesOf = (draft: CharacterDraft, request: Partial<StepRequest> = {}) => [
  ...new Set(issuesOf(migrate(draft), request).map(({ code }) => code)),
];

describe('Common', () => {
  const languagesOf = (draft: CharacterDraft) =>
    deriveStats(draft, testHost())
      .entries!.map((entry) => entry.id)
      .filter((entryId) => entryId.startsWith(id('language:')));

  it.each([
    { name: 'a new character', draft: character(['class:fighter']), rest: [] },
    {
      name: 'a character who picked another language',
      draft: character(['class:fighter'], { [createKey]: languages('elvish') }),
      rest: [language('elvish')],
    },
    {
      name: 'a character who picked Common before',
      draft: character(['class:fighter'], { [createKey]: languages('elvish', 'common') }),
      rest: [language('elvish')],
    },
  ])('is the first language of $name, once', ({ draft, rest }) => {
    expect(languagesOf(draft)).toEqual([language('common'), ...rest]);
  });
});

describe('the language choice', () => {
  it.each([
    { name: 'a fighter', entries: ['class:fighter'], level: 1, count: 2, without: 0, within: 1 },
    { name: 'a druid', entries: ['class:druid'], level: 1, count: 2, without: 0, within: 1 },
    { name: 'a rogue', entries: ['class:rogue'], level: 1, count: 3, without: 1, within: 2 },
    { name: 'a ranger made on level 3', entries: ['class:ranger'], level: 3, count: 4, without: 2, within: 3 },
    {
      name: 'an invented feature',
      entries: ['class:fighter', 'feature:lorekeeper'],
      level: 1,
      count: 3,
      without: 1,
      within: 2,
    },
  ])('gives $name $count picks', ({ entries, level, count, without, within }) => {
    const draft = character(entries, {}, { level });
    const strict = offerOf(draft)!;
    const open = offerOf(draft, { ruleOptions: allowed })!;

    expect([strict.key, strict.choice.count, open.choice.count]).toEqual([createKey, count, count]);
    expect([mostRare(draft), mostRare(draft, { ruleOptions: allowed })]).toEqual([without, within]);
    expect(confirmed(strict)).toEqual([]);
  });

  it('offers both tables and leaves out only what the character knows', () => {
    const offer = offerOf(character(['class:rogue']))!;

    expect(offer.choice.label).toEqual({ en: 'Languages', de: 'Sprachen' });
    expect(offer.choice.from).toEqual({
      types: ['language'],
      anyTags: ['standard', 'rare'],
      exceptIds: [language('common'), language('thieves-cant')],
    });
  });

  it('lists what the character knows, with the origin of each', () => {
    expect(owned(offerOf(character(['class:rogue']))!)).toEqual([
      ['Common', 'Everyone'],
      ['Thieves’ Cant', 'Rogue'],
    ]);
    expect(owned(offerOf(character(['class:druid']), { locale: 'de' })!)).toEqual([
      ['Gemeinsprache', 'Allgemein'],
      ['Druidisch', 'Druide'],
    ]);
  });

  it('names the entry that adds a pick', () => {
    expect(fieldsOf(character(['class:rogue'])).map(({ state }) => state.description)).toEqual([
      'Choose 2 languages. Every character knows Common and chooses 2 languages.',
      'Choose 1 language. Thieves’ Cant adds 1.',
    ]);
  });

  it('says why a rare language is locked', () => {
    expect(reasonsAgainst(character(['class:fighter']), 'celestial')).toEqual([
      'You get a rare language only from a feature that gives you a language of your choice, or from your game master.',
    ]);
    expect(play(character(['class:rogue']), ['abyssal', 'celestial'], { locale: 'de' }).reasons).toEqual([
      'Dieser Charakter kann insgesamt höchstens 1 seltene Sprache wählen.',
    ]);
  });

  it('asks before a pick only the exception of the game master covers', () => {
    const unpicked = offerOf(character(['class:rogue']), { ruleOptions: allowed })!;
    const picked = offerOf(character(['class:rogue'], { [rogueKey]: languages('abyssal') }), {
      ruleOptions: allowed,
    })!;
    const druid = offerOf(character(['class:druid']), { ruleOptions: allowed })!;

    expect(confirmed(unpicked)).toEqual([]);
    expect(confirmed(picked)).toEqual(
      rare.filter((entryId) => ![language('abyssal'), language('thieves-cant')].includes(entryId)),
    );
    expect(confirmed(druid)).toEqual(rare.filter((entryId) => entryId !== language('druidic')));
    expect(druid.state.options![language('abyssal')]!.confirm!.title).toBe('Does this rare language fit your story?');
  });

  it('is refused by the server beyond the allowed number', () => {
    const draft = character(['class:rogue'], { [createKey]: languages('abyssal', 'celestial', 'elvish') });

    expect(codesOf(draft)).toEqual(['limit-exceeded']);
    expect(codesOf(draft, { ruleOptions: allowed })).toEqual([]);
  });

  it('keeps a finished character when the rule is switched off', () => {
    const stored = (...slugs: string[]) =>
      character(['class:rogue'], { [createKey]: languages(slugs[0]!, 'elvish'), [rogueKey]: languages(slugs[1]!) });
    const draft = stored('abyssal', 'celestial');
    const kept = { choices: draft.choices, entries: [] };
    const changed = stored('abyssal', 'infernal');

    expect(codesOf(draft, { workflow: 'change-choices', kept })).toEqual([]);
    expect(codesOf(changed, { workflow: 'change-choices', kept })).toEqual(['limit-exceeded']);
  });

  it('refuses Common', () => {
    expect(codesOf(character(['class:fighter'], { [createKey]: languages('common', 'elvish') }))).toEqual([
      'not-allowed',
    ]);
  });

  it('hides Common from a choice that mixes languages with other entries', () => {
    const draft = character(['class:fighter', 'feature:translator']);
    const mixed = options({ workflow: 'create', step: 'class', character: draft }, host).choices!.find(
      ({ key }) => key === id('feature:translator#kit'),
    )!.choice as PickChoice;

    expect(mixed.from!.exceptIds).toContain(language('common'));
    expect(offerOf(draft)!.choice.count).toBe(2);
  });
});

describe('free choices of any entry', () => {
  it.each(['feat:polyglot', 'species:chatter-folk', 'background:courier', 'subclass:chronicler'])(
    'count the same from %s',
    (local) => {
      const draft = character(['class:fighter', local]);
      const offer = offerOf(draft)!;

      expect([offer.choice.count, mostRare(draft)]).toEqual([3, 1]);
      expect(offer.state.description).toContain(`${local.split(':')[1]} adds 1.`);
    },
  );

  it('add up over two sources', () => {
    const draft = character(['class:rogue', 'feature:lorekeeper']);
    const offer = offerOf(draft)!;

    expect([offer.choice.count, mostRare(draft)]).toEqual([4, 2]);
  });

  it('that name languages give only those one more pick', () => {
    const draft = character(['class:fighter', 'feature:envoy']);
    const offer = offerOf(draft)!;

    expect(offer.choice.count).toBe(3);
    expect(isRefused(draft, 'abyssal', 'giant', 'dwarvish')).toBe(false);
    expect(isRefused(draft, 'elvish', 'giant', 'dwarvish')).toBe(false);
    expect(isRefused(draft, 'celestial', 'giant', 'dwarvish')).toBe(true);
    expect(reasonsAgainst(draft, 'goblin', 'giant', 'dwarvish')).toEqual([
      'The choice from envoy allows only certain languages, so no other pick is left for this one.',
    ]);
  });

  it.each(['feature:envoy', 'feature:trader', 'feature:pilgrim'])(
    'that allow only certain languages are the reason why %s locks the other rare ones',
    (local) => {
      const draft = character(['class:fighter', local]);
      const offer = offerOf(draft)!;
      const locked = local === 'feature:pilgrim' ? 'abyssal' : 'celestial';

      expect(reasonsAgainst(draft, locked)).toEqual([
        `The choice from ${local.split(':')[1]} allows only certain languages, so no other pick is left for this one.`,
      ]);
    },
  );

  it('that name languages leave the other free choice open', () => {
    const draft = character(['class:fighter', 'feature:lorekeeper', 'feature:envoy']);
    const offer = offerOf(draft)!;

    expect([offer.choice.count, mostRare(draft)]).toEqual([4, 2]);
    expect(isRefused(draft, 'celestial', 'abyssal', 'giant', 'dwarvish')).toBe(false);
    expect(isRefused(draft, 'celestial', 'infernal', 'giant', 'dwarvish')).toBe(true);
    expect(isRefused(draft, 'celestial', 'goblin', 'giant', 'dwarvish')).toBe(true);
  });

  it('by tag do not open the rare table', () => {
    const draft = character(['class:fighter', 'feature:trader', 'feature:lorekeeper']);
    const offer = offerOf(draft)!;

    expect([offer.choice.count, mostRare(draft)]).toEqual([4, 1]);
  });

  it('by any tag take only the tagged languages', () => {
    const alone = character(['class:fighter', 'feature:hermit']);
    const two = character(['class:fighter', 'feature:hermit', 'feature:lorekeeper']);

    expect(isRefused(alone, 'giant', 'dwarvish', 'goblin')).toBe(true);
    expect([mostRare(alone), mostRare(two)]).toEqual([1, 2]);
    expect(isRefused(two, 'giant', 'dwarvish', 'goblin', 'abyssal')).toBe(false);
    expect(isRefused(two, 'giant', 'dwarvish', 'goblin', 'orc')).toBe(true);
  });

  it('without some languages never take those', () => {
    const alone = character(['class:fighter', 'feature:pilgrim']);
    const two = character(['class:fighter', 'feature:pilgrim', 'feature:lorekeeper']);

    expect(isRefused(alone, 'abyssal', 'giant', 'dwarvish')).toBe(true);
    expect(isRefused(alone, 'celestial', 'giant', 'dwarvish')).toBe(false);
    expect(isRefused(two, 'abyssal', 'celestial', 'giant', 'dwarvish')).toBe(false);
  });
});

describe('a free choice that names languages', () => {
  const given = (...slugs: string[]) => ({ additions: slugs.map((slug) => ({ id: language(slug) })) });
  const levelTwo = (species: string, picks: CharacterDraft['choices'] = {}, rest: Partial<CharacterDraft> = {}) =>
    character(
      ['class:fighter', species],
      { [createKey]: languages('dwarvish', 'giant'), ...picks },
      { level: 2, ...rest },
    );

  it.each([
    { name: 'a language without a tag', draft: character(['class:fighter', 'feature:hum-singer']), count: 2 },
    { name: 'a language of a grant', draft: character(['class:druid', 'feature:grove-friend']), count: 3 },
    {
      name: 'a language of the game master',
      draft: character(['class:fighter', 'feature:gatekeeper'], {}, given('abyssal')),
      count: 2,
    },
    {
      name: 'a language of a mixed pick',
      draft: character(['class:fighter', 'feature:envoy', 'feature:grove-friend', 'feature:mixer'], {
        [tongueOf('feature:mixer')]: languages('elvish'),
      }),
      count: 4,
    },
  ])('asks for no pick that only $name could fill', ({ draft, count }) => {
    expect(offerOf(draft)!.choice.count).toBe(count);
  });

  it('is not mentioned when nothing is left for it', () => {
    const draft = character(['class:fighter', 'feature:gatekeeper'], {}, given('abyssal'));
    const offer = offerOf(draft)!;

    expect(offer.state.description).toBe('Choose 2 languages. Every character knows Common and chooses 2 languages.');
    expect(reasonsAgainst(draft, 'celestial')).toEqual([
      'You get a rare language only from a feature that gives you a language of your choice, or from your game master.',
    ]);
  });

  it('can be finished with the picks that are left', () => {
    const draft = character(['class:fighter', 'feature:hum-singer'], { [createKey]: languages('elvish', 'giant') });

    expect(codesOf(draft)).toEqual([]);
  });

  it('keeps a pick that the game master gave as well', () => {
    const owned = ['class:fighter', 'feature:gatekeeper'];
    const together = character(owned, { [createKey]: languages('abyssal', 'elvish', 'giant') }, given('abyssal'));
    const apart = character(
      owned,
      { [createKey]: languages('elvish', 'giant'), [tongueOf('feature:gatekeeper')]: languages('abyssal') },
      given('abyssal'),
    );

    expect(codesOf(together)).toEqual([]);
    expect(codesOf(apart)).toEqual([]);
  });

  it('keeps an earlier pick without a tag', () => {
    const draft = character(['class:fighter', 'feature:hum-singer'], {
      [createKey]: languages('elvish', 'giant'),
      [tongueOf('feature:hum-singer')]: languages('hum'),
    });

    expect(codesOf(draft)).toEqual([]);
  });

  it('does not count an earlier pick of Common that it cannot replace', () => {
    const draft = character(['class:fighter', 'feature:hum-singer'], {
      [tongueOf('feature:hum-singer')]: languages('common'),
    });

    expect(offerOf(draft)!.choice.count).toBe(2);
  });

  it('asks nothing at a level up when nothing is left for it', () => {
    expect(levelUp(levelTwo('species:late-singer'))).toBeUndefined();
    expect(levelUp(levelTwo('species:late-gatekeeper', {}, given('abyssal')))).toBeUndefined();
    expect(levelUp(levelTwo('species:late-gatekeeper'))!.choice.count).toBe(1);
  });

  it('keeps the pick of a level up that the game master gave as well', () => {
    const key = tongueOf('feature:gatekeeper');
    const draft = levelTwo('species:late-gatekeeper', { [key]: languages('abyssal') }, given('abyssal'));

    expect(levelUp(draft)!.choice.count).toBe(1);
    expect(codesOf(draft, { workflow: 'level-up', step: 'features' })).toEqual([]);
  });

  it('keeps the key of a level up while the player picks', () => {
    const open = levelUp(levelTwo('species:late-pair', {}, given('abyssal')))!;
    const picked = levelUp(levelTwo('species:late-pair', { [open.key]: languages('orc') }, given('abyssal')))!;

    expect([open.key, open.choice.count]).toEqual([picked.key, picked.choice.count]);
    expect(open.choice.count).toBe(1);
    expect(open.state.description).toBe('Choose 1 language. lorekeeper adds 1.');
  });
});

describe('an optional free choice', () => {
  const dabbler = (...slugs: string[]) =>
    character(['class:fighter', 'feature:dabbler'], { [createKey]: languages(...slugs) });

  it('can be skipped or used', () => {
    expect(offerOf(dabbler())!.choice.count).toEqual({ min: 2, max: 3 });
    expect(codesOf(dabbler('elvish'))).toEqual(['count-mismatch']);
    expect(codesOf(dabbler('elvish', 'giant'))).toEqual([]);
    expect(codesOf(dabbler('elvish', 'giant', 'abyssal'))).toEqual([]);
    expect(codesOf(dabbler('elvish', 'giant', 'orc', 'goblin'))).toContain('count-mismatch');
  });

  it('can be skipped at a level up', () => {
    const draft = character(
      ['class:fighter', 'species:late-dabbler'],
      { [createKey]: languages('elvish', 'giant') },
      { level: 2 },
    );

    expect(levelUp(draft)!.choice.count).toEqual({ min: 0, max: 1 });
    expect(codesOf(draft, { workflow: 'level-up', step: 'features' })).toEqual([]);
  });

  it('does not replace a pick that is required', () => {
    const later = character(
      ['class:fighter', 'feature:dabbler', 'species:late-scholar'],
      { [createKey]: languages('elvish', 'giant', 'orc') },
      { level: 2 },
    );
    const changed = character(
      ['class:fighter', 'species:late-dabbler'],
      { [createKey]: languages('elvish'), [tongueOf('feature:dabbler')]: languages('orc') },
      { level: 2 },
    );

    expect(levelUp(later)!.choice.count).toBe(1);
    expect(codesOf(changed, { workflow: 'change-choices' })).toEqual(['count-mismatch']);
  });
});

describe('languages of a content pack', () => {
  it('follow their tag', () => {
    const found = ['glimmer', 'pebble-talk', 'hum'].map((slug) => host.entries.get<Entry>(language(slug))!);
    const listed = entrySections(found, {
      entryOf: (entry) => entry,
      types: ['language'],
      views: (pack as PluginPack).entryViews,
      compareNames: (left, right) => left.id.localeCompare(right.id),
    });

    expect(
      listed.map((section) => [
        section.kind === 'group' ? section.group.label.en : section.kind,
        section.items.map(({ id }) => id),
      ]),
    ).toEqual([
      ['Standard Languages', [language('pebble-talk')]],
      ['Rare Languages', [language('glimmer')]],
      ['other', [language('hum')]],
    ]);
  });

  it('count as rare once picked, and cannot be picked without a tag', () => {
    const picks = (owner: string, ...slugs: string[]) => character([owner], { [createKey]: languages(...slugs) });

    expect(codesOf(picks('class:fighter', 'pebble-talk', 'elvish'))).toEqual([]);
    expect(codesOf(picks('class:fighter', 'glimmer', 'elvish'))).toEqual(['limit-exceeded']);
    expect(codesOf(picks('class:rogue', 'glimmer', 'elvish', 'giant'))).toEqual([]);
    expect(codesOf(picks('class:rogue', 'glimmer', 'abyssal', 'giant'))).toEqual(['limit-exceeded']);
    expect(codesOf(picks('class:fighter', 'hum', 'elvish'))).toEqual(['not-allowed']);
  });

  it.each(['feature:mixer', 'feature:scribe', 'feature:drifter', 'feature:keeper'])(
    'cannot be picked without a tag in the ordinary choice of %s',
    (local) => {
      const picking = (slug: string) =>
        issuesOf(character(['class:fighter', local], { [tongueOf(local)]: languages(slug) }), { step: 'class' })
          .filter(({ choice }) => choice === tongueOf(local))
          .map(({ code }) => code);

      expect(picking('hum')).toEqual(['not-allowed']);
      expect(picking('elvish')).toEqual([]);
      expect(picking('glimmer')).toEqual([]);
    },
  );

  it('are not offered without a tag by an ordinary choice that names them', () => {
    const offered = (local: string) =>
      options({ workflow: 'create', step: 'class', character: character(['class:fighter', local]) }, host)
        .choices!.filter(({ key }) => key === tongueOf(local))
        .map(({ choice }) => (choice as PickChoice).from!.ids);

    expect(offered('feature:keeper')).toEqual([[language('elvish'), language('glimmer')]]);
    expect(offered('feature:hummer')).toEqual([]);
  });

  it('are not offered without a tag by an ordinary choice of only languages', () => {
    const offered = options(
      { workflow: 'create', step: 'class', character: character(['class:fighter', 'feature:scribe']) },
      host,
    ).choices!.find(({ key }) => key === tongueOf('feature:scribe'))!.choice as PickChoice;

    expect(offered.from!.anyTags).toEqual(['standard', 'rare']);
  });
});

describe('languages from the game master', () => {
  const given = (slugs: string[], choices: CharacterDraft['choices'] = {}, owner = 'class:rogue') =>
    character([owner], choices, { additions: slugs.map((slug) => ({ id: language(slug) })) });

  it('are known, use no pick and do not count as rare', () => {
    const draft = given(['abyssal', 'hum']);
    const offer = offerOf(draft)!;

    expect(owned(offer)).toContainEqual(['Abyssal', 'Game master']);
    expect(owned(offer)).toContainEqual(['hum', 'Game master']);
    expect(offer.choice.from!.exceptIds).toContain(language('abyssal'));
    expect([offer.choice.count, mostRare(draft)]).toEqual([3, 1]);
    expect(deriveStats(given(['abyssal', 'hum']), host).entries!.map(({ id: entryId }) => entryId)).toEqual(
      expect.arrayContaining([language('abyssal'), language('hum')]),
    );
  });

  it('do not break a pick of the same language', () => {
    const draft = given(['elvish'], { [createKey]: languages('elvish', 'giant') }, 'class:fighter');
    const offer = offerOf(draft)!;

    expect(codesOf(draft)).toEqual([]);
    expect(offer.choice.from!.exceptIds).not.toContain(language('elvish'));
    expect(owned(offer)).toEqual([['Common', 'Everyone']]);
  });
});

describe('languages at a level up', () => {
  const ranger = (created: string[], level = 2, picks: CharacterDraft['choices'] = {}) =>
    character(['class:ranger'], { [createKey]: languages(...created), ...picks }, { level });

  it('offers the picks of the new entry and lists the earlier ones', () => {
    const offer = levelUp(ranger(['elvish', 'giant']))!;

    expect([offer.key, offer.choice.id, offer.choice.count]).toEqual([rangerKey, 'languages', 2]);
    expect(owned(offer)).toEqual([
      ['Common', 'Everyone'],
      ['Elvish', 'Character creation'],
      ['Giant', 'Character creation'],
    ]);
    expect(offer.state.description).toBe('Choose 2 languages. Deft Explorer adds 2.');
    expect(mostRare(ranger(['elvish', 'giant']), { workflow: 'level-up', step: 'features' })).toBe(2);
  });

  it('keeps its key while the player picks', () => {
    const draft = ranger(['elvish', 'giant'], 2, { [rangerKey]: languages('abyssal', 'orc') });

    expect(levelUp(draft)!.key).toBe(rangerKey);
    expect(codesOf(draft, { workflow: 'level-up', step: 'features' })).toEqual([]);
    expect(codesOf(ranger(['elvish', 'giant']), { workflow: 'level-up', step: 'features' })).toEqual(['missing']);
  });

  it('asks nothing without a new free choice', () => {
    expect(levelUp(character(['class:rogue'], {}, { level: 2 }))).toBeUndefined();
    expect(levelUp(character(['class:fighter'], {}, { level: 2 }))).toBeUndefined();
    expect(levelUp(ranger(['elvish', 'giant'], 3))).toBeUndefined();
  });

  it('does not give the exception of the game master twice', () => {
    const offer = levelUp(ranger(['abyssal', 'giant']), { ruleOptions: allowed })!;
    const later = { [rangerKey]: languages('celestial', 'infernal') };
    const change = { workflow: 'change-choices', ruleOptions: allowed };

    expect(confirmed(offer)).toEqual([]);
    expect(offer.state.description).not.toContain('game master');
    expect(codesOf(ranger(['abyssal', 'giant'], 2, later), change)).toEqual([]);
    expect(codesOf(ranger(['abyssal', 'druidic'], 2, later), change)).toEqual(['limit-exceeded']);
  });

  it('asks nothing when a covered rare pick replaces another', () => {
    const scholar = (...created: string[]) =>
      character(
        ['class:fighter', 'species:late-scholar'],
        { [createKey]: languages(...created), [tongueOf('feature:lorekeeper')]: languages('abyssal') },
        { level: 2 },
      );

    expect(confirmed(levelUp(scholar('elvish', 'giant'), { ruleOptions: allowed })!)).toEqual([]);
    expect(confirmed(levelUp(scholar('infernal', 'giant'), { ruleOptions: allowed })!)).toContain(
      language('celestial'),
    );
  });

  it('counts the picks of a level up when the choices are changed', () => {
    const draft = ranger([], 2, { [rangerKey]: languages('abyssal', 'celestial') });
    const change = { workflow: 'change-choices' };
    const offer = offerOf(draft, change)!;

    expect(offer.choice.count).toBe(4);
    expect(owned(offer)).toContainEqual(['Abyssal', 'Ranger']);
    expect([mostRare(draft, change), mostRare(draft, { ...change, ruleOptions: allowed })]).toEqual([0, 1]);
    expect(codesOf(draft, change)).toEqual(['count-mismatch']);
  });

  it('gives each entry a choice of its own, with the entry as feature and the picks of the others counted', () => {
    const [base, cant] = fieldsOf(character(['class:rogue'], { [createKey]: languages('abyssal', 'elvish') }));

    expect([base!, cant!].map(({ key, choice }) => [key, choice.count, choice.feature, choice.list])).toEqual([
      [createKey, 2, undefined, undefined],
      [rogueKey, 1, id('feature:rogue-thieves-cant'), undefined],
    ]);
    expect(cant!.state.owned!.map(({ label, origin }) => [label, origin])).toContainEqual([
      'Elvish',
      'Character creation',
    ]);
    expect(cant!.state.limits!.filter(({ max }) => max === 0).map(({ reason }) => reason)).toContain(
      'This character can choose at most 1 rare language in total.',
    );
  });
});

describe('the migration of earlier characters', () => {
  it.each([
    {
      name: 'the choice of a class',
      owned: ['class:rogue'],
      before: ['elvish', 'giant', 'abyssal'],
      key: rogueKey,
      after: ['elvish', 'giant'],
      moved: ['abyssal'],
    },
    {
      name: 'a choice of two',
      owned: ['class:ranger'],
      before: ['elvish', 'giant', 'celestial', 'orc'],
      key: rangerKey,
      after: ['elvish', 'giant'],
      moved: ['celestial', 'orc'],
    },
    {
      name: 'a choice that names languages',
      owned: ['class:fighter', 'feature:envoy'],
      before: ['abyssal', 'giant', 'dwarvish'],
      key: tongueOf('feature:envoy'),
      after: ['giant', 'dwarvish'],
      moved: ['abyssal'],
    },
    {
      name: 'an optional choice',
      owned: ['class:fighter', 'feature:dabbler'],
      before: ['elvish', 'giant', 'orc'],
      key: tongueOf('feature:dabbler'),
      after: ['elvish', 'giant'],
      moved: ['orc'],
    },
  ])('hands a pick above 2 to $name', ({ owned: entries, before, key, after, moved }) => {
    const draft = character(entries, { [createKey]: languages(...before) }, { level: 2, play: { notes: 'Kept' } });
    const migrated = migrate(draft);

    expect(migrated).toEqual({
      ...draft,
      choices: {
        [createKey]: languages(...after),
        [key]: languages(...moved),
      },
    });
    expect(migrate(migrated)).toEqual(migrated);
    expect(codesOf(draft, { workflow: 'change-choices' })).toEqual([]);
    expect(codesOf(migrated, { workflow: 'change-choices' })).toEqual([]);
  });

  it('gives each choice the picks that it takes', () => {
    const draft = character(['class:rogue', 'feature:envoy'], {
      [createKey]: languages('abyssal', 'celestial', 'giant', 'orc'),
    });

    expect(migrate(draft).choices).toEqual({
      [createKey]: languages('giant', 'orc'),
      [tongueOf('feature:envoy')]: languages('abyssal'),
      [rogueKey]: languages('celestial'),
    });
  });

  it.each([
    { name: 'an optional choice', extra: 'feature:dabbler', picks: ['elvish', 'giant', 'orc'], left: undefined },
    { name: 'one that takes less', extra: 'feature:elf-friend', picks: ['elvish', 'giant', 'orc'], left: undefined },
    { name: 'one with a range', extra: 'feature:wanderer', picks: ['elvish', 'giant', 'orc', 'dwarvish'], left: 1 },
    {
      name: 'the only one that takes it',
      extra: 'feature:elf-friend',
      needs: 'feature:gatekeeper',
      picks: ['giant', 'orc', 'elvish'],
      left: undefined,
    },
  ])('serves the choices that need a pick before $name', ({ extra, needs = 'class:rogue', picks: before, left }) => {
    const draft = character([extra, needs], { [createKey]: languages(...before) });
    const { choices } = migrate(draft);

    expect(choices[needs === 'class:rogue' ? rogueKey : tongueOf(needs)]?.entries).toHaveLength(1);
    expect(choices[tongueOf(extra)]?.entries?.length).toBe(left);
    expect(codesOf(migrate(draft))).toEqual([]);
  });

  it('fills up a draft that is partly filled', () => {
    const draft = character(
      ['class:ranger'],
      {
        [createKey]: languages('elvish', 'giant', 'orc'),
        [rangerKey]: languages('abyssal'),
      },
      { level: 2 },
    );
    const migrated = migrate(draft);

    expect(migrated.choices).toEqual({
      [createKey]: languages('elvish', 'giant'),
      [rangerKey]: languages('abyssal', 'orc'),
    });
    expect(codesOf(draft, { workflow: 'change-choices' })).toEqual(codesOf(migrated, { workflow: 'change-choices' }));
  });

  it.each([...new Set(snapshots.map(({ version }) => version))])('keeps the languages of every snapshot of %s', (released) => {
    const languagesIn = (draft: CharacterDraft) =>
      deriveStats(draft, host)
        .entries!.map(({ id: entryId }) => entryId)
        .filter((entryId) => entryId.startsWith(id('language:')))
        .sort();

    for (const { version, name, character: old } of snapshots.filter((snapshot) => snapshot.version === released)) {
      expect(languagesIn(migrate(old)), `${version}/${name}`).toEqual(languagesIn(old));
    }
  });

  it('has snapshots of released versions', () => {
    expect(snapshots.length).toBeGreaterThan(0);
  });

  it('leaves unknown and untagged languages where they are', () => {
    const draft = character(['class:ranger'], { [rangerKey]: languages('lost-tongue', 'hum') }, { level: 2 });

    expect(migrate(draft)).toBe(draft);
  });

  it('keeps the picks of a level up that was open', () => {
    const open = (...slugs: string[]) =>
      migrate(character(['class:ranger'], { [createKey]: languages('elvish', 'giant', ...slugs) }, { level: 2 }));
    const step = { workflow: 'level-up', step: 'features' };

    expect(levelUp(open('abyssal', 'orc'))!.choice.count).toBe(2);
    expect(codesOf(open('abyssal', 'orc'), step)).toEqual([]);
    expect(codesOf(open('abyssal'), step)).toEqual(['count-mismatch']);
  });

  it('keeps Common and says that a choice is open', () => {
    const old = character(['class:rogue'], {
      [createKey]: languages('elvish', 'giant'),
      [rogueKey]: languages('common'),
    });
    const migrated = migrate(old);
    const offer = offerOf(migrated, { workflow: 'change-choices' })!;
    const completed = character(['class:rogue'], {
      [createKey]: languages('elvish', 'giant', 'orc'),
      [rogueKey]: languages('common'),
    });

    expect(migrated).toBe(old);
    expect(offer.choice.count).toEqual({ min: 2, max: 3 });
    expect(offer.state.description).toContain('You had picked Common');
    expect(codesOf(old)).toEqual([]);
    expect(codesOf(completed)).toEqual([]);
    expect(deriveStats(old, host).texts!.openLanguages).toEqual({
      en: '1 language choice is open. Use “Change choices” to choose.',
      de: '1 Sprachwahl ist offen. Triff sie unter «Auswahl ändern».',
    });
    expect(deriveStats(completed, host).texts!.openLanguages).toBeUndefined();
  });

  it('shows no hint on an unfinished draft', () => {
    expect(deriveStats(character(['class:rogue']), host).texts!.openLanguages).toBeUndefined();
  });
});
