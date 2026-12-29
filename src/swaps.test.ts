import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Choice, Entry } from '@lorewyrm/plugin-api';

import { validateChoices } from './choices';
import { createAutoPlayer } from './test/auto-player';
import { fighter, testHost, wizard } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { isRefusedByLimits, issuesAt, levelUpRequest, swapsOf } from './test/swaps';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const spell = (slug: string) => id(`spell:${slug}`);
const feature = (slug: string) => id(`feature:${slug}`);
const invocation = (slug: string) => feature(`warlock-${slug}`);
const of = (classSlug: string, choiceId: string) => `${id(`class:${classSlug}`)}#${choiceId}`;

const sage = id('background:sage');
const human = id('species:human');
const swappingClasses = ['bard', 'cleric', 'sorcerer', 'warlock'];
const comparedLevels = [4, 11, 18];

type Choices = CharacterDraft['choices'];

const picks = (...entries: string[]) => ({ entries });

function character(classSlug: string, level: number, choices: Choices): CharacterDraft {
  return fighter({
    level,
    values: { str: 10, dex: 14, con: 13, int: 14, wis: 14, cha: 17 },
    entries: [{ id: id(`class:${classSlug}`) }],
    choices,
  });
}

function levelUp(
  { classSlug, level, before, after = before }: { classSlug: string; level: number; before: Choices; after?: Choices },
  step: 'features' | 'spells',
  locale?: string,
  extra?: Entry[],
) {
  const host = testHost({ locale, extra });
  const request = {
    workflow: 'level-up',
    step,
    character: character(classSlug, level, after),
    kept: { choices: before, entries: [] },
  };
  const result = options(request, host);
  return {
    result,
    keys: (result.choices ?? []).map(({ key }) => key),
    offer: (key: string) => result.choices!.find((found) => found.key === key)!.choice,
    state: (key: string) => result.states![key]!,
    issues: validateStep(request, host).map(({ choice, code }) => `${choice} ${code}`),
  };
}

const allowed = (limits: { options: string[]; max: number }[] = [], option: string) =>
  Math.min(...limits.filter(({ options }) => options.includes(option)).map(({ max }) => max));

const cantrips = of('warlock', 'cantrips-1');
const first = of('warlock', 'eldritch-invocations-1');
const second = of('warlock', 'eldritch-invocations-2');
const prepared = of('warlock', 'prepared-spells-1');
const agonizing = `${invocation('agonizing-blast')}#cantrip`;

const warlock: Choices = {
  [cantrips]: picks(spell('eldritch-blast'), spell('chill-touch')),
  [first]: picks(invocation('armor-of-shadows')),
  [prepared]: picks(spell('hex'), spell('charm-person')),
  [second]: picks(invocation('eldritch-mind'), invocation('mask-of-many-faces')),
  [of('warlock', 'prepared-spells-2')]: picks(spell('bane')),
};

const atThree = (after: Choices = {}) => ({
  classSlug: 'warlock',
  level: 3,
  before: warlock,
  after: { ...warlock, ...after },
});

describe('the swaps of a level-up', () => {
  it('offers the earlier picks that the rules let replace, under their own keys', () => {
    const spells = levelUp(atThree(), 'spells');
    const features = levelUp(atThree(), 'features');

    expect(spells.keys).toEqual(expect.arrayContaining([cantrips, prepared]));
    expect(features.keys).toEqual(expect.arrayContaining([first, second]));
    expect(spells.offer(cantrips).label).toEqual({
      en: 'Cantrips (earlier pick, level 1)',
      de: 'Zaubertricks (frühere Wahl, Stufe 1)',
    });
    expect(spells.state(cantrips).description).toContain('you can replace one pick');
    expect(levelUp(atThree(), 'spells', 'de').state(cantrips).description).toContain('eine Auswahl durch eine neue');
  });

  it('finishes a level-up without a swap', () => {
    const chosen = {
      [of('warlock', 'subclass')]: picks(id('subclass:fiend-patron')),
      [of('warlock', 'prepared-spells-3')]: picks(spell('hellish-rebuke')),
    };

    for (const step of ['features', 'spells'] as const) {
      const request = { workflow: 'level-up', step, character: character('warlock', 3, { ...warlock, ...chosen }) };
      const without = validateStep(request, testHost()).map(({ choice, code }) => `${choice} ${code}`);
      const kept = levelUp(atThree(chosen), step).issues;

      expect(kept.filter((issue) => [cantrips, prepared, first, second].some((key) => issue.startsWith(key)))).toEqual(
        [],
      );
      expect(kept.length).toBeGreaterThanOrEqual(without.length);
    }
  });

  it('takes one cantrip swap and refuses a second one', () => {
    const one = levelUp(atThree({ [cantrips]: picks(spell('eldritch-blast'), spell('poison-spray')) }), 'spells');
    const two = levelUp(atThree({ [cantrips]: picks(spell('mage-hand'), spell('poison-spray')) }), 'spells');

    expect(one.issues.filter((issue) => issue.startsWith(cantrips))).toEqual([]);
    expect(allowed(one.state(cantrips).limits, spell('mage-hand'))).toBe(1);
    expect(allowed(one.state(cantrips).limits, spell('eldritch-blast'))).toBe(Infinity);
    expect(two.issues).toContain(`${cantrips} too-many-changes`);
  });

  it('counts the invocations of both choices together', () => {
    const swapped = picks(invocation('devils-sight'));
    const one = levelUp(atThree({ [first]: swapped }), 'features');
    const two = levelUp(
      atThree({ [first]: swapped, [second]: picks(invocation('eldritch-mind'), invocation('fiendish-vigor')) }),
      'features',
    );

    expect(one.issues.filter((issue) => issue.startsWith(first) || issue.startsWith(second))).toEqual([]);
    expect(allowed(one.state(second).limits, invocation('fiendish-vigor'))).toBe(0);
    expect(one.state(second).limits).toContainEqual(
      expect.objectContaining({ reason: 'At this level, you can replace only one of these picks.' }),
    );
    expect(two.issues).toContain(`${second} too-many-changes`);
  });

  it('keeps an invocation that another one needs', () => {
    const before: Choices = {
      ...warlock,
      [first]: picks(invocation('pact-of-the-blade')),
      [of('warlock', 'eldritch-invocations-5')]: picks(invocation('thirsting-blade'), invocation('devils-sight')),
    };
    const run = (after: Choices) =>
      levelUp({ classSlug: 'warlock', level: 6, before, after: { ...before, ...after } }, 'features');

    expect(run({}).issues.filter((issue) => issue.endsWith('prerequisite-unmet'))).toEqual([]);
    expect(run({ [first]: picks(invocation('armor-of-shadows')) }).issues).toContain(
      `${of('warlock', 'eldritch-invocations-5')} prerequisite-unmet`,
    );
  });

  it('asks again for the cantrip of an invocation whose cantrip was replaced', () => {
    const before: Choices = {
      ...warlock,
      [first]: picks(invocation('agonizing-blast')),
      [agonizing]: picks(spell('chill-touch')),
    };
    const after = { ...before, [cantrips]: picks(spell('eldritch-blast'), spell('poison-spray')) };
    const run = (choices: Choices) => levelUp({ classSlug: 'warlock', level: 3, before, after: choices }, 'spells');

    expect(run(before).keys).not.toContain(agonizing);
    expect(run(after).state(agonizing).description).toContain('choose again');
    expect(allowed(run(after).state(agonizing).limits, spell('chill-touch'))).toBe(0);
    expect(run(after).issues).toContain(`${agonizing} not-allowed`);
    expect(run({ ...after, [agonizing]: picks(spell('poison-spray')) }).issues).not.toContain(
      `${agonizing} not-allowed`,
    );
  });

  it('spares a kept pick that breaks a rule, and refuses a new one that does', () => {
    const before = { ...warlock, [first]: picks(invocation('thirsting-blade')) };
    const run = (after: Choices) =>
      levelUp({ classSlug: 'warlock', level: 3, before, after: { ...before, ...after } }, 'features').issues.filter(
        (issue) => issue.startsWith(first),
      );

    expect(run({})).toEqual([]);
    expect(run({ [first]: picks(invocation('devouring-blade')) })).toEqual([`${first} prerequisite-unmet`]);
  });

  it('replaces one of the arcana of all levels', () => {
    const arcanum = (level: number) => `${feature('warlock-mystic-arcanum')}#arcanum-${level}`;
    const before = { [arcanum(6)]: picks(spell('eyebite')), [arcanum(7)]: picks(spell('finger-of-death')) };
    const run = (after: Choices) =>
      levelUp({ classSlug: 'warlock', level: 14, before, after: { ...before, ...after } }, 'spells', 'de');
    const one = run({ [arcanum(6)]: picks(spell('circle-of-death')) });

    expect(one.offer(arcanum(7)).label).toMatchObject({ de: expect.stringContaining('frühere Wahl, 7. Zaubergrad') });
    expect(one.state(arcanum(7)).limits).toContainEqual(
      expect.objectContaining({ max: 0, reason: 'Auf dieser Stufe kannst du nur eine dieser Auswahlen ersetzen.' }),
    );
    expect(
      run({ [arcanum(6)]: picks(spell('circle-of-death')), [arcanum(7)]: picks(spell('forcecage')) }).issues,
    ).toContain(`${arcanum(7)} too-many-changes`);
  });

  it.each([
    ['wizard', 'prepared-spells-1'],
    ['fighter', 'weapon-mastery-1'],
    ['cleric', 'prepared-spells-1'],
  ])('offers a %s no swap of %s', (classSlug, choiceId) => {
    const key = of(classSlug, choiceId);
    const before = { [key]: picks(spell('bless')) };
    const run = (step: 'features' | 'spells') => levelUp({ classSlug, level: 3, before }, step);

    expect([...run('features').keys, ...run('spells').keys]).not.toContain(key);
  });

  it('replaces prepared spells of a bard of level 10 with spells of the other lists', () => {
    const key = of('bard', 'prepared-spells-1');
    const before = { [key]: picks(spell('healing-word')), [of('bard', 'prepared-spells-10')]: picks(spell('bless')) };
    const spells = levelUp({ classSlug: 'bard', level: 11, before }, 'spells');

    expect(spells.offer(key)).toMatchObject({ from: { tags: ['bard-cleric-druid-wizard', 'leveled'] } });
  });

  it('counts the swap of a feat over all its choices', () => {
    const feat = id('feat:magic-initiate-wizard');
    const origin = `${id('class:fighter')}#weapon-mastery-1`;
    const before: Choices = {
      [origin]: picks(id('weapon:longsword')),
      [`${feat}#cantrips`]: picks(spell('light'), spell('mage-hand')),
      [`${feat}#level-1-spell`]: picks(spell('shield')),
    };
    const run = (after: Choices) => {
      const host = testHost();
      const draft = { ...character('fighter', 2, { ...before, ...after }) };
      draft.entries = [{ id: id('class:fighter') }, { id: feat }];
      const request = {
        workflow: 'level-up',
        step: 'spells',
        character: draft,
        kept: { choices: before, entries: [] },
      };
      return {
        keys: (options(request, host).choices ?? []).map(({ key }) => key),
        issues: validateStep(request, host)
          .filter(({ choice }) => choice!.startsWith(`${feat}#`) && !choice!.endsWith('spellcasting-ability'))
          .map(({ code }) => code),
      };
    };

    expect(run({}).keys).toEqual(expect.arrayContaining([`${feat}#cantrips`, `${feat}#level-1-spell`]));
    expect(run({ [`${feat}#level-1-spell`]: picks(spell('sleep')) }).issues).toEqual([]);
    expect(
      run({
        [`${feat}#level-1-spell`]: picks(spell('sleep')),
        [`${feat}#cantrips`]: picks(spell('light'), spell('prestidigitation')),
      }).issues,
    ).toEqual(['too-many-changes']);
  });

  describe('with a rule that needs new picks', () => {
    const warden: Entry = {
      id: id('class:warden'),
      type: 'class',
      name: { en: 'Warden' },
      data: { hitDie: 8, choiceRules: [{ choice: 'arts-1', change: 'new-picks' }] },
      progression: {
        track: 'level',
        max: 20,
        steps: [
          {
            at: 1,
            choices: [
              { id: 'arts-1', type: 'pick', count: 1, list: 'arts', from: { types: ['feature'], tags: ['art'] } },
            ],
          },
          {
            at: 3,
            choices: [
              { id: 'arts-3', type: 'pick', count: 1, list: 'arts', from: { types: ['feature'], tags: ['art'] } },
            ],
          },
        ],
      },
    };
    const art = (slug: string): Entry => ({
      id: feature(slug),
      type: 'feature',
      name: { en: slug },
      tags: ['art'],
    });
    const extra = [warden, art('first-art'), art('second-art')];
    const key = of('warden', 'arts-1');
    const before = { [key]: picks(feature('first-art')) };

    it('offers the swap only at a level with new picks of the list', () => {
      const at = (level: number) => levelUp({ classSlug: 'warden', level, before }, 'features', undefined, extra).keys;

      expect(at(2)).not.toContain(key);
      expect(at(3)).toContain(key);
    });
  });

  it('locks the choices of one list by the rules of each', () => {
    const choice = (choiceId: string) => ({
      id: choiceId,
      type: 'pick' as const,
      count: 1,
      list: 'signs',
      from: { types: ['spell'], tags: ['level-1'] },
      grantAs: 'prepared',
    });
    const seer: Entry = {
      id: id('class:seer'),
      type: 'class',
      name: { en: 'Seer' },
      data: {
        hitDie: 8,
        choiceRules: [
          { choice: 'slow-sign', castingTime: 'Action', change: 'level' },
          { choice: 'quick-sign', castingTime: 'Bonus Action', change: 'level', changeCount: 2 },
        ],
      },
      progression: {
        track: 'level',
        max: 20,
        steps: [{ at: 1, choices: [choice('slow-sign'), choice('quick-sign')] }],
      },
    };
    const { offer, state } = levelUp({ classSlug: 'seer', level: 1, before: {} }, 'spells', undefined, [seer]);
    const signs = ['slow-sign', 'quick-sign'].map((sign) => of('seer', sign));

    expect(signs.map((key) => allowed(state(key).limits, spell('magic-missile')))).toEqual([Infinity, 0]);
    expect(signs.map((key) => allowed(state(key).limits, spell('healing-word')))).toEqual([0, Infinity]);
    expect(signs.map((key) => offer(key))).toMatchObject([
      { changes: [{ at: 'level-up', count: 1 }] },
      { changes: [{ at: 'level-up', count: 2 }] },
    ]);
  });

  describe('for a choice whose entry was gone in between', () => {
    const fifth = of('warlock', 'eldritch-invocations-5');
    const before = { ...warlock, [agonizing]: picks(spell('poison-spray')) };
    const run = (after: Choices, kept: Choices = before) =>
      levelUp({ classSlug: 'warlock', level: 5, before: kept, after: { ...before, ...after } }, 'spells');

    it('offers it as new and refuses the old selection', () => {
      const { keys, state, issues } = run({ [fifth]: picks(invocation('agonizing-blast')) });
      const locks = state(agonizing).limits!.filter(({ options }) => options.includes(spell('poison-spray')));

      expect(keys).toContain(agonizing);
      expect(issues).toContain(`${agonizing} not-allowed`);
      expect(locks).toEqual([expect.objectContaining({ sparesKept: false })]);
    });

    it('takes a pick that fits', () => {
      const chosen = { [fifth]: picks(invocation('agonizing-blast')), [agonizing]: picks(spell('chill-touch')) };

      expect(run(chosen).issues.filter((issue) => issue.startsWith(agonizing))).toEqual([]);
    });

    it('keeps it when its entry moves to another choice, and lets the new pick improve another cantrip', () => {
      const held = {
        ...before,
        [first]: picks(invocation('agonizing-blast')),
        [agonizing]: picks(spell('chill-touch')),
      };
      const moved = {
        [first]: picks(invocation('armor-of-shadows')),
        [fifth]: picks(invocation('agonizing-blast')),
        [agonizing]: picks(spell('chill-touch')),
      };

      const other = { ...moved, [agonizing]: picks(spell('eldritch-blast')) };

      expect(run(moved, held).keys).toContain(agonizing);
      for (const after of [moved, other]) {
        expect(run(after, held).issues.filter((issue) => issue.startsWith(agonizing))).toEqual([]);
      }
    });
  });

  describe('of invented classes', () => {
    const pick = (choiceId: string, more: Partial<Extract<Choice, { type: 'pick' }>> = {}): Choice => ({
      id: choiceId,
      type: 'pick',
      count: 1,
      from: { types: ['spell'], tags: ['level-1'] },
      grantAs: 'prepared',
      ...more,
    });
    const inventedClass = (choices: Choice[], choiceRules: object[]): Entry => ({
      id: id('class:seer'),
      type: 'class',
      name: { en: 'Seer' },
      data: { hitDie: 8, choiceRules },
      progression: { track: 'level', max: 20, steps: [{ at: 1, choices }] },
    });
    const seer = (choiceId: string) => of('seer', choiceId);
    const run = (step: 'features' | 'spells', before: Choices, after: Choices, extra: Entry[]) =>
      levelUp({ classSlug: 'seer', level: 2, before, after: { ...before, ...after } }, step, undefined, extra);

    it('counts a feature over both steps and names a choice of the open one', () => {
      const omen: Entry = {
        id: feature('omen'),
        type: 'feature',
        name: { en: 'Omen' },
        data: { choiceRules: ['sign', 'song'].map((choice) => ({ choice, change: 'level' })) },
        choices: [
          pick('sign', { grantAs: undefined, from: { types: ['feature'], tags: ['metamagic'] } }),
          pick('song'),
        ],
      };
      const owner: Entry = { ...inventedClass([], []), grants: [{ type: 'entry', entry: omen.id }] };
      const [sign, song] = ['sign', 'song'].map((choice) => `${omen.id}#${choice}`) as [string, string];
      const before = { [sign]: picks(feature('sorcerer-careful-spell')), [song]: picks(spell('bane')) };
      const swappedSign = { [sign]: picks(feature('sorcerer-distant-spell')) };
      const both = { ...swappedSign, [song]: picks(spell('bless')) };

      expect(run('features', before, swappedSign, [owner, omen]).issues).toEqual([]);
      expect(run('spells', before, swappedSign, [owner, omen]).issues).toEqual([]);
      expect(run('features', before, both, [owner, omen]).issues).toEqual([`${sign} too-many-changes`]);
      expect(run('spells', before, both, [owner, omen]).issues).toEqual([`${song} too-many-changes`]);
    });

    it('offers the choice of a feature again that a replaced option brings', () => {
      const [calm, wild] = ['calm', 'wild'].map((slug): Entry => ({
        id: feature(slug),
        type: 'feature',
        name: { en: slug },
        choices: [pick('gift')],
      })) as [Entry, Entry];
      const path: Choice = {
        id: 'path',
        type: 'pick',
        count: 1,
        options: [calm, wild].map(({ id: entry, name }) => ({
          id: name.en!,
          label: name,
          grants: [{ type: 'entry', entry }],
        })),
      };
      const extra = [inventedClass([path], [{ choice: 'path', change: 'level' }]), calm, wild];
      const [ofCalm, ofWild] = [calm, wild].map((found) => `${found.id}#gift`) as [string, string];
      const before = {
        [seer('path')]: { options: ['calm'] },
        [ofCalm]: picks(spell('bane')),
        [ofWild]: picks(spell('bless')),
      };

      expect(run('spells', before, {}, extra).keys).toEqual([]);
      expect(run('spells', before, { [seer('path')]: { options: ['wild'] } }, extra).keys).toEqual([ofWild]);
    });

    it('counts the spells of a class without a list together, apart from its cantrips', () => {
      const cantrip = { grantAs: 'cantrip', from: { types: ['spell'], tags: ['cantrip'] } };
      const choices = [pick('spells-1'), pick('spells-2'), pick('tricks', cantrip)];
      const extra = [
        inventedClass(
          choices,
          choices.map(({ id: choice }) => ({ choice, change: 'level' })),
        ),
      ];
      const before = {
        [seer('spells-1')]: picks(spell('bane')),
        [seer('spells-2')]: picks(spell('bless')),
        [seer('tricks')]: picks(spell('light')),
      };
      const one = { [seer('spells-1')]: picks(spell('sleep')), [seer('tricks')]: picks(spell('mage-hand')) };
      const swapped = run('spells', before, one, extra);

      expect(swapped.issues).toEqual([]);
      expect(allowed(swapped.state(seer('spells-2')).limits, spell('shield'))).toBe(0);
      expect(swapped.state(seer('spells-2')).description).toContain('for the same kind of spell');
      expect(run('spells', before, { ...one, [seer('spells-2')]: picks(spell('shield')) }, extra).issues).toEqual([
        `${seer('spells-2')} too-many-changes`,
      ]);
    });

    it('names the pack entry that a second choice of a list picks', () => {
      const packSpell = (slug: string): Entry => ({
        id: spell(slug),
        type: 'spell',
        name: { en: slug },
        tags: ['level-1'],
      });
      const choices = ['spells-1', 'spells-2'].map((choice) => pick(choice, { list: 'signs' }));
      const extra = [
        inventedClass(
          choices,
          choices.map(({ id: choice }) => ({ choice, change: 'level' })),
        ),
        packSpell('first-omen'),
        packSpell('second-omen'),
      ];
      const before = { [seer('spells-1')]: picks(spell('bane')), [seer('spells-2')]: picks(spell('bless')) };
      const after = {
        [seer('spells-1')]: picks(spell('first-omen')),
        [seer('spells-2')]: picks(spell('second-omen')),
      };
      const { state } = run('spells', before, after, extra);

      expect(allowed(state(seer('spells-1')).limits, spell('first-omen'))).toBe(0);
      expect(allowed(state(seer('spells-2')).limits, spell('second-omen'))).toBe(0);
    });

    it('offers a choice of a list that picks from the spellbook only what is in it', () => {
      const choices = [
        pick('book', { grantAs: 'spellbook' }),
        pick('any', { list: 'signs' }),
        pick('noted', { list: 'signs' }),
      ];
      const rules = [
        { choice: 'any', change: 'level' },
        { choice: 'noted', fromRole: 'spellbook', change: 'level' },
      ];
      const before = {
        [seer('book')]: picks(spell('shield')),
        [seer('any')]: picks(spell('bane')),
        [seer('noted')]: picks(spell('shield')),
      };
      const { offer, issues } = run('spells', before, { [seer('noted')]: picks(spell('bless')) }, [
        inventedClass(choices, rules),
      ]);

      expect(offer(seer('noted'))).toMatchObject({ from: { ids: [spell('shield')] } });
      expect(issues).toEqual([`${seer('noted')} not-allowed`]);
    });
  });

  it.each(swappingClasses)('refuses in options what validateStep refuses, for a %s of the SRD', (classSlug) => {
    const host = testHost();
    const classId = id(`class:${classSlug}`);
    const subclassId = ofType(packEntries, 'subclass').find((found) => classOf(found) === classId)!.id;
    const { playLevels } = createAutoPlayer(packEntries, host);
    const differing: string[] = [];
    const count = { accepted: 0, refused: 0 };
    let before: CharacterDraft | undefined;
    for (const { draft, finished } of playLevels({ classId, subclassId, backgroundId: sage, speciesId: human })) {
      for (const step of before && comparedLevels.includes(draft.level!) ? (['features', 'spells'] as const) : []) {
        const start = levelUpRequest(draft, before!, step);
        const every = [...swapsOf(start, options(start, host), packEntries)];
        const swaps = every.filter((_, index) => index % Math.ceil(every.length / 16) === 0);
        for (const [index, { key, ids }] of swaps.entries()) {
          const other = swaps[index - 1];
          const both = other?.key === key ? [other.ids.at(-1)!, ...ids.slice(1)] : ids;
          for (const chosen of [
            { [key]: picks(...ids) },
            { ...(other ? { [other.key]: picks(...other.ids) } : {}), [key]: picks(...both) },
          ]) {
            const swapped = { ...draft, choices: { ...draft.choices, ...chosen } };
            const request = levelUpRequest(swapped, before!, step);
            const keys = Object.keys(chosen);
            const isRefused = keys.some((changed) => isRefusedByLimits(request, changed, host));
            const issues = keys.flatMap((changed) => issuesAt(request, changed, host));
            if (isRefused !== issues.length > 0) {
              differing.push(`${draft.level} ${JSON.stringify(chosen)} ${issues.join()}`);
            }
            count[isRefused ? 'refused' : 'accepted'] += 1;
          }
        }
      }
      before = finished;
    }

    expect(differing).toEqual([]);
    expect(count.accepted).toBeGreaterThan(0);
    expect(count.refused).toBeGreaterThan(0);
  });
});

describe('the picks that a migration notes', () => {
  const mastery = `${feature('wizard-spell-mastery')}#level-1-spell`;
  const book = of('wizard', 'spellbook-1');
  const draft = (picked: string): CharacterDraft =>
    wizard({
      level: 18,
      choices: {
        [book]: picks(spell('shield'), spell('feather-fall'), spell('identify')),
        [mastery]: picks(spell(picked)),
      },
    });

  it('are not needed for a finished character without an open option', () => {
    expect(validateChoices(draft('shield'), testHost()).filter(({ choice }) => choice === mastery)).toEqual([]);
  });

  it('are spared only while the character still has them', () => {
    const issues = (kept: string) =>
      validateStep(
        {
          workflow: 'change-choices',
          step: 'spells',
          character: { ...draft('shield'), data: { keptPicks: { [mastery]: [spell('shield')] } } },
          kept: { choices: { [mastery]: picks(spell(kept)) }, entries: [] },
        },
        testHost(),
      ).filter(({ choice }) => choice === mastery);

    expect(issues('shield')).toEqual([]);
    expect(issues('sleep')).not.toEqual([]);
  });
});

describe('an SRD entry that a content pack replaces', () => {
  const bear = packEntries.find((entry) => entry.id === id('monster:brown-bear'))!;
  const forms = `${feature('druid-wild-shape')}#known-forms`;

  it.each([
    ['1/4', 0.25, []],
    ['1', 1, ['not-allowed']],
  ])('has the facts of the pack in options and validateStep once it is picked, at CR %s', (_, cr, expected) => {
    const host = testHost({ extra: [{ ...bear, data: { ...(bear.data as object), cr } }] });
    const request = {
      workflow: 'change-choices',
      step: 'class',
      character: character('druid', 2, { [forms]: picks(bear.id) }),
    };
    const codes = issuesAt(request, forms, host).filter((code) => code === 'not-allowed');

    expect(codes).toEqual(expected);
    expect(isRefusedByLimits(request, forms, host)).toBe(expected.length > 0);
  });
});
