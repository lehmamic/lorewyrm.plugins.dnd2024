import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type Choice,
  type Entry,
  isLimitBroken,
  matchesFilter,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';
import { createFakeHost, readPluginDirectory } from '@lorewyrm/plugin-api/testing';

import { fighter, testHost } from './test/characters';
import { options } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;
type Request = Partial<Pick<StepRequest, 'workflow' | 'step'>> & { locale?: string };

const id = (local: string) => `dnd-2024:${local}`;
const spell = (slug: string) => id(`spell:${slug}`);
const picks = (...slugs: string[]) => ({ entries: slugs.map(spell) });
const entry = (local: string, rest: Partial<Entry> = {}): Entry => ({
  id: id(local),
  type: local.split(':')[0]!,
  name: { en: local.split(':')[1]!, de: local.split(':')[1]! },
  ...rest,
});
const grants = (local: string, as?: string) => ({ type: 'entry' as const, entry: id(local), ...(as ? { as } : {}) });
const gives = (local: string, slug: string, as = 'always-prepared'): Entry =>
  entry(local, { grants: [grants(`spell:${slug}`, as)] });

const spellcastingAbility: Choice = {
  id: 'spellcasting-ability',
  type: 'pick',
  count: 1,
  options: [{ id: 'int' }, { id: 'wis' }].map((option) => ({ ...option, label: { en: option.id, de: option.id } })),
};

const invented: Entry[] = [
  { ...gives('feat:glass-oath', 'glass-chime'), choices: [spellcastingAbility] },
  entry('feat:glass-vow', { choices: [spellcastingAbility] }),
  gives('feat:glass-gift', 'glass-chime'),
  gives('background:glass-blower', 'glass-chime'),
  gives('background:sand-picker', 'sand-veil'),
  gives('feature:glass-ward', 'glass-shard'),
  gives('feature:glass-study', 'magic-missile', 'prepared'),
  entry('subclass:glass-path', { grants: [grants('feature:glass-ward')] }),
  entry('feature:glass-bloom', {
    progression: { track: 'level', steps: [{ at: 4, grants: [grants('spell:glass-shard', 'always-prepared')] }] },
  }),
  entry('feature:glass-left', { grants: [grants('feature:glass-right')] }),
  entry('feature:glass-right', { grants: [grants('feature:glass-left'), grants('spell:sand-veil', 'cantrip')] }),
  entry('spell:glass-chime', { tags: ['cantrip'] }),
  entry('spell:glass-shard', { tags: ['cantrip'] }),
  entry('spell:sand-veil', { tags: ['cantrip'] }),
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

const legacy = (name: string) => ({ [id('species:tiefling#legacy')]: { options: [name] } });
const tiefling = (classSlug: string, choices: CharacterDraft['choices'] = {}, level = 1, name = 'abyssal') =>
  character([`class:${classSlug}`, 'species:tiefling'], { ...legacy(name), ...choices }, { level });

function stepOf(draft: CharacterDraft, { workflow = 'create', step = 'spells', locale }: Request = {}): StepOptions {
  return options({ workflow, step, character: draft }, locale ? testHost({ extra: invented, locale }) : host);
}

function teachingKeys({ choices = [] }: StepOptions): string[] {
  return choices
    .filter(({ choice }) => choice.type === 'pick' && !!choice.grantAs && choice.from?.types?.includes('spell'))
    .map(({ key }) => key);
}

function known(draft: CharacterDraft, request: Request = {}): [string, string][] {
  const result = stepOf(draft, request);
  const [first] = teachingKeys(result);
  return (result.states?.[first!]?.owned ?? []).map(({ label, origin }) => [label, origin!]);
}

function choiceAt(result: StepOptions, key: string): PickChoice {
  return result.choices!.find((offered) => offered.key === key)!.choice as PickChoice;
}

function isOffered(result: StepOptions, key: string, slug: string): boolean {
  return matchesFilter(host.entries.get<Entry>(spell(slug))!, choiceAt(result, key).from);
}

function reasonsAgainst(result: StepOptions, key: string, slug: string): string[] {
  return (result.states?.[key]?.limits ?? [])
    .filter((limit) => isLimitBroken(limit, [spell(slug)]))
    .map(({ reason }) => reason);
}

function codesOf(draft: CharacterDraft, key: string, request: Request = {}): string[] {
  const { workflow = 'create', step = 'spells' } = request;
  const found = server.call('dnd-2024', 'validateStep', { workflow, step, character: draft }) as StepIssue[];
  return found.filter(({ choice }) => choice === key).map(({ code }) => code);
}

const fromTiefling = 'Species Tiefling';

describe('the known spells of a Tiefling', () => {
  it.each([
    ['abyssal', 'Poison Spray', 'Ray of Sickness', 'Hold Person'],
    ['chthonic', 'Chill Touch', 'False Life', 'Ray of Enfeeblement'],
    ['infernal', 'Fire Bolt', 'Hellish Rebuke', 'Darkness'],
  ])('lists the cantrips of the %s legacy first and its later spells by level', (name, cantrip, third, fifth) => {
    const list = known(tiefling('sorcerer', {}, 1, name));

    expect(list.slice(0, 2)).toEqual(
      expect.arrayContaining([
        [cantrip, fromTiefling],
        ['Thaumaturgy', fromTiefling],
      ]),
    );
    expect(list.slice(2)).toEqual([
      [third, `${fromTiefling}, from level 3`],
      [fifth, `${fromTiefling}, from level 5`],
    ]);
  });

  it('lists only Thaumaturgy without a legacy', () => {
    expect(known(character(['class:sorcerer', 'species:tiefling']))).toEqual([['Thaumaturgy', fromTiefling]]);
  });

  it('drops the level of a spell that the character has now', () => {
    const at3 = known(tiefling('sorcerer', {}, 3));
    const at5 = known(tiefling('sorcerer', {}, 5));

    expect(at3).toContainEqual(['Ray of Sickness', fromTiefling]);
    expect(at3).toContainEqual(['Hold Person', `${fromTiefling}, from level 5`]);
    expect(at5).toContainEqual(['Hold Person', fromTiefling]);
    expect(at5.filter(([, origin]) => origin !== fromTiefling)).toEqual([]);
  });

  it('speaks German', () => {
    const list = known(tiefling('sorcerer'), { locale: 'de' });

    expect(list).toContainEqual(['Gift versprühen', 'Spezies Tiefling']);
    expect(list).toContainEqual(['Strahl der Übelkeit', 'Spezies Tiefling, ab Stufe 3']);
  });

  it('puts the list above the first choice only and leaves the other spell choices an empty one', () => {
    const result = stepOf(tiefling('sorcerer'));
    const [first, second] = teachingKeys(result);

    expect(first).toBe(id('class:sorcerer#cantrips-1'));
    expect(result.states![first!]!.owned!.map((option) => option.id)).toContain(`owned:${spell('poison-spray')}`);
    expect(result.states![second!]!.owned).toEqual([]);
  });

  it('keeps the counts of the choices', () => {
    const counts = (draft: CharacterDraft) =>
      (stepOf(draft).choices ?? []).map(({ key, choice }) => [key, (choice as PickChoice).count]);

    expect(counts(tiefling('sorcerer'))).toEqual(counts(character(['class:sorcerer', 'species:dwarf'])));
  });
});

describe('a granted spell on the class list', () => {
  const key = id('class:sorcerer#cantrips-1');
  const draft = tiefling('sorcerer', { [key]: picks('poison-spray') });

  it('is offered, locked with its origin, and refused', () => {
    const result = stepOf(draft);

    expect(isOffered(result, key, 'poison-spray')).toBe(true);
    expect(reasonsAgainst(result, key, 'poison-spray')).toEqual(['You already have this spell: Species Tiefling.']);
    expect(codesOf(draft, key)).toContain('not-allowed');
    expect(reasonsAgainst(stepOf(draft, { locale: 'de' }), key, 'poison-spray')).toEqual([
      'Du hast diesen Zauber schon: Spezies Tiefling.',
    ]);
  });

  it('does not lock a spell that comes later', () => {
    const result = stepOf(draft);
    const prepared = id('class:sorcerer#prepared-spells-1');

    expect(isOffered(result, prepared, 'ray-of-sickness')).toBe(true);
    expect(reasonsAgainst(result, prepared, 'ray-of-sickness')).toEqual([]);
  });

  it('stays open where the rule allows it', () => {
    const sage = character(['class:fighter', 'background:sage', 'species:tiefling'], legacy('abyssal'));
    const result = stepOf(sage, { step: 'background' });
    const [first] = teachingKeys(result);

    expect(first).toBe(id('feat:magic-initiate-wizard#cantrips'));
    expect(isOffered(result, first!, 'poison-spray')).toBe(true);
    expect(reasonsAgainst(result, first!, 'poison-spray')).toEqual([]);
    expect(known(sage, { step: 'background' })).toContainEqual(['Poison Spray', fromTiefling]);
  });

  it('is locked among the spells of a subclass', () => {
    const cleric = character(
      ['class:cleric'],
      { [id('class:cleric#subclass')]: { entries: [id('subclass:life-domain')] } },
      { level: 3 },
    );
    const prepared = id('class:cleric#prepared-spells-3');
    const result = stepOf(cleric);

    expect(isOffered(result, prepared, 'bless')).toBe(true);
    expect(reasonsAgainst(result, prepared, 'bless')).toEqual([
      'You already have this spell: Subclass Life Domain.',
    ]);
  });

  it('is locked in a choice from named spells, such as the spellbook', () => {
    const book = id('class:wizard#spellbook-1');
    const prepared = id('class:wizard#prepared-spells-1');
    const wizard = character(['class:wizard', 'feature:glass-study'], {
      [book]: picks('magic-missile', 'shield'),
      [prepared]: picks('magic-missile'),
    });
    const result = stepOf(wizard);

    expect(isOffered(result, prepared, 'magic-missile')).toBe(true);
    expect(isOffered(result, prepared, 'shield')).toBe(true);
    expect(isOffered(result, prepared, 'sleep')).toBe(false);
    expect(reasonsAgainst(result, prepared, 'magic-missile')).toEqual([
      'You already have this spell: Character sheet.',
    ]);
    expect(codesOf(wizard, prepared)).toContain('not-allowed');
  });

  it('does not show a spell of another pick', () => {
    const sorcerer = tiefling(
      'sorcerer',
      { [id('class:sorcerer#prepared-spells-1')]: picks('magic-missile') },
      2,
    );
    const result = stepOf(sorcerer, { workflow: 'level-up' });
    const prepared = id('class:sorcerer#prepared-spells-2');

    expect(isOffered(result, prepared, 'magic-missile')).toBe(false);
    expect(reasonsAgainst(result, prepared, 'magic-missile')).toEqual([]);
  });
});

describe('the origin of a known spell', () => {
  it.each([1, 3, 5])('names the class of a Druid at level %i', (level) => {
    const druid = character(['class:druid'], {}, { level });

    expect(known(druid)).toEqual([['Speak with Animals', 'Class Druid']]);
    expect(known(druid, { locale: 'de' })).toEqual([['Mit Tieren sprechen', 'Klasse Druide']]);
  });

  it.each([
    [3, ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration'], 5],
    [5, ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration', 'Mass Healing Word', 'Revivify'], 7],
  ])('names the subclass of a Life Cleric at level %i', (level, now, next) => {
    const cleric = character(
      ['class:cleric'],
      { [id('class:cleric#subclass')]: { entries: [id('subclass:life-domain')] } },
      { level },
    );
    const list = known(cleric);
    const current = list.filter(([, origin]) => origin === 'Subclass Life Domain').map(([label]) => label);

    expect(current.sort()).toEqual(now);
    expect(list[now.length]![1]).toBe(`Subclass Life Domain, from level ${next}`);
  });

  it('has nothing for a Cleric and a Sorcerer before a feature gives a spell', () => {
    expect(known(character(['class:cleric']))).toEqual([]);
    expect(known(character(['class:sorcerer']))).toEqual([]);
  });

  it.each([
    [['feat:glass-gift'], ['glass-chime', 'Feat glass-gift']],
    [['background:glass-blower'], ['glass-chime', 'Background glass-blower']],
    [['subclass:glass-path'], ['glass-shard', 'Subclass glass-path']],
    [['feature:glass-left'], ['sand-veil', 'Character sheet']],
    [['feat:glass-gift', 'background:glass-blower'], ['glass-chime', 'Feat glass-gift']],
  ])('follows %s', (owned, expected) => {
    expect(known(character(['class:sorcerer', ...owned]))).toEqual([expected]);
  });

  it('gives the level of a spell that a feature brings later', () => {
    expect(known(character(['class:sorcerer', 'feature:glass-bloom']))).toEqual([
      ['glass-shard', 'Character sheet, from level 4'],
    ]);
  });
});

describe('a step without a spell choice', () => {
  it.each(['create', 'change-choices'])('gains the granted spells in %s', (workflow) => {
    const result = stepOf(tiefling('fighter'), { workflow });

    expect(result.choices).toEqual([]);
    expect(result.gains?.sort()).toEqual([spell('poison-spray'), spell('thaumaturgy')]);
  });

  it('stays empty without a granted spell', () => {
    const result = stepOf(character(['class:fighter', 'species:dwarf']));

    expect(result.choices).toEqual([]);
    expect(result.gains).toBeUndefined();
  });
});

describe('a step whose choices teach no spell', () => {
  const abilityOf = (feat: string) => id(`${feat}#spellcasting-ability`);

  it('lists the spell of a feat above the choice of its spellcasting ability', () => {
    const result = stepOf(character(['class:fighter', 'feat:glass-oath']));

    expect(result.choices?.map(({ key }) => key)).toEqual([abilityOf('feat:glass-oath')]);
    expect(result.states?.[abilityOf('feat:glass-oath')]?.owned).toEqual([
      { id: `owned:${spell('glass-chime')}`, label: 'glass-chime', origin: 'Feat glass-oath' },
    ]);
    expect(result.gains).toBeUndefined();
  });

  it('has no list when the character knows no spell', () => {
    const result = stepOf(character(['class:fighter', 'feat:glass-vow']));

    expect(result.choices?.map(({ key }) => key)).toEqual([abilityOf('feat:glass-vow')]);
    expect(result.states?.[abilityOf('feat:glass-vow')]?.owned).toBeUndefined();
  });

  it('lists the known spells above the cantrip of an invocation at a level-up', () => {
    const cantrip = id('feature:warlock-repelling-blast#cantrip');
    const choices: CharacterDraft['choices'] = {};
    for (let level = 1; level < 12; level++) {
      for (const { key } of stepOf(tiefling('warlock', choices, level)).choices ?? []) {
        choices[key] ??= picks('eldritch-blast');
      }
    }
    choices[id('class:warlock#eldritch-invocations-12')] = { entries: [id('feature:warlock-repelling-blast')] };
    const result = stepOf(tiefling('warlock', choices, 12), { workflow: 'level-up' });
    const list = (result.states?.[cantrip]?.owned ?? []).map(({ label, origin }) => [label, origin]);

    expect(result.choices?.map(({ key }) => key)).toEqual([cantrip]);
    expect(list).toContainEqual(['Poison Spray', fromTiefling]);
    expect(list).toContainEqual(['Hold Person', fromTiefling]);
    expect(list).toContainEqual(['Eldritch Blast', 'Class Warlock']);
    expect(result.gains).toBeUndefined();
  });
});

describe('the level-up', () => {
  const levelUp = (step: string) => ({ workflow: 'level-up', step });

  it.each(['fighter', 'sorcerer'])('gains Ray of Sickness for a Tiefling %s at level 3', (classSlug) => {
    expect(stepOf(tiefling(classSlug, {}, 3), levelUp('features')).gains).toContain(spell('ray-of-sickness'));
  });

  it('adds no gains to the step of the spells', () => {
    expect(stepOf(tiefling('fighter', {}, 3), levelUp('spells')).gains).toBeUndefined();
  });

  it('lists earlier picks with the choice they come from', () => {
    const sorcerer = tiefling(
      'sorcerer',
      {
        [id('class:sorcerer#cantrips-1')]: picks('light'),
        [id('feat:magic-initiate-wizard#cantrips')]: picks('mage-hand'),
      },
      3,
    );
    sorcerer.entries.push({ id: id('feat:magic-initiate-wizard') });
    const list = known(sorcerer, levelUp('spells'));

    expect(list).toContainEqual(['Light', 'Class Sorcerer']);
    expect(list).toContainEqual(['Mage Hand', 'Feat Magic Initiate (Wizard)']);
    expect(list.findIndex(([label]) => label === 'Thaumaturgy')).toBeLessThan(
      list.findIndex(([label]) => label === 'Light'),
    );
  });

  it('prefers the grant over an earlier pick of the same spell', () => {
    const sorcerer = tiefling('sorcerer', { [id('class:sorcerer#cantrips-1')]: picks('poison-spray') }, 2);
    const list = known(sorcerer, levelUp('spells'));

    expect(list.filter(([label]) => label === 'Poison Spray')).toEqual([['Poison Spray', fromTiefling]]);
  });

  it.each([
    ['en', 'Ray of Sickness', 'Class Sorcerer; Species Tiefling, from level 3'],
    ['de', 'Strahl der Übelkeit', 'Klasse Zauberer; Spezies Tiefling, ab Stufe 3'],
  ])('lists an earlier pick once with the later grant in %s and does not lock it', (locale, name, origin) => {
    const sorcerer = tiefling('sorcerer', { [id('class:sorcerer#prepared-spells-1')]: picks('ray-of-sickness') }, 2);
    const request = { ...levelUp('spells'), locale };
    const result = stepOf(sorcerer, request);

    expect(known(sorcerer, request).filter(([label]) => label === name)).toEqual([[name, origin]]);
    expect(teachingKeys(result).flatMap((key) => reasonsAgainst(result, key, 'ray-of-sickness'))).toEqual([]);
  });

  it('does not take the cantrip that an invocation improves as a source', () => {
    const warlock = character(
      ['class:warlock'],
      {
        [id('class:warlock#eldritch-invocations-1')]: { entries: [id('feature:warlock-agonizing-blast')] },
        [id('feature:warlock-agonizing-blast#cantrip')]: picks('chill-touch'),
      },
      { level: 2 },
    );
    const result = stepOf(warlock, levelUp('spells'));

    expect(teachingKeys(result)).not.toEqual([]);
    expect(known(warlock, levelUp('spells'))).toEqual([['Contact Other Plane', 'Class Warlock, from level 9']]);
  });
});

describe('the locks of finished characters', () => {
  const highest = JSON.parse(
    readFileSync(`${import.meta.dirname}/test/level-20-characters.snap.json`, 'utf8'),
  ) as CharacterDraft[];
  const asTiefling = (draft: CharacterDraft): CharacterDraft => ({
    ...draft,
    choices: { ...draft.choices, ...legacy('abyssal') },
    entries: draft.entries.map((owned) =>
      owned.id.includes(':species:') ? { id: id('species:tiefling') } : owned,
    ),
  });

  function refusedByLocks(draft: CharacterDraft): { locks: number; open: string[] } {
    let locks = 0;
    const open: string[] = [];
    const requests = [
      ...['class', 'background', 'species', 'spells'].map((step) => ({ workflow: 'create', step })),
      ...['features', 'spells'].map((step) => ({ workflow: 'level-up', step })),
    ];
    for (const request of requests) {
      const { workflow } = request;
      const { states = {} } = server.call('dnd-2024', 'options', { ...request, character: draft }) as StepOptions;
      for (const [key, { limits = [] }] of Object.entries(states)) {
        for (const locked of limits.filter(({ max }) => max === 0).flatMap((limit) => limit.options)) {
          const picked = { ...draft, choices: { ...draft.choices, [key]: { entries: [locked] } } };
          locks += 1;
          if (!codesOf(picked, key, request).includes('not-allowed')) {
            open.push(`${workflow} ${draft.level} ${key} ${locked}`);
          }
        }
      }
    }
    return { locks, open };
  }

  it('only lock what validateStep refuses', () => {
    const characters = [
      ...[...highest, ...highest.map(asTiefling)].flatMap((draft) =>
        [1, 3, 5, 11, 20].map((level) => ({ ...draft, level })),
      ),
      ...snapshots.map((snapshot) => snapshot.character),
    ];

    const results = characters.map(refusedByLocks);

    expect(results.flatMap(({ open }) => open)).toEqual([]);
    expect(results.reduce((total, { locks }) => total + locks, 0)).toBeGreaterThan(0);
  }, 60_000);
});
