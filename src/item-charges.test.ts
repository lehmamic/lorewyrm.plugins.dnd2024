import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, ContentPack, Entry, InventoryItem } from '@lorewyrm/plugin-api';

import { actionsOf } from './action-rules';
import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { armored } from './test/armored';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';

const id = (local: string) => `dnd-2024:${local}`;
const text = (en: string) => ({ en, de: `${en} (de)` });
const dawn = text('Regains 1d4 charges at dawn.');
const uses = { resource: 'charges.glassWand', max: { kind: 'fixed', amount: 7 }, regains: dawn };
const shatter = {
  id: 'shatter',
  label: text('Shatter'),
  group: 'action',
  text: text('Break glass.'),
  resource: 'charges.glassWand',
  charges: { min: 1, max: 3 },
  damage: { count: { kind: 'fixed', amount: 2 }, die: { kind: 'fixed', amount: 6 }, types: ['force'] },
};
const shine = { id: 'shine', label: text('Shine'), text: text('Glow.') };

const glass = (slug: string, data: Entry['data'], rest: Partial<Entry> = {}): Entry => ({
  id: id(`magic-item:${slug}`),
  type: 'magic-item',
  name: text(slug),
  data,
  ...rest,
});

const wand = glass('glass-wand', { attunement: true, actions: [shatter, shine], uses: [uses] });
const bell = glass('glass-bell', { uses: [{ ...uses, resource: 'charges.glassBell' }] });

type Row = { of: Entry; is: 'attuned' | 'equipped' | 'carried'; quantity?: number };

const on = (of: Entry, quantity = 1): Row => ({ of, is: of.data?.attunement ? 'attuned' : 'equipped', quantity });
const off = (of: Entry, quantity = 1): Row => ({ of, is: 'carried', quantity });

function carrying(rows: Row[], extra: Entry[] = []) {
  const inventory = Object.fromEntries(
    rows.map(({ of, is, quantity = 1 }, index): [string, InventoryItem] => [
      `row-${index}`,
      {
        entry: of.id,
        quantity,
        equipped: is !== 'carried',
        ...(is === 'attuned' ? { states: { attuned: true } } : {}),
      },
    ]),
  );
  const character: CharacterDraft = {
    ...armored({ classId: 'fighter' }),
    play: { inventory },
  };
  const host = testHost({ extra: [...rows.map(({ of }) => of), ...extra] });
  const stats = deriveStats(character, host);
  const actions = stats.actions!.filter(({ entry }) => rows.some(({ of }) => of.id === entry));
  return {
    actions,
    action: (actionId: string) => actions.find((found) => found.id === actionId),
    charges: Object.fromEntries(Object.entries(stats.resources!).filter(([key]) => key.startsWith('charges.'))),
    rolls: describeRolls({ character }, host).filter(({ entry }) => rows.some(({ of }) => of.id === entry)),
    spent: actions.map(({ label, resource }) => [label.en, resource]),
  };
}

describe('the charges of an item', () => {
  it('have a counter that no rest gives back, at each action that spends them', () => {
    const { action, charges } = carrying([on(wand)]);

    expect(charges).toEqual({ 'charges.glassWand': { max: 7 } });
    expect(action('glass-wand-shatter')).toMatchObject({
      label: shatter.label,
      resource: 'charges.glassWand',
      properties: { en: '1–3 charges', de: '1–3 Ladungen' },
      description: {
        en: 'Break glass. Regains 1d4 charges at dawn.',
        de: 'Break glass. (de) Regains 1d4 charges at dawn. (de)',
      },
    });
    expect(action('glass-wand-shine')).toEqual({
      id: 'glass-wand-shine',
      label: shine.label,
      description: shine.text,
      entry: wand.id,
    });
  });

  it.each(['equipped', 'carried'] as const)('have no counter and no action while the item is only %s', (is) => {
    const { actions, charges } = carrying([{ of: wand, is }]);

    expect(charges).toEqual({});
    expect(actions).toEqual([]);
  });

  it('show their rule at a row of the item when no action spends them', () => {
    expect(carrying([on(bell)]).actions).toEqual([
      { id: 'glass-bell', label: bell.name, description: dawn, resource: 'charges.glassBell', entry: bell.id },
    ]);
  });

  it.each([
    { charges: { min: 1, max: 1 }, en: '1 charge', de: '1 Ladung' },
    { charges: { min: 2, max: 2 }, en: '2 charges', de: '2 Ladungen' },
    { charges: { min: 0, max: 1 }, en: '0–1 charges', de: '0–1 Ladungen' },
  ])('are shown as $en in front of the condition', ({ charges, en, de }) => {
    const item = glass('glass-orb', { actions: [{ ...shatter, charges, condition: text('At night') }], uses: [uses] });

    expect(carrying([on(item)]).action('glass-orb-shatter')!.properties).toEqual({
      en: `${en} · At night`,
      de: `${de} · At night (de)`,
    });
  });

  it('do not count for an SRD item without the attunement that it needs', () => {
    const wandOfBinding = packEntries.find((entry) => entry.id === id('magic-item:wand-of-binding'))!;

    expect(carrying([on(wandOfBinding)]).charges).toEqual({ 'charges.wandOfBinding': { max: 7 } });
    expect(carrying([{ of: wandOfBinding, is: 'equipped' }])).toMatchObject({ charges: {}, actions: [] });
  });

  it('are not shown at an action without a counter', () => {
    const { resource: _, ...free } = shatter;

    expect(carrying([on(glass('glass-orb', { actions: [free] }))]).action('glass-orb-shatter')!.properties).toBeUndefined();
  });

  it('are shown beside the properties of the weapon that the action attacks with', () => {
    const item = glass('glass-orb', {
      actions: [{ ...shatter, damage: undefined, withWeapon: { weapons: [id('weapon:club')] } }],
      uses: [uses],
    });
    const club: Entry = { ...glass('unused', {}), id: id('weapon:club'), type: 'weapon' };
    const { action } = carrying([on(item), on(testHost().entries.get<Entry>(club.id)!)]);

    expect(action('glass-orb-shatter')!.properties).toEqual({ en: '1–3 charges · Light', de: '1–3 Ladungen · Leicht' });
  });

  it('keep the whole rule when the text of the action is long', () => {
    const item = glass('glass-orb', { actions: [{ ...shatter, text: { en: 'x'.repeat(1000) } }], uses: [uses] });
    const { en } = carrying([on(item)]).action('glass-orb-shatter')!.description!;

    expect(en).toHaveLength(1000);
    expect(en!.endsWith(`… ${dawn.en}`)).toBe(true);
  });

  it('move with the action to the row of the spell that it casts', () => {
    const item = glass('glass-orb', { actions: [{ ...shatter, spell: id('spell:fire-bolt') }], uses: [uses] });
    const inventory = { orb: { entry: item.id, quantity: 1, equipped: true } };
    const draft = armored({ classId: 'wizard', owned: ['spell:fire-bolt'] });
    const { actions } = deriveStats({ ...draft, play: { inventory } }, testHost({ extra: [item] }));

    expect(actions!.filter(({ resource }) => resource === uses.resource)).toEqual([
      expect.objectContaining({
        id: 'fire-bolt',
        properties: { en: '1–3 charges', de: '1–3 Ladungen' },
        description: expect.objectContaining({ en: 'Break glass. Regains 1d4 charges at dawn.' }),
      }),
    ]);
  });
});

describe('two equal items', () => {
  const both = [
    ['Shatter (1)', 'charges.glassWand'],
    ['Shatter (2)', 'charges.glassWand.copy2'],
    ['Shine', undefined],
  ];

  it('have a counter each, and the same rolls', () => {
    const { charges, spent, actions, rolls } = carrying([on(wand), on(wand)]);

    expect(charges).toEqual({ 'charges.glassWand': { max: 7 }, 'charges.glassWand.copy2': { max: 7 } });
    expect(spent).toEqual(both);
    expect(new Set(actions.map((action) => action.id)).size).toBe(3);
    expect(actions[1]!.rolls).toEqual(actions[0]!.rolls);
    expect(rolls).toHaveLength(1);
  });

  it('have a counter each when no action spends the charges', () => {
    expect(carrying([on(bell), on(bell)]).actions).toMatchObject([
      { label: { en: 'glass-bell (1)' }, resource: 'charges.glassBell', description: dawn },
      { label: { en: 'glass-bell (2)' }, resource: 'charges.glassBell.copy2', description: dawn },
    ]);
  });

  it('are the first of each row when a row holds several', () => {
    expect(carrying([on(wand, 2)]).spent).toEqual([
      ['Shatter', 'charges.glassWand'],
      ['Shine', undefined],
    ]);
    expect(carrying([on(wand, 2), on(wand)]).spent[1]).toEqual(['Shatter (3)', 'charges.glassWand.copy3']);
  });

  it('keep their counters when the other one is taken off, also when the app moves it to another row', () => {
    const second = [
      ['Shatter', 'charges.glassWand.copy2'],
      ['Shine', undefined],
    ];

    expect(carrying([off(wand), on(wand)]).spent).toEqual(second);
    expect(carrying([off(wand), off(bell), on(wand)]).spent).toEqual(second);
    expect(carrying([on(wand), off(wand)]).spent[0]).toEqual(['Shatter', 'charges.glassWand']);
    expect(carrying([{ of: wand, is: 'equipped' }, on(wand)]).spent).toEqual(second);
  });

  it('count over the forms of one item', () => {
    const forms = ['glass-blade-long', 'glass-blade-short'].map((slug) =>
      glass(slug, { actions: [shatter], uses: [uses] }),
    );

    expect(carrying(forms.map((form) => on(form))).spent).toEqual([
      ['Shatter (1)', 'charges.glassWand'],
      ['Shatter (2)', 'charges.glassWand.copy2'],
    ]);
  });

  it('are named by their form and number when no action spends the charges', () => {
    const forms = ['glass-blade-long', 'glass-blade-short'].map((slug) => glass(slug, { uses: [uses] }));

    expect(carrying(forms.map((form) => on(form))).spent).toEqual([
      ['glass-blade-long (1)', 'charges.glassWand'],
      ['glass-blade-short (2)', 'charges.glassWand.copy2'],
    ]);
  });

  it('share the counter when its key would be too long for the app', () => {
    const resource = 'g'.repeat(60);
    const item = glass('glass-orb', { actions: [{ ...shatter, resource }], uses: [{ ...uses, resource }] });

    expect(carrying([on(item), on(item)]).spent.map(([, key]) => key)).toEqual([resource, resource]);
  });

  it('come back with a rest each when the uses do', () => {
    const { regains: _, ...rested } = uses;
    const item = glass('glass-orb', {
      actions: [shatter],
      uses: [{ ...rested, recharge: 'long-rest' }],
      recovers: [{ resource: uses.resource, rest: 'short-rest', amount: 1 }],
    });
    const counter = {
      max: 7,
      recharges: [
        { rest: 'short-rest', amount: 1 },
        { rest: 'long-rest', amount: 'all' },
      ],
    };

    expect(carrying([on(item), on(item)]).charges).toEqual({
      'charges.glassWand': counter,
      'charges.glassWand.copy2': counter,
    });
  });
});

describe('an item of a content pack', () => {
  const path = `${import.meta.dirname}/../fixtures/content-packs/dnd-2024-equipment/pack.json`;
  const { entries, manifest } = JSON.parse(readFileSync(path, 'utf8')) as ContentPack;
  const tideBell = entries.find((entry) => entry.id === id('magic-item:tide-bell'))!;

  it('brings its own counter, with a name for each copy', () => {
    const { actions, charges } = carrying([on(tideBell), on(tideBell)]);

    expect(charges).toEqual({ 'charges.tideBell': { max: 5 }, 'charges.tideBell.copy2': { max: 5 } });
    expect(actions.map(({ resource, properties }) => [resource, properties!.en])).toEqual([
      ['charges.tideBell', '1–3 charges'],
      ['charges.tideBell.copy2', '1–3 charges'],
    ]);
    expect(manifest.values).toMatchObject(
      Object.fromEntries(Object.keys(charges).map((key) => [key, { label: { en: 'Charges', de: 'Ladungen' } }])),
    );
  });
});

describe('uses and charges that cannot be read', () => {
  const { regains: _, ...bare } = uses;

  it.each([
    ['neither a rest nor a rule', bare],
    ['both a rest and a rule', { ...uses, recharge: 'long-rest' }],
    ['a rule without English', { ...uses, regains: { de: 'x' } }],
  ])('leaves out uses with %s', (_name, given) => {
    expect(actionsOf(glass('glass-orb', { uses: [given] })).uses).toEqual([]);
  });

  it.each([{ min: 2, max: 1 }, { min: 0, max: 0 }, { min: -1, max: 1 }, { min: 1 }, 2])(
    'leaves out an action with the charges %j',
    (charges) => {
      expect(actionsOf(glass('glass-orb', { actions: [{ ...shatter, charges }] })).actions).toEqual([]);
    },
  );
});
