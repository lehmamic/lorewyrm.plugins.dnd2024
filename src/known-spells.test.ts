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
  sum,
} from '@lorewyrm/plugin-api';
import { createFakeHost, readPluginDirectory } from '@lorewyrm/plugin-api/testing';

import { activeCharacter } from './character';
import { fighter, testHost } from './test/characters';
import { buildSheet, spellCastings } from './stats';
import { options, validateStep } from './workflow';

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

const glassSpells: Choice = {
  id: 'spells',
  type: 'pick',
  count: 1,
  grantAs: 'prepared',
  from: { types: ['spell'], tags: ['level-1'] },
};

const invented: Entry[] = [
  entry('subclass:glass-sage', {
    data: { class: 'dnd-2024:class:sorcerer', spellcastingAbility: 'wis' },
    choices: [glassSpells],
  }),
  entry('subclass:glass-mind', {
    data: { class: 'dnd-2024:class:fighter', spellcastingAbility: 'int' },
    choices: [glassSpells],
  }),
  entry('subclass:glass-hand', {
    data: { class: 'dnd-2024:class:fighter' },
    grants: [grants('feature:glass-casting')],
    choices: [glassSpells],
  }),
  entry('feature:glass-casting', { data: { class: 'fighter', level: 3, spellcastingAbility: 'int' } }),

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
  entry('feature:glass-dawn', {
    progression: { track: 'level', steps: [{ at: 4, grants: [grants('spell:light', 'cantrip')] }] },
  }),
  entry('feature:glass-left', { grants: [grants('feature:glass-right')] }),
  entry('feature:glass-right', { grants: [grants('feature:glass-left'), grants('spell:sand-veil', 'cantrip')] }),
  entry('feature:late-study', {
    choices: [
      { id: 'spell', type: 'pick', count: 1, level: 5, grantAs: 'prepared', from: { types: ['spell'], tags: ['level-1'] } },
    ],
  }),
  entry('feature:early-study', {
    choices: [{ id: 'spell', type: 'pick', count: 1, grantAs: 'prepared', from: { types: ['spell'], tags: ['level-1'] } }],
  }),
  entry('feature:third-oath', {
    progression: { track: 'level', steps: [{ at: 3, grants: [grants('spell:bless', 'always-prepared')] }] },
  }),
  gives('feature:shared-oath', 'bless'),
  entry('feature:gives-at-7', {
    progression: { track: 'level', steps: [{ at: 7, grants: [grants('feature:shared-oath')] }] },
  }),
  entry('feature:gives-at-1', { grants: [grants('feature:shared-oath')] }),
  entry('feature:early-step', {
    progression: { track: 'level', steps: [{ at: 1, grants: [grants('spell:bless', 'always-prepared')] }] },
  }),
  entry('feature:gives-at-6', {
    progression: { track: 'level', steps: [{ at: 6, grants: [grants('feature:early-step')] }] },
  }),
  entry('spell:glass-chime', { tags: ['cantrip', 'sorcerer'] }),
  entry('spell:glass-shard', { tags: ['cantrip', 'sorcerer'] }),
  entry('spell:sand-veil', { tags: ['cantrip', 'sorcerer'] }),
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

function knownAt(result: StepOptions, key: string): [string, string][] {
  return (result.states?.[key]?.owned ?? []).map(({ label, origin }) => [label, origin!]);
}

function known(draft: CharacterDraft, request: Request = {}): [string, string][] {
  const result = stepOf(draft, request);
  return teachingKeys(result).flatMap((key) => knownAt(result, key));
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
  const cantrips = id('class:sorcerer#cantrips-1');
  const prepared = id('class:sorcerer#prepared-spells-1');

  it.each([
    ['abyssal', 'Poison Spray', 'Ray of Sickness', 'Hold Person'],
    ['chthonic', 'Chill Touch', 'False Life', undefined],
    ['infernal', 'Fire Bolt', undefined, 'Darkness'],
  ])('stand at the choice of a Sorcerer that could pick them, with the %s legacy', (name, cantrip, third, fifth) => {
    const at = (level: number) => {
      const result = stepOf(tiefling('sorcerer', {}, level, name));
      return [cantrips, prepared].map((key) => knownAt(result, key).map(([label]) => label));
    };
    const spells = (...labels: (string | undefined)[]) => labels.filter((label) => label !== undefined);

    expect(at(1)).toEqual([[cantrip], []]);
    expect(at(3)).toEqual([[cantrip], spells(third)]);
    expect(at(5)).toEqual([[cantrip], spells(third, fifth)]);
  });

  it('leave out a cantrip that is not on the list of the class', () => {
    expect(known(tiefling('sorcerer'))).toEqual([['Poison Spray', fromTiefling]]);
    expect(known(tiefling('cleric'))).toEqual([['Thaumaturgy', fromTiefling]]);
  });

  it('speak German', () => {
    expect(known(tiefling('sorcerer', {}, 3), { locale: 'de' })).toEqual([
      ['Gift versprühen', 'Spezies Tiefling'],
      ['Strahl der Übelkeit', 'Spezies Tiefling'],
    ]);
  });

  it('stand once above the choices of a list', () => {
    const result = stepOf(tiefling('sorcerer', {}, 4));
    const ofCantrips = teachingKeys(result).filter((key) => key.includes('#cantrips-'));

    expect(ofCantrips).toHaveLength(2);
    expect(ofCantrips.map((key) => knownAt(result, key))).toEqual([[['Poison Spray', fromTiefling]], []]);
  });

  it('keeps the counts of the choices', () => {
    const counts = (draft: CharacterDraft) =>
      (stepOf(draft).choices ?? [])
        .filter(({ key }) => !key.endsWith('#spellcasting-ability'))
        .map(({ key, choice }) => [key, (choice as PickChoice).count]);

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

  it('keeps a held cantrip that comes later, also in a choice that changes after a rest, but not in a choice of that level', () => {
    const highElf = id('species:elf#high-elf-cantrip');
    const refused = (key: string) =>
      codesOf(
        character(
          ['class:sorcerer', 'species:elf', 'feature:glass-dawn'],
          { [id('species:elf#lineage')]: { options: ['high-elf'] }, [key]: picks('light') },
          { level: 4 },
        ),
        key,
      ).includes('not-allowed');

    expect([id('class:sorcerer#cantrips-1'), id('class:sorcerer#cantrips-4'), highElf].map(refused)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('refuses a cantrip that two choices of the same level pick', () => {
    const keys = [id('class:cleric#cantrips-1'), id('feature:cleric-divine-order#thaumaturge-cantrip')];
    const cleric = character(['class:cleric'], {
      [id('feature:cleric-divine-order#divine-order')]: { options: ['thaumaturge'] },
      ...Object.fromEntries(keys.map((key) => [key, picks('light')])),
    });

    expect(keys.map((key) => codesOf(cleric, key).includes('not-allowed'))).toEqual([true, true]);
  });

  describe('and the level at which its source arrives', () => {
    const lateStudy = id('feature:late-study#spell');
    const paladinAt = (level: number) => id(`class:paladin#prepared-spells-${level}`);

    function refusedKeys(level: number, features: string[], keys: string[], request?: Request): string[] {
      const paladin = character(
        ['class:paladin', ...features.map((slug) => `feature:${slug}`)],
        Object.fromEntries(keys.map((key) => [key, picks('bless')])),
        { level },
      );
      return keys.filter((key) => codesOf(paladin, key, request).includes('not-allowed'));
    }

    it.each(['create', 'level-up'])('refuses a pick in %s whose choice opens after the source', (workflow) => {
      const refused = refusedKeys(5, ['late-study', 'third-oath'], [lateStudy], { workflow, step: 'spells' });

      expect(refused).toEqual([lateStudy]);
    });

    it('refuses the later of two choices when the later one opens by its own level', () => {
      const earlyStudy = id('feature:early-study#spell');

      expect(refusedKeys(5, ['early-study', 'late-study'], [earlyStudy, lateStudy])).toEqual([lateStudy]);
    });

    it('keeps a held pick that comes later when the earlier choice changes after a rest', () => {
      expect(refusedKeys(5, ['late-study'], [paladinAt(2), lateStudy])).toEqual([]);
    });

    it.each([[['gives-at-7', 'gives-at-1']], [['gives-at-1', 'gives-at-7']]])(
      'counts the earliest source of the owner with %j',
      (features) => {
        expect(refusedKeys(7, features, [paladinAt(2)])).toEqual([paladinAt(2)]);
      },
    );

    it('counts the level of the owner when a step of the owner is earlier', () => {
      expect(refusedKeys(6, ['gives-at-6'], [paladinAt(4)])).toEqual([]);
    });
  });

  it('stays open where the rule allows it', () => {
    const sage = character(['class:fighter', 'background:sage', 'species:tiefling'], legacy('abyssal'));
    const result = stepOf(sage);
    const [first] = teachingKeys(result);

    expect(first).toBe(id('feat:magic-initiate-wizard#cantrips'));
    expect(isOffered(result, first!, 'poison-spray')).toBe(true);
    expect(reasonsAgainst(result, first!, 'poison-spray')).toEqual([]);
    expect(known(sage)).toContainEqual(['Poison Spray', fromTiefling]);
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

  it('shows a spell once when an earlier pick of the list is granted later', () => {
    const [first, second] = [1, 2].map((number) => id(`class:sorcerer#prepared-spells-${number}`));
    const lineage = { [id('species:elf#lineage')]: { options: ['high-elf'] } };
    const elf = character(
      ['class:sorcerer', 'species:elf'],
      { ...lineage, [second!]: picks('detect-magic', 'magic-missile') },
      { level: 3 },
    );

    expect(stepOf(elf).states?.[first!]?.owned?.map(({ id: shown, origin }) => [shown, origin])).toEqual([
      [spell('detect-magic'), 'Species Elf'],
    ]);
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
  it.each([1, 3, 5])('names the class of a Druid at level %i, at the prepared spells and not at the cantrips', (level) => {
    const druid = character(['class:druid'], {}, { level });
    const result = stepOf(druid);

    expect(knownAt(result, id('class:druid#cantrips-1'))).toEqual([]);
    expect(knownAt(result, id('class:druid#prepared-spells-1'))).toEqual([['Speak with Animals', 'Class Druid']]);
    expect(known(druid)).toEqual([['Speak with Animals', 'Class Druid']]);
    expect(known(druid, { locale: 'de' })).toEqual([['Mit Tieren sprechen', 'Klasse Druide']]);
  });

  it.each([
    [3, ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration']],
    [5, ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration', 'Mass Healing Word', 'Revivify']],
  ])('names the subclass of a Life Cleric at level %i', (level, now) => {
    const cleric = character(
      ['class:cleric'],
      { [id('class:cleric#subclass')]: { entries: [id('subclass:life-domain')] } },
      { level },
    );
    const list = known(cleric);

    expect(list.map(([label]) => label).sort()).toEqual(now);
    expect(new Set(list.map(([, origin]) => origin))).toEqual(new Set(['Subclass Life Domain']));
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

  it('has a spell of a later level only from that level on', () => {
    const bloom = (level: number) => known(character(['class:sorcerer', 'feature:glass-bloom'], {}, { level }));

    expect(bloom(3)).toEqual([]);
    expect(bloom(4)).toEqual([['glass-shard', 'Character sheet']]);
  });

  it.each([
    [8, []],
    [9, [['Contact Other Plane', 'Class Warlock']]],
  ])('has the spell that a Warlock gets at level 9 at level %i as %j', (level, expected) => {
    const result = stepOf(character(['class:warlock'], {}, { level }));

    expect(knownAt(result, id('class:warlock#cantrips-1'))).toEqual([]);
    expect(knownAt(result, id('class:warlock#prepared-spells-1'))).toEqual(expected);
  });
});

describe('a step without a spell choice', () => {
  it.each(['create', 'change-choices'])('gains the granted spells in %s', (workflow) => {
    const result = stepOf(character(['class:fighter', 'feature:glass-right']), { workflow });

    expect(result.choices).toEqual([]);
    expect(result.gains).toEqual([spell('sand-veil')]);
  });

  it.each(['create', 'change-choices'])('lists the spells of a species at its casting ability in %s', (workflow) => {
    const result = stepOf(tiefling('fighter'), { workflow });
    const ability = id('species:tiefling#spellcasting-ability');

    expect(result.choices?.map(({ key }) => key)).toEqual([ability]);
    expect(knownAt(result, ability).map(([name]) => name).sort()).toEqual(['Poison Spray', 'Thaumaturgy']);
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

  it('does not list the options of an invocation as known', () => {
    const cantrip = id('feature:warlock-repelling-blast#cantrip');
    const choices: CharacterDraft['choices'] = {};
    for (let level = 1; level < 12; level++) {
      for (const { key } of stepOf(tiefling('warlock', choices, level)).choices ?? []) {
        choices[key] ??= picks('eldritch-blast');
      }
    }
    choices[id('class:warlock#eldritch-invocations-12')] = { entries: [id('feature:warlock-repelling-blast')] };
    const result = stepOf(tiefling('warlock', choices, 12), { workflow: 'level-up' });

    expect(result.choices?.map(({ key }) => key)).toEqual([cantrip]);
    expect(isOffered(result, cantrip, 'eldritch-blast')).toBe(true);
    expect(knownAt(result, cantrip)).toEqual([]);
  });
});

describe('the spellbook of a Wizard', () => {
  const book = { [id('class:wizard#spellbook-1')]: picks('shield', 'sleep') };
  const fromWizard = [
    ['Shield', 'Class Wizard'],
    ['Sleep', 'Class Wizard'],
  ];

  it('is not listed at the cantrips that a background or a feat gives', () => {
    const sage = character(['class:wizard', 'background:sage'], book);
    const result = stepOf(sage);

    expect(knownAt(result, id('feat:magic-initiate-wizard#cantrips'))).toEqual([]);
    expect(knownAt(result, id('feat:magic-initiate-wizard#level-1-spell')).sort()).toEqual(fromWizard);
  });

  it('lists the picks of the class and of a feat at each other in the one step of spells', () => {
    const [own, feat] = [id('class:wizard#cantrips-1'), id('feat:magic-initiate-wizard#cantrips')];
    const sage = character(['class:wizard', 'background:sage'], { [own]: picks('light'), [feat]: picks('message') });
    const result = stepOf(sage);

    expect(knownAt(result, own)).toEqual([['Message', 'Feat Magic Initiate (Wizard)']]);
    expect(knownAt(result, feat)).toEqual([['Light', 'Class Wizard']]);
  });

  it('is listed at the new spells of the book, and only prepared spells at the prepared ones', () => {
    const prepared = { [id('class:wizard#prepared-spells-1')]: picks('sleep') };
    const cantrips = { [id('class:wizard#cantrips-1')]: picks('light') };
    const wizard = character(['class:wizard'], { ...book, ...prepared, ...cantrips }, { level: 2 });
    const result = stepOf(wizard, { workflow: 'level-up' });

    expect(knownAt(result, id('class:wizard#spellbook-2')).sort()).toEqual(fromWizard);
    expect(knownAt(result, id('class:wizard#prepared-spells-2'))).toEqual([['Sleep', 'Class Wizard']]);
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
      4,
    );
    sorcerer.entries.push({ id: id('feat:magic-initiate-wizard') });
    const list = known(sorcerer, levelUp('spells'));

    expect(list).toContainEqual(['Light', 'Class Sorcerer']);
    expect(list).toContainEqual(['Mage Hand', 'Feat Magic Initiate (Wizard)']);
    expect(list.findIndex(([label]) => label === 'Poison Spray')).toBeLessThan(
      list.findIndex(([label]) => label === 'Light'),
    );
  });

  it('prefers the grant over an earlier pick of the same spell', () => {
    const sorcerer = tiefling('sorcerer', { [id('class:sorcerer#cantrips-1')]: picks('poison-spray') }, 4);
    const list = known(sorcerer, levelUp('spells'));

    expect(list.filter(([label]) => label === 'Poison Spray')).toEqual([['Poison Spray', fromTiefling]]);
  });

  it.each([
    ['en', 'Ray of Sickness', 'Class Sorcerer'],
    ['de', 'Strahl der Übelkeit', 'Klasse Zauberer'],
  ])('lists an earlier pick without the later grant in %s and does not lock it', (locale, name, origin) => {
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
    expect(known(warlock, levelUp('spells'))).toEqual([]);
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

  const landFeature = id('feature:circle-of-the-land-circle-of-the-land-spells');

  function givenOnlyByTheLand(draft: CharacterDraft): Set<string> {
    const found = activeCharacter(draft, testHost()).entries.filter(({ sources }) =>
      sources.every(({ from }) => from === landFeature),
    );
    return new Set(found.map((active) => active.entry.id));
  }

  function playedLevels(draft: CharacterDraft) {
    const played = Array.from(
      { length: draft.level! },
      (_, index) => activeCharacter({ ...draft, level: index + 1 }, host).entries,
    );
    return (key: string) =>
      played.find((entries) => entries.some(({ choices }) => choices.some((open) => open.key === key)))!;
  }

  function wronglyKnown(draft: CharacterDraft): string[] {
    const held = new Set(
      activeCharacter(draft, testHost()).entries.flatMap(({ entry, sources }) =>
        sources.some(({ role }) => role) ? entry.id : [],
      ),
    );
    const requests = [
      ...['class', 'background', 'species', 'spells'].map((step) => ({ workflow: 'create', step })),
      ...['features', 'spells'].map((step) => ({ workflow: 'level-up', step })),
    ];
    return requests.flatMap((request) => {
      const result = server.call('dnd-2024', 'options', { ...request, character: draft }) as StepOptions;
      return teachingKeys(result).flatMap((key) => {
        const { from, grantAs } = choiceAt(result, key);
        const levels = grantAs === 'cantrip' ? [0] : from?.tags?.includes('leveled') ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : undefined;
        const { exceptIds: _, ids: __, ...filter } = from ?? {};
        return (result.states?.[key]?.owned ?? [])
          .map((owned) => host.entries.get<Entry>(owned.id.replace(/^owned:/, ''))!)
          .filter((found, index, shown) => {
            const { level } = found.data as { level: number };
            return shown.indexOf(found) !== index || !held.has(found.id) || !matchesFilter(found, filter) || levels?.includes(level) === false;
          })
          .map((found) => `${request.workflow} ${draft.level} ${key} ${found.id}`);
      });
    });
  }

  it.each(highest.flatMap((draft) => [draft, asTiefling(draft)]).map((draft) => [draft.entries[0]!.id, draft] as const))(
    'know only what the choice admits and the level gives, for %s on every level',
    (_, draft) => {
      const wrong = Array.from({ length: 20 }, (__, index) => wronglyKnown({ ...draft, level: index + 1 }));

      expect(wrong.flat()).toEqual([]);
    },
    30_000,
  );

  type Lock = 'refused' | 'givenByTheLand' | 'givenLater';

  function checkedLocks(draft: CharacterDraft): Record<Lock, number> & { wrong: string[] } {
    const count = { refused: 0, givenByTheLand: 0, givenLater: 0 };
    const wrong: string[] = [];
    const fromLand = givenOnlyByTheLand(draft);
    const whenItOpens = playedLevels(draft);
    const isPickedInList = (offered: readonly { key: string; choice: Choice }[], key: string, locked: string) => {
      const listOf = (choice?: Choice) => (choice?.type === 'pick' ? choice.list : undefined);
      const list = listOf(offered.find((found) => found.key === key)?.choice);
      return offered.some(
        (other) =>
          list !== undefined &&
          other.key !== key &&
          listOf(other.choice) === list &&
          draft.choices[other.key]?.entries?.includes(locked),
      );
    };
    const lockOf = ({ key }: { key: string }, locked: string): Lock => {
      if (fromLand.has(locked)) {
        return 'givenByTheLand';
      }
      const isGivenThen = whenItOpens(key).some(
        ({ entry: { id }, sources }) =>
          id === locked &&
          sources.some(({ from, role }) => role && role !== 'spellbook' && from !== key && from !== landFeature),
      );
      return isGivenThen ? 'refused' : 'givenLater';
    };
    const requests = [
      ...['class', 'background', 'species', 'spells'].map((step) => ({ workflow: 'create', step })),
      ...['features', 'spells'].map((step) => ({ workflow: 'level-up', step })),
    ];
    for (const request of requests) {
      const { workflow } = request;
      const { choices = [], states = {} } = server.call('dnd-2024', 'options', {
        ...request,
        character: draft,
      }) as StepOptions;
      for (const offered of choices) {
        const { key } = offered;
        // Why: the host checks the limits of a language itself, so the validateStep of the plugin does not report them.
        if (offered.choice.type === 'pick' && offered.choice.from?.types?.join() === 'language') {
          continue;
        }
        const limits = (states[key]?.limits ?? []).filter(({ max }) => max === 0);
        const byRule = limits.filter(({ sparesKept }) => sparesKept).flatMap((limit) => limit.options);
        for (const locked of limits.flatMap((limit) => limit.options)) {
          const picked = { ...draft, choices: { ...draft.choices, [key]: { entries: [locked] } } };
          const expected =
            byRule.includes(locked) || isPickedInList(choices, key, locked) ? 'refused' : lockOf(offered, locked);
          count[expected] += 1;
          // Why: an invocation that is picked once too often can be refused at any of its picks.
          const isInvocation = locked.includes(':feature:');
          const keys = choices
            .map((other) => other.key)
            .filter((other) => other === key || (isInvocation && picked.choices[other]?.entries?.includes(locked)));
          const isRefused = keys
            .flatMap((other) => codesOf(picked, other, request))
            .some((code) => code === 'not-allowed' || code === 'prerequisite-unmet');
          if (isRefused !== (expected === 'refused')) {
            wrong.push(`${workflow} ${draft.level} ${key} ${locked} is not ${expected}`);
          }
        }
      }
    }
    return { ...count, wrong };
  }

  const atLevels = (drafts: readonly CharacterDraft[]) =>
    drafts.flatMap((draft) => [1, 3, 5, 11, 20].map((level) => ({ ...draft, level })));

  const distinct = (drafts: readonly CharacterDraft[]) => [
    ...new Map(drafts.map((draft) => [JSON.stringify(draft), draft])).values(),
  ];

  it.each([
    ['of every class', atLevels(highest)],
    ['of every class as a Tiefling', atLevels(highest.map(asTiefling))],
    ['of earlier versions', distinct(snapshots.map((snapshot) => snapshot.character))],
  ])('%s only lock what validateStep refuses, except the spells of a land and those that come after the choice', (_, characters) => {
    const results = characters.map(checkedLocks);

    expect(results.flatMap(({ wrong }) => wrong)).toEqual([]);
    for (const lock of ['refused', 'givenByTheLand', 'givenLater'] as const) {
      expect(sum(results.map((found) => found[lock])), lock).toBeGreaterThan(0);
    }
  }, 60_000);
});

describe('the casting ability at the spells of a class', () => {
  const abilities = { int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

  it.each([
    ['the class', 'class:sorcerer', 'subclass:draconic-sorcery', 'class:sorcerer#cantrips-1', 'cha'],
    ['a subclass before its class', 'class:sorcerer', 'subclass:glass-sage', 'subclass:glass-sage#spells', 'wis'],
    ['the class beside such a subclass', 'class:sorcerer', 'subclass:glass-sage', 'class:sorcerer#cantrips-1', 'cha'],
    ['a subclass of a class without spells', 'class:fighter', 'subclass:glass-mind', 'subclass:glass-mind#spells', 'int'],
    ['a feature of such a subclass', 'class:fighter', 'subclass:glass-hand', 'subclass:glass-hand#spells', 'int'],
  ] as const)('is that of %s, as on the sheet', (_, classId, subclass, choice, ability) => {
    const key = id(choice);
    const picked = key.includes('cantrips') ? 'fire-bolt' : 'magic-missile';
    const draft = character([classId, subclass], { [key]: picks(picked) }, { level: 3 });
    const sheet = buildSheet(draft, host);
    const found = sheet.entries.find(({ entry: { id: entryId } }) => entryId === spell(picked))!;

    expect(stepOf(draft).states?.[key]?.description).toBe(
      `${abilities[ability]} is your spellcasting ability for these spells.`,
    );
    expect(spellCastings(sheet, found)[0]!.sheet.spellcastingAbility).toBe(ability);
  });
});

describe('a gap of a finished character', () => {
  it.each(['create', 'change-choices'])('marks and refuses the spells of its list in %s', (workflow) => {
    const { character: whole } = snapshots.find(
      ({ version, name }) => version === '1.23.0' && name.startsWith('cleric-level-3'),
    )!;
    const gap = id('class:cleric#prepared-spells-3');
    const { [gap]: _, ...choices } = whole.choices;
    const draft = { ...whole, choices };
    const request = { workflow, step: 'spells', kept: { choices, entries: [] } };
    const prepared = Object.entries(choices)
      .filter(([key]) => key.startsWith(id('class:cleric#prepared-spells')))
      .flatMap(([, { entries = [] }]) => entries);
    const marked = options({ ...request, character: draft }, host).states![gap]!.owned!.map((row) => row.id);

    expect(prepared.length).toBeGreaterThan(3);
    expect(marked).toEqual(expect.arrayContaining(prepared));
    const again = { ...draft, choices: { ...choices, [gap]: { entries: [prepared[0]!] } } };
    const issues = validateStep({ ...request, character: again }, host);
    expect(issues.filter(({ choice }) => choice === gap).map(({ code }) => code)).toContain('not-allowed');
  });
});
