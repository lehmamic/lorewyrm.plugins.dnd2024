import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { loadPlugin } from '../tools/release/plugin-checks.ts';

import { actionsOf } from './action-rules';
import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { fighter, testHost } from './test/characters';
import { pack, packEntries } from './test/pack';

const highest = JSON.parse(
  readFileSync(`${import.meta.dirname}/test/level-20-characters.snap.json`, 'utf8'),
) as CharacterDraft[];

const text = (en: string) => ({ en, de: `${en} (de)` });

function invented(slug: string, data: Entry['data'], rest: Partial<Entry> = {}): Entry {
  return { id: `dnd-2024:feature:${slug}`, type: 'feature', name: text(slug), data, ...rest };
}

function derived(draft: CharacterDraft, extra: Entry[] = []) {
  const host = testHost({ extra });
  const stats = deriveStats(draft, host);
  const actions = stats.actions!;
  return {
    stats,
    actions,
    rolls: describeRolls({ character: draft }, host),
    action: (id: string) => actions.find((found) => found.id === id),
  };
}

function withEntries(character: Armored, extra: Entry[]) {
  const draft = armored(character);
  return derived({ ...draft, entries: [...draft.entries, ...extra.map(({ id }) => ({ id }))] }, extra);
}

const breathe = invented('glass-breath', {
  actions: [{ id: 'glass-breath', group: 'action', text: text('Breathe.'), resource: 'glass' }],
  uses: [{ resource: 'glass', max: { kind: 'value', value: 'proficiencyBonus' }, recharge: 'long-rest' }],
});

describe('actions of an entry', () => {
  it('has a label, a group, a text in both languages, and uses', () => {
    const { action, stats } = withEntries({ classId: 'fighter', level: 5 }, [breathe]);

    expect(action('glass-breath')).toEqual({
      id: 'glass-breath',
      label: text('glass-breath'),
      group: 'action',
      description: text('Breathe.'),
      resource: 'glass',
      entry: breathe.id,
    });
    expect(stats.resources!.glass).toEqual({ max: 3, recharge: 'long-rest' });
  });

  it.each([
    { max: { kind: 'fixed', amount: 2 }, level: 1, expected: 2 },
    { max: { kind: 'value', value: 'level', times: 5 }, level: 3, expected: 15 },
    { max: { kind: 'value', value: 'chaModifier', min: 1 }, level: 1, expected: 1 },
    {
      max: {
        kind: 'steps',
        steps: [
          { at: 2, amount: 1 },
          { at: 6, amount: 3 },
        ],
      },
      level: 6,
      expected: 3,
    },
    { max: { kind: 'steps', steps: [{ at: 2, amount: 1 }] }, level: 1, expected: undefined },
  ])('counts $max.kind uses at level $level', ({ max, level, expected }) => {
    const entry = invented('glass-uses', {
      actions: [{ id: 'use', text: text('Use.'), resource: 'glass' }],
      uses: [{ resource: 'glass', max, recharge: 'long-rest' }],
    });

    const { stats, action } = withEntries({ classId: 'fighter', level, abilities: { cha: 8 } }, [entry]);

    expect(stats.resources!.glass?.max).toBe(expected);
    expect(action('glass-uses-use')!.resource).toBe(expected === undefined ? undefined : 'glass');
  });

  it('takes the higher maximum of a shared resource, and the Short Rest when both are equal', () => {
    const uses = (slug: string, amount: number, recharge: string) =>
      invented(slug, { uses: [{ resource: 'glass', max: { kind: 'fixed', amount }, recharge }] });

    const equal = withEntries({ classId: 'fighter' }, [uses('a', 2, 'long-rest'), uses('b', 2, 'short-rest')]);
    const higher = withEntries({ classId: 'fighter' }, [uses('a', 3, 'long-rest'), uses('b', 2, 'short-rest')]);

    expect(equal.stats.resources!.glass).toEqual({ max: 2, recharge: 'short-rest' });
    expect(higher.stats.resources!.glass).toEqual({ max: 3, recharge: 'long-rest' });
  });

  it('shows only the chosen option, and nothing before its level', () => {
    const entry = invented(
      'glass-gift',
      {
        actions: [
          { id: 'left', text: text('Left.'), option: { choice: 'gift', option: 'left' } },
          { id: 'right', text: text('Right.'), option: { choice: 'gift', option: 'right' } },
          { id: 'later', text: text('Later.'), from: 5 },
        ],
      },
      { choices: [{ id: 'gift', type: 'pick', count: 1, options: [{ id: 'left' }, { id: 'right' }] }] },
    );
    const ids = (level: number) =>
      withEntries({ classId: 'fighter', level, choices: { [`${entry.id}#gift`]: { options: ['right'] } } }, [entry])
        .actions.map(({ id }) => id)
        .filter((id) => id.startsWith('glass-gift'));

    expect(ids(1)).toEqual(['glass-gift-right']);
    expect(ids(5)).toEqual(['glass-gift-right', 'glass-gift-later']);
  });

  it('says why an action without a roll is not available', () => {
    const entry = invented('glass-fury', {
      actions: [{ id: 'glass-fury', group: 'bonus-action', text: text('Rage.') }],
      armorRules: [{ kind: 'feature', while: { armor: ['none', 'light', 'medium'] } }],
    });

    expect(withEntries({ classId: 'fighter' }, [entry]).action('glass-fury')!.properties).toBeUndefined();
    expect(withEntries({ classId: 'fighter', wear: ['plate'] }, [entry]).action('glass-fury')!.properties).toEqual({
      en: 'Not available: only without heavy armor',
      de: 'Nicht verfügbar: nur ohne schwere Rüstung',
    });
  });

  it('keeps the unavailable bonus strike in the list with the reason on its roll', () => {
    const kicks = invented('glass-kicks', {
      actions: [{ id: 'bonus-unarmed-strike', group: 'bonus-action', strike: 'attack', text: text('Kick.') }],
      armorRules: [{ kind: 'feature', while: { armor: ['none'], shield: false } }],
    });

    const { action, rolls } = withEntries({ classId: 'fighter', wear: ['shield'] }, [kicks]);

    expect(action('glass-kicks-bonus-unarmed-strike')).toMatchObject({ rolls: ['bonus-unarmed-strike'] });
    expect(action('glass-kicks-bonus-unarmed-strike')!.properties).toBeUndefined();
    expect(rolls.find(({ id }) => id === 'bonus-unarmed-strike')!.circumstance).toMatchObject({ tone: 'impossible' });
  });

  it('says it on the action itself when another entry makes the bonus strike available', () => {
    const strike = { id: 'strike', group: 'bonus-action', strike: 'attack', text: text('Strike.') };
    const bare = invented('glass-kicks', {
      actions: [strike],
      armorRules: [{ kind: 'feature', while: { armor: ['none'], shield: false } }],
    });
    const shieldless = invented('glass-elbows', {
      actions: [strike],
      armorRules: [{ kind: 'feature', while: { shield: false } }],
    });
    const wearing = (wear: string[]) => {
      const { action, rolls } = withEntries({ classId: 'fighter', wear }, [bare, shieldless]);
      return {
        kicks: action('glass-kicks-strike')!.properties?.en,
        elbows: action('glass-elbows-strike')!.properties?.en,
        tone: rolls.find(({ id }) => id === 'bonus-unarmed-strike')!.circumstance?.tone,
      };
    };

    expect(wearing([])).toEqual({});
    expect(wearing(['leather'])).toEqual({ kicks: 'Not available: only without armor and shield' });
    expect(wearing(['leather', 'shield'])).toEqual({ tone: 'impossible' });
  });

  it('says it on the second action of an entry when the first makes the bonus strike available', () => {
    const entry = invented('glass-kicks', {
      actions: [
        { id: 'any', strike: 'attack', text: text('Kick.'), anyArmor: true },
        { id: 'bare', strike: 'attack', text: text('Kick.') },
      ],
      armorRules: [{ kind: 'feature', while: { armor: ['none'] } }],
    });

    const { action, rolls } = withEntries({ classId: 'fighter', wear: ['leather'] }, [entry]);

    expect(action('glass-kicks-any')!.properties).toBeUndefined();
    expect(action('glass-kicks-bare')).toMatchObject({
      rolls: ['bonus-unarmed-strike'],
      properties: { en: 'Not available: only without armor', de: 'Nicht verfügbar: nur ohne Rüstung' },
    });
    expect(rolls.find(({ id }) => id === 'bonus-unarmed-strike')!.circumstance).toBeUndefined();
  });

  it.each([
    { first: 'an action for any armor', anyArmor: [true, false], tones: [undefined, undefined] },
    { first: 'an action that needs the armor rule', anyArmor: [false, true], tones: ['impossible', 'impossible'] },
  ])('marks the rolls of an entry like its first action, here $first', ({ anyArmor, tones }) => {
    const entry = invented(
      'glass-burst',
      {
        actions: anyArmor.map((any, index) => ({
          id: `burst-${index}`,
          text: text('Burst.'),
          ...(index === 0 ? { strike: 'attack' } : {}),
          ...(any ? { anyArmor: true } : {}),
        })),
        armorRules: [{ kind: 'feature', while: { armor: ['none'] } }],
      },
      { rolls: [{ id: 'attack', type: 'attack', stat: 'str' }] },
    );

    const { action, rolls } = withEntries({ classId: 'fighter', wear: ['leather'] }, [entry]);
    const shown = action('glass-burst-burst-0')!.rolls!;

    expect(shown).toEqual(['bonus-unarmed-strike', 'glass-burst-attack']);
    expect(shown.map((id) => rolls.find((roll) => roll.id === id)!.circumstance?.tone)).toEqual(tones);
  });

  it('points at the plain strike when the entry has no rule about armor', () => {
    const flurry = invented('glass-flurry', {
      actions: [{ id: 'glass-flurry', group: 'bonus-action', strike: 'attack', text: text('Flurry.') }],
    });

    const { action, rolls } = withEntries({ classId: 'fighter' }, [flurry]);

    expect(action('glass-flurry')!.rolls).toEqual(['unarmed-strike']);
    expect(rolls.map(({ id }) => id)).not.toContain('bonus-unarmed-strike');
  });

  it('drops what it cannot read, without an error', () => {
    const entry = invented('glass-broken', {
      actions: [
        { id: 'no-text' },
        { id: 'bad-group', group: 'free', text: text('x') },
        'nothing',
        { id: 'good', text: text('y') },
      ],
      uses: [{ resource: 'glass', max: { kind: 'many' }, recharge: 'long-rest' }, null],
    });

    expect(actionsOf(entry)).toEqual({
      actions: [{ id: 'good', text: text('y') }],
      uses: [],
      recovers: [],
      ownUses: [],
      chosen: [],
    });
  });

  it.each([
    { resource: 'glass.shards2', isRead: true },
    { resource: 'g'.repeat(64), isRead: true },
    { resource: 'g'.repeat(65), isRead: false },
    { resource: 'glass-shards', isRead: false },
    { resource: 'Glass', isRead: false },
    { resource: 'glass.', isRead: false },
    { resource: 'glass\n', isRead: false },
  ])('reads the resource $resource only when the app allows it as a key: $isRead', ({ resource, isRead }) => {
    const action = { id: 'use', text: text('Use.'), resource };
    const uses = { resource, max: { kind: 'fixed', amount: 1 }, recharge: 'long-rest' };

    expect(actionsOf(invented('glass-key', { actions: [action], uses: [uses] }))).toEqual({
      actions: isRead ? [action] : [],
      uses: isRead ? [uses] : [],
      recovers: [],
      ownUses: [],
      chosen: [],
    });
  });

  it('prefers the data of an entry over the table, each on its own', () => {
    const own = invented('glass-own', { actions: [], uses: [], recovers: [] });

    expect(actionsOf(own)).toEqual({ actions: [], uses: [], recovers: [], ownUses: [], chosen: [] });
  });
});

describe('weapons and spells', () => {
  it('are actions with their rolls, a spell in the group of its casting time', () => {
    const { actions } = derived({
      ...armored({ classId: 'wizard', weapons: ['dagger'] }),
      entries: [
        { id: 'dnd-2024:class:wizard' },
        { id: 'dnd-2024:weapon:dagger', as: 'equipped' },
        { id: 'dnd-2024:spell:fire-bolt' },
      ],
    });

    expect(actions.slice(0, 2)).toEqual([
      expect.objectContaining({ id: 'dagger', group: 'action', rolls: ['dagger-attack'] }),
      expect.objectContaining({ id: 'unarmed-strike-strike', rolls: ['unarmed-strike', 'unarmed-strike-save'] }),
    ]);
    expect(actions.find(({ id }) => id === 'fire-bolt')).toMatchObject({
      group: 'action',
      rolls: ['fire-bolt-attack'],
      entry: 'dnd-2024:spell:fire-bolt',
    });
  });

  it('leaves out a spell with rolls that is only in the spellbook, but keeps its rolls', () => {
    const spells = (...slugs: string[]) => ({ entries: slugs.map((slug) => `dnd-2024:spell:${slug}`) });
    const { action, rolls } = derived(
      armored({
        classId: 'wizard',
        level: 9,
        choices: {
          'dnd-2024:class:wizard#spellbook-1': spells('chromatic-orb', 'burning-hands', 'magic-missile'),
          'dnd-2024:class:wizard#spellbook-9': spells('contact-other-plane', 'cone-of-cold'),
          'dnd-2024:class:wizard#prepared-spells-1': spells('burning-hands', 'cone-of-cold'),
        },
      }),
    );
    const rowed = ['chromatic-orb', 'burning-hands', 'contact-other-plane', 'cone-of-cold'].filter(action);

    expect(rowed).toEqual(['burning-hands', 'cone-of-cold']);
    expect(rolls.filter(({ entry }) => entry === 'dnd-2024:spell:contact-other-plane').map(({ type }) => type)).toEqual([
      'save',
      'damage',
    ]);
  });

  it('puts an entry with rolls and no action rule under Other', () => {
    const entry = invented('glass-spark', undefined, {
      rolls: [{ id: 'attack', type: 'attack', stat: 'str' }],
    });

    expect(withEntries({ classId: 'fighter' }, [entry]).action('glass-spark')).toEqual({
      id: 'glass-spark',
      label: text('glass-spark'),
      rolls: ['glass-spark-attack'],
      entry: entry.id,
    });
  });

  it.each(['magic-item', 'armor'])('leaves out a carried item of the type %s until it is equipped', (type) => {
    const lens: Entry = {
      id: `dnd-2024:${type}:glass-lens`,
      type,
      name: text('Glass Lens'),
      rolls: [{ id: 'burn', type: 'damage', dice: '2d6', damageType: 'fire' }],
    };
    const having = (equipped: boolean) => {
      const draft = armored({ classId: 'fighter' });
      const entries = [...draft.entries, { id: lens.id, ...(equipped ? { as: 'equipped' } : {}) }];
      return derived({ ...draft, entries }, [lens]);
    };

    expect(having(false).action('glass-lens')).toBeUndefined();
    expect(having(false).rolls.map(({ id }) => id)).toContain('glass-lens-burn');
    expect(having(true).action('glass-lens')!.rolls).toEqual(['glass-lens-burn']);
  });
});

describe('the limit of 100 actions', () => {
  it('leaves out spells first, from the highest level down', () => {
    const spells: Entry[] = Array.from({ length: 120 }, (_, index) => ({
      id: `dnd-2024:spell:glass-${index}`,
      type: 'spell',
      name: text(`Glass ${index}`),
      data: { level: index % 6, castingTime: 'Action' },
      rolls: [{ id: 'attack', type: 'attack', stat: 'spellAttack' }],
    }));

    const { actions } = withEntries({ classId: 'wizard' }, spells);
    const kept = actions.filter(({ id }) => id.startsWith('glass-'));
    const levels = kept.map(({ id }) => Number(id.slice('glass-'.length)) % 6);

    expect(actions).toHaveLength(100);
    expect(actions.map(({ id }) => id)).toContain('unarmed-strike-strike');
    expect(levels.filter((level) => level === 0)).toHaveLength(20);
    expect(levels.filter((level) => level === 5).length).toBeLessThan(20);
  });
});

function ofCharacter(classId: string, speciesId = 'human', level = 1, rest: Partial<CharacterDraft> = {}) {
  return derived({
    ...armored({ classId, level }),
    entries: [{ id: `dnd-2024:class:${classId}` }, { id: `dnd-2024:species:${speciesId}` }],
    ...rest,
  });
}

describe('the actions of the SRD', () => {
  it('has the twelve actions, the Opportunity Attack, and the extra attack of a light weapon', () => {
    const general = (weapons: string[]) =>
      derived(armored({ classId: 'fighter', weapons }))
        .actions.filter(({ entry }) => entry!.startsWith('dnd-2024:rule:'))
        .map(({ entry, group }) => `${entry!.split(':')[2]} ${group}`);
    const inAction = 'attack dash disengage dodge help hide influence magic ready search study utilize';

    const without = general(['greatsword']);

    const rest = without.filter((found) => !found.startsWith('unarmed-strike')).sort();

    expect(rest).toEqual(
      [...inAction.split(' ').map((slug) => `${slug} action`), 'opportunity-attacks reaction'].sort(),
    );
    expect(without.filter((found) => found.startsWith('unarmed-strike'))).toEqual(['unarmed-strike action']);
    expect(general(['dagger'])).toContain('attack bonus-action');
  });

  it('gives the bonus strike to the monk and to no other class', () => {
    const having = slugsOf('class').filter((classId) =>
      ofCharacter(classId.split(':')[2]!, 'human', 20).rolls.some(({ id }) => id === 'bonus-unarmed-strike'),
    );

    expect(having).toEqual(['dnd-2024:class:monk']);
  });

  const partly = [
    { rest: 'short-rest', amount: 1 },
    { rest: 'long-rest', amount: 'all' },
  ];

  it.each([
    { classId: 'fighter', species: 'human', level: 1, resource: 'secondWind', max: 2, recharges: partly },
    { classId: 'barbarian', species: 'human', level: 1, resource: 'rage', max: 2, recharges: partly },
    { classId: 'cleric', species: 'human', level: 2, resource: 'channelDivinity', max: 2, recharges: partly },
    { classId: 'bard', species: 'human', level: 1, resource: 'bardicInspiration', max: 1, recharge: 'long-rest' },
    { classId: 'bard', species: 'human', level: 5, resource: 'bardicInspiration', max: 1, recharge: 'short-rest' },
    { classId: 'paladin', species: 'human', level: 3, resource: 'layOnHands', max: 15, recharge: 'long-rest' },
    { classId: 'fighter', species: 'dragonborn', level: 5, resource: 'breathWeapon', max: 3, recharge: 'long-rest' },
    { classId: 'fighter', species: 'dwarf', level: 9, resource: 'stonecunning', max: 4, recharge: 'long-rest' },
    { classId: 'fighter', species: 'orc', level: 1, resource: 'adrenalineRush', max: 2, recharge: 'short-rest' },
  ])('gives a $species $classId of level $level $max uses of $resource', (row) => {
    const { stats, actions } = ofCharacter(row.classId, row.species, row.level);

    const rests = row.recharges ? { recharges: row.recharges } : { recharge: row.recharge };

    const { note: _, ...uses } = stats.resources![row.resource]!;
    expect(uses).toEqual({ max: row.max, ...rests });
    expect(actions.some(({ resource }) => resource === row.resource)).toBe(true);
  });

  it('shows only the chosen benefit of the Goliath', () => {
    const choices = { 'dnd-2024:species:goliath#giant-ancestry': { options: ['fires-burn'] } };
    const ofSpecies = ofCharacter('fighter', 'goliath', 1, { choices }).actions.filter(
      ({ entry }) => entry === 'dnd-2024:feature:goliath-giant-ancestry',
    );

    expect(ofSpecies.map(({ id }) => id)).toEqual(['goliath-fires-burn']);
  });

  it.each([
    { lineage: 'forest-gnome', uses: { max: 2, recharge: 'long-rest' } },
    { lineage: 'rock-gnome', uses: undefined },
  ])('counts Speak with Animals for a $lineage only when it has it', ({ lineage, uses }) => {
    const choices = { 'dnd-2024:species:gnome#lineage': { options: [lineage] } };

    const { stats } = ofCharacter('fighter', 'gnome', 1, { choices });

    expect(stats.resources!.forestGnomeSpeakWithAnimals).toEqual(uses);
  });

  it('lets a barbarian in heavy armor regain Rage at Initiative, but not enter it', () => {
    const { action } = derived(armored({ classId: 'barbarian', level: 15, wear: ['plate'] }));

    expect(action('barbarian-persistent-rage-regain-rage')!.properties).toBeUndefined();
    expect(action('barbarian-rage-rage')!.properties).toEqual({
      en: 'Not available: only without heavy armor',
      de: 'Nicht verfügbar: nur ohne schwere Rüstung',
    });
  });

  it('has no flight of the Dragonborn before level 5', () => {
    const flight = (level: number) =>
      ofCharacter('fighter', 'dragonborn', level).action('dragonborn-draconic-flight') !== undefined;

    expect([flight(4), flight(5)]).toEqual([false, true]);
  });

  it('keeps them when a book brings the entry without data and grants', () => {
    const table = Object.keys(JSON.parse(readFileSync(`${import.meta.dirname}/../action-rules.json`, 'utf8')));
    const lost = table.filter((id) => {
      const { data: _, grants: __, ...bare } = packEntries.find((entry) => entry.id === id)!;
      return (
        JSON.stringify(actionsOf(bare as Entry)) !== JSON.stringify(actionsOf(packEntries.find((e) => e.id === id)!))
      );
    });

    expect(table.length).toBeGreaterThan(0);
    expect(lost).toEqual([]);
  });

  it('takes the actions that a pack writes for an entry of the SRD', () => {
    const entry = packEntries.find(({ id }) => id === 'dnd-2024:species:orc')!;
    const own = [{ id: 'glass', text: text('Glass.') }];

    expect(actionsOf({ ...entry, data: { ...entry.data, actions: own } }).actions).toEqual(own);
    expect(actionsOf({ ...entry, data: { ...entry.data, actions: own } }).uses).toEqual(actionsOf(entry).uses);
  });

  it('does not read the actions of a stat block', () => {
    const monster = packEntries.find(({ type, data }) => type === 'monster' && data?.actions)!;

    expect(actionsOf(monster)).toEqual({ actions: [], uses: [], recovers: [], ownUses: [], chosen: [] });
  });
});

const groups = new Set((pack.sheet as { actionGroups?: { id: string }[] }).actionGroups?.map(({ id }) => id));
const entryIds = new Set(packEntries.map(({ id }) => id));
const slugsOf = (type: string) => packEntries.filter((entry) => entry.type === type).map(({ id }) => id);

const { snapshots, checkMigrations } = loadPlugin(`${import.meta.dirname}/..`);
const released = checkMigrations(snapshots).migrated.map(
  ({ migrated }) => migrated as CharacterDraft,
);
const characters: CharacterDraft[] = [
  ...released,
  ...highest,
  ...slugsOf('class').flatMap((classId) =>
    slugsOf('species').map((speciesId) => fighter({ entries: [{ id: classId }, { id: speciesId }] })),
  ),
];

describe('the actions of every SRD character', () => {
  it('are at most 100, have their own ids, and name only what exists', () => {
    expect(released).toHaveLength(snapshots.length);
    const problems = characters.flatMap((character) => {
      const { actions, rolls, stats } = derived(character);
      const rollIds = new Set(rolls.map(({ id }) => id));
      const ids = actions.map(({ id }) => id);
      return [
        ...(actions.length > 100 ? [`${actions.length} actions`] : []),
        ...ids.filter((id, index) => ids.indexOf(id) !== index),
        ...actions.flatMap((action) => [
          ...(action.rolls ?? []).filter((id) => !rollIds.has(id)),
          ...(action.resource && !stats.resources![action.resource] ? [action.resource] : []),
          ...(action.group && !groups.has(action.group) ? [action.group] : []),
          ...(action.entry && !entryIds.has(action.entry) ? [action.entry] : []),
        ]),
      ];
    });

    expect([...new Set(problems)]).toEqual([]);
  }, 30_000);
});

const label = (en: string, de: string) => ({ en, de });

describe('the general actions', () => {
  it('are marked as general when they have no roll, and nothing else is', () => {
    const draft = armored({ classId: 'fighter', level: 5, weapons: ['dagger'] });
    const { actions } = derived({ ...draft, entries: [...draft.entries, { id: 'dnd-2024:spell:fire-bolt' }] });
    const general = actions.filter((action) => action.general).map((action) => action.label.en);

    expect(general.sort()).toEqual(
      [
        ...['Attack', 'Dash', 'Disengage', 'Dodge', 'Help', 'Hide', 'Influence', 'Magic', 'Ready', 'Search'],
        ...['Study', 'Utilize', 'Opportunity Attack', 'Extra Attack (Light)'],
      ].sort(),
    );
    expect(actions.filter((action) => action.general).every((action) => !action.rolls)).toBe(true);
  });
});

describe('the Unarmed Strike', () => {
  it('is one action with the attack and the save, and explains Grapple and Shove', () => {
    const { actions, rolls } = derived(armored({ classId: 'fighter' }));
    const strikes = actions.filter(({ entry }) => entry === 'dnd-2024:rule:unarmed-strike');

    expect(actions[0]).toBe(strikes[0]);
    expect(strikes).toHaveLength(1);
    expect(strikes[0]).toMatchObject({
      group: 'action',
      range: label('5 ft.', '5 Fuß'),
      rolls: ['unarmed-strike', 'unarmed-strike-save'],
      marks: [
        { label: label('Grapple', 'Packen'), description: { en: expect.stringContaining('Grappled') } },
        { label: label('Shove', 'Stoßen'), description: { en: expect.stringContaining('Prone') } },
      ],
    });
    expect(strikes[0]!.general).toBeUndefined();
    expect(rolls.find(({ id }) => id === 'unarmed-strike-save')!.label).toBe('Grapple or Shove');
  });

  it('stands after the weapons', () => {
    const { actions } = derived(armored({ classId: 'fighter', weapons: ['mace'] }));

    expect(actions.slice(0, 2).map(({ id }) => id)).toEqual(['mace', 'unarmed-strike-strike']);
  });

  it.each([
    { wear: [], isUnavailable: false },
    { wear: ['leather'], isUnavailable: true },
  ])('keeps the strike of the monk in its group and gives it a range, wearing $wear', ({ wear, isUnavailable }) => {
    const { actions, rolls } = derived(armored({ classId: 'monk', wear }));
    const strike = actions.find(({ rolls }) => rolls?.includes('bonus-unarmed-strike'))!;

    expect(strike).toMatchObject({ group: 'bonus-action', range: label('5 ft.', '5 Fuß') });
    expect(strike.general).toBeUndefined();
    const { circumstance } = rolls.find(({ id }) => id === 'bonus-unarmed-strike')!;
    expect(circumstance?.tone).toBe(isUnavailable ? 'impossible' : undefined);
  });

  it('lists a part on its own when the action it names is missing', () => {
    const entry = invented('glass-trip', {
      actions: [{ id: 'trip', partOf: 'gone', strike: 'save', text: text('Trip.') }],
    });

    const { action } = withEntries({ classId: 'fighter' }, [entry]);

    expect(action('glass-trip-trip')).toMatchObject({ rolls: ['unarmed-strike-save'], range: label('5 ft.', '5 Fuß') });
  });

  it('takes at most twenty marks and no mark twice', () => {
    const parts = Array.from({ length: 22 }, (_, index) => ({
      id: `part-${index}`,
      partOf: 'main',
      label: text(`Part ${Math.max(0, index - 1)}`),
      strike: 'save',
      text: text('Part.'),
    }));
    const entry = invented('glass-many', { actions: [{ id: 'main', text: text('Main.') }, ...parts] });

    const { actions, action } = withEntries({ classId: 'fighter' }, [entry]);

    expect(actions.filter((found) => found.entry === entry.id)).toHaveLength(1);
    expect(action('glass-many-main')!.rolls).toEqual(['unarmed-strike-save']);
    expect(action('glass-many-main')!.marks!.map((mark) => mark.label.en)).toEqual(
      Array.from({ length: 20 }, (_, index) => `Part ${index}`),
    );
  });
});

describe('the action of a weapon', () => {
  const carrying = (weapon: string, mastered: boolean, extra: Entry[] = []) => {
    const draft = armored({ classId: 'fighter' });
    const mastery = mastered ? [{ id: weapon, as: 'mastery' }] : [];
    const entries = [...draft.entries, { id: weapon, as: 'equipped' }, ...mastery];
    return derived({ ...draft, entries }, extra).actions[0]!;
  };

  it('marks a chosen mastery with its entry and names it nowhere else', () => {
    const action = carrying('dnd-2024:weapon:mace', true);

    expect(action.marks).toEqual([
      { label: label('Weapon Mastery: Sap', 'Waffenbeherrschung: Auslaugen'), entry: 'dnd-2024:rule:weapon-mastery-sap' },
    ]);
    expect(action.properties).toEqual(label('Simple weapon', 'Einfache Waffe'));
    expect(action.description).toBeUndefined();
    expect(action.range).toEqual(label('5 ft.', '5 Fuß'));
  });

  it('has no mark without the choice', () => {
    expect(carrying('dnd-2024:weapon:mace', false).marks).toBeUndefined();
  });

  it('names the properties without distance and die', () => {
    expect(carrying('dnd-2024:weapon:trident', false).properties).toEqual(
      label('Thrown, Versatile', 'Wurfwaffe, Vielseitig'),
    );
  });

  it('names a mastery that no entry explains among the properties', () => {
    const blade: Entry = {
      id: 'dnd-2024:weapon:glass-blade',
      type: 'weapon',
      name: text('Glass Blade'),
      tags: ['melee'],
      data: { category: 'martial', properties: ['light'], mastery: 'glimmer' },
      rolls: [{ id: 'attack', type: 'attack', stat: 'str' }],
    };

    const action = carrying(blade.id, true, [blade]);

    expect(action.marks).toBeUndefined();
    expect(action.properties).toEqual(label('Light, glimmer', 'Leicht, glimmer'));
  });

  it.each([
    { category: 'martial', en: 'Martial weapon' },
    { category: 'glass', en: 'Weapon' },
  ])('says what a $category weapon without properties is', ({ category, en }) => {
    const club: Entry = {
      id: 'dnd-2024:weapon:glass-club',
      type: 'weapon',
      name: text('Glass Club'),
      data: { category },
      rolls: [{ id: 'attack', type: 'attack', stat: 'str' }],
    };

    expect(carrying(club.id, false, [club]).properties!.en).toBe(en);
  });
});

describe('what the app relies on for every class at level 20', () => {
  const weapons = slugsOf('weapon');

  it('gives each attack a range, keeps numbers and marks out of the properties, and gives weapons properties', () => {
    const problems = highest.flatMap((character) => {
      const armed = {
        ...character,
        entries: [...character.entries, ...weapons.flatMap((id) => [{ id, as: 'equipped' }, { id, as: 'mastery' }])],
      };
      const { actions, rolls } = derived(armed);
      const attacks = new Set(
        rolls
          .filter(({ type, damage, entry }) => type === 'attack' || (type === 'save' && damage && entry?.includes(':spell:')))
          .map(({ id }) => id),
      );
      const isWeapon = (entry?: string) => entry !== undefined && weapons.includes(entry);
      return actions.flatMap((action) => {
        const isBeastForm = action.entry?.startsWith('dnd-2024:monster:');
        const isAttack = !isBeastForm && action.rolls?.some((id) => attacks.has(id));
        const properties = action.properties?.en ?? '';
        return [
          ...(isAttack && !action.range ? [`${action.id} has no range`] : []),
          ...(isAttack && /\d/.test(properties) ? [`${action.id}: ${properties}`] : []),
          ...(isWeapon(action.entry) && !properties ? [`${action.id} has no properties`] : []),
          ...(action.marks ?? [])
            .filter(({ label }) => properties.includes(label.en))
            .map(({ label }) => `${action.id} names ${label.en} twice`),
        ];
      });
    });

    expect([...new Set(problems)]).toEqual([]);
  }, 30_000);
});
