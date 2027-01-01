import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type Choice,
  type ChoiceSelection,
  type Entry,
  matchesFilter,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { fighter, testHost, wizard } from './test/characters';
import { keptOf } from './test/kept';
import { leveled } from './test/leveled';
import { packEntries } from './test/pack';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const feat = (slug: string) => id(`feat:${slug}`);
const spells = (...slugs: string[]) => slugs.map((slug) => id(`spell:${slug}`));
const entryOf = (entryId: string) => packEntries.find((entry) => entry.id === entryId)!;

type Changed = { now: CharacterDraft; before?: CharacterDraft; extra?: Entry[] };

const workflows = [
  ['Change choices', 'change-choices', true],
  ['a change that the server checks', 'create', true],
  ['creation', 'create', false],
] as const;

function look(
  step: string,
  { now, before, extra }: Changed,
  workflow: string = 'change-choices',
) {
  const host = testHost({ extra });
  const request: StepRequest = { workflow, step, character: now, ...(before ? { kept: keptOf(before) } : {}) };
  const { choices = [], states = {} } = options(request, host);
  const find = (entryId: string) => host.entries.get<Entry>(entryId)!;
  const offered = (key: string): Choice => choices.find((open) => open.key === key)!.choice;
  const isOffered = (key: string, entryId: string) => {
    const choice = offered(key);
    const isLocked = states[key]?.limits?.some(({ max, options: ids }) => max === 0 && ids.includes(entryId));
    return choice.type === 'pick' && matchesFilter(find(entryId), choice.from ?? {}) && !isLocked;
  };
  const issues = validateStep(request, host);
  return {
    isOffered,
    issues,
    codes: (key: string) => issues.filter(({ choice }) => choice === key).map(({ code }) => code),
  };
}

function withPick(character: CharacterDraft, key: string, entries: string[]): CharacterDraft {
  return { ...character, choices: { ...character.choices, [key]: { entries } } };
}

describe.each(workflows)('a feat in %s', (_, workflow, hasKept) => {
  const slot = (level: number) => id(`class:fighter#feat-${level}`);
  const improvement = feat('ability-score-improvement');
  const slots = [4, 6, 8, 12, 14, 16];

  it.each([19, 20])('offers Epic Boons at level %i only in the slot of level 19', (level) => {
    const boon = feat('boon-of-fate');
    const before = fighter({ level, choices: { [slot(19)]: { options: ['epic-boon'] } } });
    const ofLevel19 = `${slot(19)}-epic-boon`;
    const offers = look('class', { now: before, before: hasKept ? before : undefined }, workflow);

    expect(slots.filter((at) => offers.isOffered(slot(at), boon))).toEqual([]);
    expect(offers.isOffered(ofLevel19, boon)).toBe(true);
    for (const at of [4, 16]) {
      const now = withPick(before, slot(at), [boon]);
      expect(look('class', { now, before: hasKept ? before : undefined }, workflow).codes(slot(at))).toEqual([
        'prerequisite-unmet',
      ]);
    }
    const allowed = withPick(before, ofLevel19, [boon]);
    expect(look('class', { now: allowed, before: hasKept ? before : undefined }, workflow).codes(ofLevel19)).toEqual([]);
  });

  it('needs the ability score at the level of its slot', () => {
    const grappler = feat('grappler');
    const before = fighter({
      level: 8,
      choices: {
        'create#ability-method': { options: ['roll'] },
        'create#rolled-scores': {
          rolls: [14, 11, 10, 10, 10, 10],
          assign: { str: 11, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
        },
        [slot(8)]: { entries: [improvement] },
        [`${improvement}#abilities`]: { assign: { str: 2 } },
      },
    });
    const now = withPick(before, slot(4), [grappler]);
    const { isOffered, codes } = look('class', { now, before: hasKept ? before : undefined }, workflow);

    expect(isOffered(slot(4), grappler)).toBe(false);
    expect(codes(slot(4))).toEqual(['prerequisite-unmet']);
  });

  describe('that needs what another feat gives', () => {
    const trained = (slug: string, gives: string, needs?: string): Entry => ({
      id: feat(slug),
      type: 'feat',
      name: { en: slug },
      tags: ['general'],
      ...(needs ? { prerequisites: { has: id(`proficiency:${needs}`) } } : {}),
      grants: [{ type: 'entry', entry: id(`proficiency:${gives}`), as: 'proficiency' }],
    });
    const light = trained('glass-vest', 'light-armor');
    const medium = trained('glass-coat', 'medium-armor', 'light-armor');
    const extra = [light, medium];
    const own = (level: number) => id(`class:wizard#feat-${level}`);
    const picked = (first: string, second: string) =>
      withPick(withPick(wizard({ level: 8 }), own(4), [first]), own(8), [second]);
    const before = hasKept ? wizard({ level: 8 }) : undefined;

    it('is allowed after it and refused before it', () => {
      const right = look('class', { now: picked(light.id, medium.id), before, extra }, workflow);
      const wrong = look('class', { now: picked(medium.id, light.id), before, extra }, workflow);

      expect([...right.codes(own(4)), ...right.codes(own(8))]).toEqual([]);
      expect(wrong.codes(own(4))).toEqual(['prerequisite-unmet']);
      expect(wrong.isOffered(own(4), medium.id)).toBe(false);
    });
  });
});

it('a feat is refused when the player moves what it needed to a later level', () => {
  const own = (level: number) => id(`class:fighter#feat-${level}`);
  const improvement = feat('ability-score-improvement');
  const grappler = feat('grappler');
  const increase = { [`${improvement}#abilities`]: { assign: { str: 2 } } };
  const values = { str: 11, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
  const before = fighter({
    level: 8,
    values,
    choices: { ...increase, [own(4)]: { entries: [improvement] }, [own(6)]: { entries: [grappler] } },
  });
  const now = withPick(withPick(before, own(4), [feat('alert')]), own(8), [improvement]);

  expect(look('class', { now: before, before }).codes(own(6))).toEqual([]);
  expect(look('class', { now, before }).codes(own(6))).toEqual(['prerequisite-unmet']);
});

describe.each(workflows)('the spellbook in %s', (_, workflow, hasKept) => {
  const book = (level: number) => id(`class:wizard#spellbook-${level}`);
  const highestSpell = (level: number) => Math.min(9, Math.ceil(level / 2));
  const byLevel = [
    'alarm',
    'blur',
    'fireball',
    'blight',
    'cloudkill',
    'eyebite',
    'forcecage',
    'demiplane',
    'foresight',
  ];
  const before = wizard({ level: 20 });

  it('offers the spell levels that the Wizard had slots for', () => {
    const { isOffered } = look('spells', { now: before, before: hasKept ? before : undefined }, workflow);

    for (let level = 1; level <= 20; level++) {
      expect(spells(...byLevel).filter((spell) => isOffered(book(level), spell)), `level ${level}`).toEqual(
        spells(...byLevel.slice(0, highestSpell(level))),
      );
    }
  });

  it('refuses spells that came too early', () => {
    const high = spells('demiplane', 'clone', 'foresight', 'gate', 'shapechange', 'maze');
    const now = withPick(before, book(1), high);
    const low = withPick(
      before,
      book(1),
      spells('alarm', 'burning-hands', 'charm-person', 'color-spray', 'detect-magic', 'disguise-self'),
    );
    const codesOf = (character: CharacterDraft) =>
      look('spells', { now: character, before: hasKept ? before : undefined }, workflow).codes(book(1));

    expect(codesOf(now)).toEqual(['not-allowed']);
    expect(codesOf(low)).toEqual([]);
  });

  it('offers a spell only in one of its fields', () => {
    const now = withPick(before, book(1), spells('alarm'));
    const { isOffered } = look('spells', { now, before: hasKept ? before : undefined }, workflow);

    expect([1, 2, 3, 20].map((level) => isOffered(book(level), spells('alarm')[0]!))).toEqual([true, true, false, false]);
  });

  it('counts the level of the Wizard, not that of the character', () => {
    const several = leveled([
      ['fighter', 4],
      ['wizard', 3],
    ]);
    const { isOffered } = look('spells', { now: several, before: hasKept ? several : undefined }, workflow);

    expect(spells(...byLevel).filter((spell) => isOffered(book(2), spell))).toEqual(spells('alarm'));
    expect(spells(...byLevel).filter((spell) => isOffered(book(3), spell))).toEqual(spells('alarm', 'blur'));
  });
});

describe('choices that the rules let a player change later', () => {
  it('offer the spells of the level of the character', () => {
    const now = { ...fighter({ level: 9 }), entries: [{ id: id('class:bard') }] };
    const { isOffered } = look('spells', { now, before: now });

    expect(entryOf(id('spell:mass-cure-wounds')).tags).toEqual(expect.arrayContaining(['bard', 'level-5']));
    expect(isOffered(id('class:bard#prepared-spells-1'), id('spell:mass-cure-wounds'))).toBe(true);
  });

  it('offer the invocations of the level of the Warlock', () => {
    const now = { ...fighter({ level: 9 }), entries: [{ id: id('class:warlock') }] };
    const { isOffered } = look('class', { now, before: now });

    expect(isOffered(id('class:warlock#eldritch-invocations-1'), id('feature:warlock-ascendant-step'))).toBe(true);
  });

  it('offer a cantrip from a later level to what builds on the cantrips', () => {
    const blast = id('feature:warlock-agonizing-blast');
    const now = {
      ...fighter({ level: 9 }),
      entries: [{ id: id('class:warlock') }],
      choices: {
        [id('class:warlock#eldritch-invocations-2')]: { entries: [blast] },
        [id('class:warlock#cantrips-1')]: { entries: spells('chill-touch', 'prestidigitation') },
        [id('class:warlock#cantrips-4')]: { entries: spells('eldritch-blast') },
      },
    };

    expect(look('spells', { now, before: now }).isOffered(`${blast}#cantrip`, spells('eldritch-blast')[0]!)).toBe(true);
  });
});

describe.each(workflows)('a spell of a feat in %s', (_, workflow, hasKept) => {
  const student: Entry = {
    id: feat('invented-student'),
    type: 'feat',
    name: { en: 'Invented Student' },
    tags: ['general'],
    data: { repeatable: true },
    choices: [
      {
        id: 'spell',
        type: 'pick',
        label: { en: 'Spell' },
        from: { types: ['spell'], tags: ['wizard', 'leveled'] },
        count: 1,
        grantAs: 'prepared',
      },
    ],
  };
  const spell = `${student.id}#spell`;
  const offers = (now: CharacterDraft) =>
    look('spells', { now, before: hasKept ? now : undefined, extra: [student] }, workflow);

  it('has the spell levels of today when the character had no spell slots yet', () => {
    const now = leveled(
      [
        ['fighter', 4],
        ['wizard', 5],
      ],
      { choices: { [id('class:fighter#feat-4')]: { entries: [student.id] } } },
    );

    expect(offers(now).isOffered(spell, spells('fireball')[0]!)).toBe(true);
    expect(offers(now).isOffered(spell, spells('wish')[0]!)).toBe(false);
  });

  it('has the spell levels of the last time when the character takes the feat again', () => {
    const now = wizard({
      level: 9,
      choices: {
        [id('class:wizard#feat-4')]: { entries: [student.id] },
        [id('class:wizard#feat-8')]: { entries: [student.id] },
      },
    });
    const { isOffered } = offers(now);

    expect(isOffered(spell, spells('ice-storm')[0]!)).toBe(true);
    expect(isOffered(spell, spells('cone-of-cold')[0]!)).toBe(false);
  });

  it('has the spell levels of today when a rest can change it', () => {
    const [choice] = student.choices!;
    const resting: Entry = { ...student, choices: [{ ...choice!, changes: [{ at: 'long-rest' }] } as Choice] };
    const now = wizard({ level: 9, choices: { [id('class:wizard#feat-4')]: { entries: [student.id] } } });
    const offered = (extra: Entry) =>
      look('spells', { now, before: hasKept ? now : undefined, extra: [extra] }, workflow).isOffered(
        spell,
        spells('fireball')[0]!,
      );

    expect(offered(student)).toBe(false);
    expect(offered(resting)).toBe(true);
  });
});

describe.each(workflows)('Expertise in %s', (_, workflow, hasKept) => {
  const skills = (...slugs: string[]) => slugs.map((slug) => id(`skill:${slug}`));
  const expertise = (suffix = '') => id(`feature:bard-expertise#expertise${suffix}`);
  const ofLore = skills('arcana', 'history', 'religion');
  const before: CharacterDraft = {
    ...fighter({ level: 9 }),
    entries: [{ id: id('class:bard') }],
    choices: {
      [id('class:bard#skills')]: { entries: skills('performance', 'persuasion', 'stealth') },
      [id('class:bard#subclass')]: { entries: [id('subclass:college-of-lore')] },
      [id('feature:college-of-lore-bonus-proficiencies#skills')]: { entries: ofLore },
      [expertise()]: { entries: skills('performance', 'persuasion') },
    },
  };
  const sent = (now: CharacterDraft) => look('class', { now, before: hasKept ? before : undefined }, workflow);

  it('takes only skills that the Bard had at its level', () => {
    const { isOffered, codes } = sent(before);

    expect(ofLore.filter((skill) => isOffered(expertise(), skill))).toEqual([]);
    expect(isOffered(expertise(), skills('stealth')[0]!)).toBe(true);
    expect(ofLore.filter((skill) => isOffered(expertise('-9'), skill))).toEqual(ofLore);
    expect(codes(expertise())).toEqual([]);
    expect(sent(withPick(before, expertise(), skills('performance', 'arcana'))).codes(expertise())).toEqual([
      'not-allowed',
    ]);
  });
});

it('Expertise is refused when the player moves its skill to a later level', () => {
  const skills = (...slugs: string[]) => ({ entries: slugs.map((slug) => id(`skill:${slug}`)) });
  const expertise = id('feature:bard-expertise#expertise');
  const choicesWith = (own: ChoiceSelection, ofLore: ChoiceSelection): CharacterDraft => ({
    ...fighter({ level: 3 }),
    entries: [{ id: id('class:bard') }],
    choices: {
      [id('class:bard#skills')]: own,
      [id('class:bard#subclass')]: { entries: [id('subclass:college-of-lore')] },
      [id('feature:college-of-lore-bonus-proficiencies#skills')]: ofLore,
      [expertise]: skills('performance', 'persuasion'),
    },
  });
  const before = choicesWith(skills('performance', 'persuasion', 'stealth'), skills('arcana', 'history', 'religion'));
  const now = choicesWith(skills('arcana', 'persuasion', 'stealth'), skills('performance', 'history', 'religion'));

  expect(look('class', { now: before, before }).codes(expertise)).toEqual([]);
  expect(look('class', { now, before }).codes(expertise)).toEqual(['not-allowed']);
});

describe('a finished character with picks from before this check', () => {
  const slot = id('class:wizard#feat-4');
  const book = id('class:wizard#spellbook-1');
  const stored = withPick(
    withPick(wizard({ level: 20 }), slot, [feat('boon-of-fate')]),
    book,
    spells('demiplane', 'clone', 'foresight', 'gate', 'shapechange', 'maze'),
  );

  it.each(['create', 'change-choices'])('can still be changed elsewhere in %s', (workflow) => {
    expect(look('class', { now: stored, before: stored }, workflow).codes(slot)).toEqual([]);
    expect(look('spells', { now: stored, before: stored }, workflow).codes(book)).toEqual([]);
  });
});

describe('the prerequisite of several classes', () => {
  const scores = (assign: Record<string, number>): CharacterDraft['choices'] => ({
    'create#ability-method': { options: ['standard-array'] },
    'create#standard-array': { assign },
  });
  const legal = scores({ str: 14, dex: 12, con: 15, int: 13, wis: 10, cha: 8 });
  const levels = [
    ['fighter', 5],
    ['wizard', 3],
  ] as const;
  const of = (choices: CharacterDraft['choices'], blocks: Parameters<typeof leveled>[0] = levels) =>
    leveled(blocks, { choices });
  const messages = (now: CharacterDraft, before?: CharacterDraft, workflow?: string, locale = 'en') => {
    const request: StepRequest = {
      workflow: workflow ?? 'change-choices',
      step: 'abilities',
      character: now,
      ...(before ? { kept: keptOf(before) } : {}),
    };
    return validateStep(request, testHost({ locale }))
      .filter(({ code }) => code === 'prerequisite-unmet')
      .map(({ message }) => message);
  };

  it.each(workflows)('is checked again in %s', (_, workflow, hasKept) => {
    const before = hasKept ? of(legal) : undefined;
    const foolish = of(scores({ str: 14, dex: 12, con: 15, int: 8, wis: 10, cha: 13 }));
    const frail = of(scores({ str: 8, dex: 10, con: 15, int: 14, wis: 12, cha: 13 }));

    expect(messages(of(legal), before, workflow)).toEqual([]);
    expect(messages(foolish, before, workflow)).toEqual([expect.stringContaining('Intelligence 13 or higher')]);
    expect(messages(frail, before, workflow)).toEqual([
      expect.stringContaining('Strength or Dexterity 13 or higher'),
    ]);
    expect(messages(foolish, before, workflow, 'de')).toEqual([expect.stringContaining('Intelligenz 13 oder höher')]);
  });

  it('counts an increase only from the level that gives it', () => {
    const improvement = feat('ability-score-improvement');
    const low = scores({ str: 14, dex: 13, con: 15, int: 12, wis: 10, cha: 8 });
    const raised = { ...low, [`${improvement}#abilities`]: { assign: { int: 2 } } };
    const early = of({ ...raised, [id('class:fighter#feat-4')]: { entries: [improvement] } });
    const late = of({ ...raised, [id('class:wizard#feat-4')]: { entries: [improvement] } }, [
      ['fighter', 5],
      ['wizard', 4],
    ]);

    expect(messages(early)).toEqual([]);
    expect(messages(late)).toEqual([expect.stringContaining('Intelligence 13 or higher')]);
  });

  it('asks nothing of one class', () => {
    expect(messages(of(scores({ str: 8, dex: 10, con: 15, int: 14, wis: 12, cha: 13 }), [['fighter', 5]]))).toEqual([]);
  });

  it('sees points that the player moved', () => {
    const bought = (spend: Record<string, number>, values: Record<string, number>) => ({
      ...of({ 'create#ability-method': { options: ['point-buy'] }, 'create#point-buy': { spend } }),
      values,
    });
    const before = bought({ str: 9, con: 9, int: 5, wis: 4 }, { str: 15, dex: 8, con: 15, int: 13, wis: 12, cha: 8 });
    const now = bought({ str: 9, con: 9, int: 4, wis: 5 }, { str: 15, dex: 8, con: 15, int: 12, wis: 13, cha: 8 });

    expect(messages(before, before)).toEqual([]);
    expect(messages(now, before)).toEqual([expect.stringContaining('Intelligence 13 or higher')]);
    expect(messages(now, now)).toEqual([]);
  });

  it('breaks nothing by a score that the player set on the sheet', () => {
    const now = { ...of(legal), play: { overrides: { int: 6 } } };

    expect(messages(now)).toEqual([]);
  });

  it('waits until every score is assigned', () => {
    expect(messages(of({ 'create#ability-method': { options: ['standard-array'] } }), undefined, 'create')).toEqual([]);
  });

  it('asks nothing of a class without data', () => {
    const bare: Entry = { id: id('class:invented-bare'), type: 'class', name: { en: 'Bare' } };
    const now = of(legal, [
      ['fighter', 2],
      [bare.id, 2],
    ]);

    expect(look('abilities', { now, before: now, extra: [bare] }).issues).toEqual([]);
  });

  it('spares a character who was finished without it', () => {
    const stored = of(scores({ str: 14, dex: 12, con: 15, int: 8, wis: 10, cha: 13 }));

    expect(messages(stored, stored, 'create')).toEqual([]);
  });
});
