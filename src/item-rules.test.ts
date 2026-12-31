import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry, InventoryItem, Roll } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { armored, type Armored } from './test/armored';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;
const charm = (slug: string, name: string, valueRules: object[], rest: Partial<Entry> = {}): Entry => ({
  id: id(`magic-item:${slug}`),
  type: 'magic-item',
  name: { en: name, de: `${name} (de)` },
  ...rest,
  data: { attunement: true, valueRules, ...rest.data },
});

const blade = (slug: string, name: string, base: string, bonus: number): Entry => ({
  ...charm(slug, name, [{ kind: 'other-weapons' }]),
  data: { attunement: true, baseWeapon: id(`weapon:${base}`), valueRules: [{ kind: 'other-weapons' }] },
  rolls: [
    {
      id: 'attack',
      type: 'attack',
      stat: 'str',
      ...(bonus ? { bonus } : {}),
      data: { weapon: id(`weapon:${base}`), category: 'martial' },
      damage: [{ id: 'damage', type: 'damage', dice: '1d8', stat: 'str', damageType: 'slashing' }],
    },
  ],
});

const pair = { attunedWith: [id('magic-item:fog-right')] };
const focus = (slug: string, amount: number, base?: string, classes = ['wizard']) =>
  charm(
    slug,
    `Fog Focus ${amount}`,
    classes.map((slugOfClass) => ({
      kind: 'spell-bonus',
      targets: ['spellSaveDc'],
      spells: { by: 'class', class: id(`class:${slugOfClass}`) },
      amount,
    })),
    base ? { data: { base: id(`magic-item:${base}`) } } : {},
  );

const invented: Entry[] = [
  charm('fog-gloves', 'Fog Gloves', [
    { kind: 'proficiency', entries: [id('tool:thieves-tools'), id('tool:tinkers-tools'), id('skill:arcana')] },
  ]),
  charm('fog-banner', 'Fog Banner', [
    { kind: 'proficiency', entries: [id('proficiency:martial-weapons'), id('proficiency:heavy-armor'), id('proficiency:save-wis')] },
  ]),
  charm('fog-mask', 'Fog Mask', [{ kind: 'language', entries: [id('language:giant'), id('language:common'), id('language:missing')] }]),
  charm('fog-star', 'Fog Star', [], {
    grants: [{ type: 'value', target: 'spellSaveDc', amount: 1 }],
  }),
  focus('fog-focus', 2),
  focus('fog-focus-1', 1, 'fog-focus-any'),
  focus('fog-focus-3', 3, 'fog-focus-any'),
  focus('fog-focus-many', 1, 'fog-focus-any', ['wizard', 'cleric', 'sorcerer', 'bard']),
  focus('fog-chalice', 2, undefined, ['cleric']),
  charm('fog-rod', 'Fog Rod', [
    {
      kind: 'spell-bonus',
      targets: ['spellSaveDc', 'spellAttack'],
      spells: { by: 'class', class: id('class:warlock') },
      amount: 2,
    },
  ]),
  charm('fog-bells', 'Fog Bells', [
    { kind: 'initiative-die', dice: '1d4' },
    { kind: 'initiative-die', dice: '1d6' },
  ]),
  charm('fog-grip', 'Fog Grip', [{ kind: 'proficiency', entries: [id('weapon:longsword')] }]),
  charm('fog-drum', 'Fog Drum', [{ kind: 'initiative-die', dice: '1d4' }]),
  charm('fog-horn', 'Fog Horn', [
    { kind: 'initiative-die', dice: '1d6' },
    { kind: 'advantage', targets: ['initiative'] },
  ]),
  blade('fog-blade', 'Fog Blade', 'longsword', 1),
  blade('fog-saber', 'Fog Saber', 'longsword', 0),
  charm(
    'fog-left',
    'Fog Left',
    [
      { kind: 'bonus', targets: ['initiative'], amount: 2, ...pair },
      { kind: 'bonus', targets: ['armorClass'], amount: 1 },
      { kind: 'grants', targets: ['resistance.poison', 'str'], ...pair },
    ],
    {
      grants: [
        { type: 'value', target: 'resistance.poison', amount: 1, mode: 'set' },
        { type: 'value', target: 'resistance.cold', amount: 1, mode: 'set' },
        { type: 'value', target: 'str', amount: 19, mode: 'min' },
      ],
    },
  ),
  charm('fog-right', 'Fog Right', []),
  charm('fog-right-old', 'Fog Right Old', [], { data: { base: id('magic-item:fog-right') } }),
];

type State = 'attuned' | 'equipped' | 'carried' | 'attuned-only';
type Wearer = Partial<Armored> & { items?: Record<string, State> };

function rowOf(slug: string, state: State): InventoryItem {
  return {
    entry: id(slug.includes(':') ? slug : `magic-item:${slug}`),
    quantity: 1,
    equipped: state === 'attuned' || state === 'equipped',
    ...(state.startsWith('attuned') ? { states: { attuned: true } } : {}),
  };
}

function wearing({ items = {}, overrides, ...rest }: Wearer, locale = 'en') {
  const host = testHost({ extra: invented, locale });
  const inventory = Object.fromEntries(Object.entries(items).map(([slug, state]) => [slug.replace(':', '-'), rowOf(slug, state)]));
  const character: CharacterDraft = {
    ...armored({ classId: 'fighter', ...rest }),
    play: { inventory, ...(overrides ? { overrides } : {}) },
  };
  const stats = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  return {
    values: stats.values,
    texts: stats.texts!,
    effects: stats.texts!.itemEffects,
    inactive: stats.texts!.inactiveItems,
    actions: stats.actions!,
    listed: (local: string) => stats.entries!.find((entry) => entry.id === id(local)),
    roll: (rollId: string) => rolls.find((found) => found.id === rollId)!,
    resolve: (roll: Roll, options?: Record<string, string>) => resolveRoll({ roll, character, options }, host),
  };
}

const withoutEffect: State[] = ['equipped', 'carried', 'attuned-only'];

describe('a proficiency from an item', () => {
  it('counts only while the item is equipped and attuned', () => {
    const gloves = (state: State) => wearing({ items: { 'fog-gloves': state } });

    expect(gloves('attuned').listed('tool:thieves-tools')?.roles).toEqual(['proficiency']);
    expect(gloves('attuned').listed('tool:tinkers-tools')?.roles).toEqual(['proficiency']);
    expect(gloves('attuned').values['skill.arcana']).toBe(1 + 2);
    for (const state of withoutEffect) {
      expect(gloves(state).listed('tool:thieves-tools')).toBeUndefined();
      expect(gloves(state).values['skill.arcana']).toBe(1);
    }
  });

  it('is in the check with the tool', () => {
    const check: Roll = { id: 'tool', type: 'check', stat: 'dex', skill: id('tool:thieves-tools') };
    const added = (state: State) => {
      const { total, details } = wearing({ items: { 'fog-gloves': state } }).resolve(check);
      return total! - Number(details!.natural);
    };

    expect(added('attuned')).toBe(3 + 2);
    expect(added('equipped')).toBe(3);
  });

  it('is marked at a tool that the character also carries', () => {
    const items = { 'fog-gloves': 'attuned', 'tool:thieves-tools': 'carried' } as const;

    expect(wearing({ items }).listed('tool:thieves-tools')?.roles).toEqual(['proficiency']);
  });

  it('is named with its source, and not when the character has it anyway', () => {
    expect(wearing({ items: { 'fog-gloves': 'attuned' } }).effects).toEqual({
      en: 'Proficiency: Thieves’ Tools (Fog Gloves), Tinker’s Tools (Fog Gloves), Arcana (Fog Gloves)',
      de: expect.stringMatching(/^Übung: .*\(Fog Gloves \(de\)\), .*Arkane Kunde \(Fog Gloves \(de\)\)$/) as string,
    });
    expect(wearing({ classId: 'rogue', items: { 'fog-gloves': 'attuned' } }).effects!.en).not.toContain('Thieves');
    expect(wearing({ classId: 'wizard', items: { 'fog-grip': 'attuned' } }).effects!.en).toBe('Proficiency: Longsword (Fog Grip)');
    expect(wearing({ classId: 'fighter', items: { 'fog-grip': 'attuned' } }).effects).toBeUndefined();
  });

  it('covers weapons, armor, and saving throws', () => {
    const wizard = (state: State) =>
      wearing({ classId: 'wizard', items: { 'fog-banner': state, 'weapon:longsword': 'equipped', 'armor:plate': 'equipped' } });

    expect(wizard('equipped').roll('longsword-attack').dice).toBe('2d20kl1+2');
    expect(wizard('attuned').roll('longsword-attack').dice).toBe('1d20+4');
    expect(wizard('attuned').values['save.wis']).toBe(wizard('equipped').values['save.wis']!);
    expect(wearing({ items: { 'fog-banner': 'attuned' } }).values['save.wis']).toBe(2 + 2);
  });
});

describe('a language from an item', () => {
  it('is known only while the item is equipped and attuned', () => {
    const mask = (state: State) => wearing({ items: { 'fog-mask': state } });

    expect(mask('attuned').listed('language:giant')).toEqual({ id: id('language:giant') });
    expect(mask('attuned').effects!.en).toBe('Language: Giant (Fog Mask)');
    for (const state of withoutEffect) {
      expect(mask(state).listed('language:giant')).toBeUndefined();
    }
    expect(mask('equipped').inactive!.en).toBe('Fog Mask (not attuned)');
  });

  it('is listed once and stays when the character knows it anyway', () => {
    const owned = ['language:giant'];

    expect(wearing({ owned, items: { 'fog-mask': 'attuned' } }).effects).toBeUndefined();
    expect(wearing({ owned, items: { 'fog-mask': 'carried' } }).listed('language:giant')).toBeDefined();
  });
});

describe('a bonus to the spells of a class', () => {
  const ofFeat = id('feat:magic-initiate-cleric');
  const caster = (items: Record<string, State>, overrides?: Record<string, number>) =>
    wearing({
      classId: 'wizard',
      abilities: { int: 16, wis: 16 },
      owned: ['feat:magic-initiate-cleric'],
      choices: {
        [`${id('class:wizard')}#spellbook-1`]: { entries: [id('spell:burning-hands')] },
        [`${id('class:wizard')}#prepared-spells-1`]: { entries: [id('spell:burning-hands')] },
        [`${ofFeat}#cantrips`]: { entries: [id('spell:sacred-flame')] },
        [`${ofFeat}#spellcasting-ability`]: { options: ['wis'] },
      },
      items,
      overrides,
    });

  it('raises the save DC of these spells and of no others', () => {
    const { values, roll, effects } = caster({ 'fog-focus': 'attuned' });

    expect(roll('burning-hands-save').difficulty).toBe(8 + 2 + 3 + 2);
    expect(roll('sacred-flame-save').difficulty).toBe(8 + 2 + 3);
    expect(values.spellSaveDc).toBe(8 + 2 + 3 + 2);
    expect(effects).toEqual({
      en: 'Spell Save DC: +2 for Wizard spells (Fog Focus 2)',
      de: 'Zauberrettungswurf-SG: +2 für Zauber der Klasse Magier (Fog Focus 2 (de))',
    });
  });

  it.each(withoutEffect)('does not count while the item is %s', (state) => {
    expect(caster({ 'fog-focus': state }).roll('burning-hands-save').difficulty).toBe(13);
  });

  it('counts the best of two variants of an item', () => {
    const { roll } = caster({ 'fog-focus-1': 'attuned', 'fog-focus-3': 'attuned' });

    expect(roll('burning-hands-save').difficulty).toBe(13 + 3);
  });

  it('compares two variants of an item for each class', () => {
    const { roll } = caster({ 'fog-focus-many': 'attuned', 'fog-focus-3': 'attuned' });

    expect(roll('burning-hands-save').difficulty).toBe(13 + 3);
  });

  describe('for a character with two classes', () => {
    const spells = { entries: [id('spell:burning-hands')] };
    const ofTwo = (
      [first, second]: [string, string],
      abilities: { int: number; wis: number },
      items: Record<string, State>,
      overrides?: Record<string, number>,
    ) =>
      wearing({
        classId: first,
        level: 2,
        abilities,
        choices: {
          'level-up@2#class': { entries: [id(`class:${second}`)] },
          [`${id('class:wizard')}#spellbook-1`]: spells,
          [`${id('class:wizard')}#prepared-spells-1`]: spells,
          [`${id('class:cleric')}#cantrips-1`]: { entries: [id('spell:sacred-flame')] },
          [`${id('class:cleric')}#prepared-spells-1`]: { entries: [id('spell:burning-hands')] },
        },
        items,
        overrides,
      });

    it.each([
      ['wizard', 'cleric'],
      ['cleric', 'wizard'],
    ] as [string, string][])('casts a spell of both as each class, with only its bonus: %s, then %s', (...classes) => {
      const difficulties = (int: number, wis: number, item: string, overrides?: Record<string, number>) => {
        const { roll } = ofTwo(classes, { int, wis }, { [item]: 'attuned' }, overrides);
        return ['wizard', 'cleric'].map((slug) => roll(`burning-hands-save-${slug}`).difficulty);
      };
      const ofSecond = `spellSaveDc.${classes[1] === 'wizard' ? 'int' : 'wis'}`;

      expect(difficulties(16, 16, 'fog-chalice')).toEqual([8 + 2 + 3, 8 + 2 + 3 + 2]);
      expect(difficulties(14, 16, 'fog-focus')).toEqual([8 + 2 + 2 + 2, 8 + 2 + 3]);
      expect(difficulties(12, 18, 'fog-focus')).toEqual([8 + 2 + 1 + 2, 8 + 2 + 4]);
      for (const item of ['fog-chalice', 'fog-focus']) {
        expect(difficulties(16, 16, item, { [ofSecond]: 9 })[classes[1] === 'wizard' ? 0 : 1]).toBe(9);
      }
    });

    it('casts a spell as the class that prepared it, not as the one with the spellbook', () => {
      const { roll } = wearing({
        classId: 'wizard',
        level: 2,
        abilities: { int: 18, wis: 16 },
        choices: {
          'level-up@2#class': { entries: [id('class:cleric')] },
          [`${id('class:wizard')}#spellbook-1`]: spells,
          [`${id('class:cleric')}#prepared-spells-1`]: spells,
        },
        items: { 'fog-focus': 'attuned' },
      });

      expect(roll('burning-hands-save').difficulty).toBe(8 + 2 + 3);
    });

    it('names the item while a set save DC leaves the spells of the other class', () => {
      const { roll, effects } = ofTwo(['wizard', 'cleric'], { int: 14, wis: 16 }, { 'fog-chalice': 'attuned' }, { spellSaveDc: 11 });

      expect(roll('sacred-flame-save').difficulty).toBe(8 + 2 + 3 + 2);
      expect(effects!.en).toBe('Spell Save DC: +2 for Cleric spells (Fog Focus 2)');
    });
  });

  it('is named while a set save DC leaves that of the other class, also when it is for all spells', () => {
    const effectsWith = (overrides: Record<string, number>) =>
      wearing({
        classId: 'wizard',
        level: 2,
        choices: { 'level-up@2#class': { entries: [id('class:cleric')] } },
        items: { 'fog-star': 'attuned' },
        overrides,
      }).effects?.en;

    expect(effectsWith({ spellSaveDc: 11 })).toBe('Spell Save DC: +1 (Fog Star)');
    expect(effectsWith({ spellSaveDc: 11, 'spellSaveDc.wis': 11 })).toBeUndefined();
  });

  it('leaves a save DC that the player set', () => {
    const { roll, effects } = caster({ 'fog-focus': 'attuned' }, { spellSaveDc: 11 });

    expect(roll('burning-hands-save').difficulty).toBe(11);
    expect(effects).toBeUndefined();
  });

  it('is not named for a character without spells', () => {
    expect(wearing({ items: { 'fog-focus': 'attuned' } }).effects).toBeUndefined();
  });
});

describe('a bonus to the spells of a class on the sheet', () => {
  const warlock = (level: number, choices: CharacterDraft['choices'] = {}, overrides?: Record<string, number>) =>
    wearing({
      classId: 'warlock',
      level,
      abilities: { cha: 16 },
      choices: {
        [`${id('class:warlock')}#cantrips-1`]: { entries: [id('spell:eldritch-blast'), id('spell:prestidigitation')] },
        [`${id('class:warlock')}#prepared-spells-1`]: { entries: [id('spell:hellish-rebuke'), id('spell:charm-person')] },
        ...choices,
      },
      items: { 'fog-rod': 'attuned' },
      overrides,
    });

  it('raises the save DC and the attack of a character whose spells all get it, and each spell once', () => {
    const { values, roll } = warlock(7);

    expect(values.spellSaveDc).toBe(8 + 3 + 3 + 2);
    expect(values.spellAttack).toBe(3 + 3 + 2);
    expect(roll('hellish-rebuke-save').difficulty).toBe(8 + 3 + 3 + 2);
  });

  it('rolls the spell attack of the headline with the bonus', () => {
    expect(warlock(7).roll('spell-attack')).toMatchObject({ modifier: 3 + 3 + 2, dice: '1d20+8' });
  });

  it('keeps a save DC that the player set', () => {
    expect(warlock(7, {}, { spellSaveDc: 11 }).values.spellSaveDc).toBe(11);
  });

  it('raises only the line of that class when another class casts with the same ability', () => {
    const { values, texts } = warlock(3, { 'level-up@3#class': { entries: [id('class:bard')] } });

    expect(values.spellSaveDc).toBe(8 + 2 + 3);
    expect(texts.spellcastingByClass!.en).toBe(
      'Warlock: save DC 15, spell attack +7 (CHA)\nBard: save DC 13, spell attack +5 (CHA)',
    );
  });
});

describe('a die for initiative', () => {
  const initiative: Roll = { id: 'initiative', type: 'check', stat: 'dex' };

  it('is shown at the roll, in the effects, and as a roll of its own', () => {
    const { roll, values, effects, actions } = wearing({ items: { 'fog-drum': 'attuned' } });

    expect(values.initiative).toBe(3);
    expect(roll('initiative')).toMatchObject({
      dice: '1d20+3',
      text: '1d20+1d4+3',
      modifier: 3,
      circumstance: { tone: 'favorable', label: 'Extra die: +1d4', short: '+1d4', reason: '+1d4 (Fog Drum)' },
    });
    expect(roll('initiative-die-fog-drum')).toEqual({
      id: 'initiative-die-fog-drum',
      type: 'check',
      entry: id('magic-item:fog-drum'),
      label: 'Initiative (Fog Drum)',
      dice: '1d4',
      text: '1d4',
    });
    expect(actions.find(({ rolls }) => rolls?.includes('initiative-die-fog-drum'))?.entry).toBe(id('magic-item:fog-drum'));
    expect(effects).toEqual({ en: 'Initiative: +1d4 (Fog Drum)', de: 'Initiative: +1W4 (Fog Drum (de))' });
  });

  it('is added to the result', () => {
    const { total, dice, details } = wearing({ items: { 'fog-drum': 'attuned' } }).resolve(initiative);

    expect(dice.map(({ sides }) => sides)).toEqual([20, 4]);
    expect(total).toBe(dice[0]!.value + dice[1]!.value + 3);
    expect(details!.natural).toBe(dice[0]!.value);
  });

  it('adds up over items and keeps advantage', () => {
    const { roll, resolve } = wearing({ items: { 'fog-drum': 'attuned', 'fog-horn': 'attuned' } });

    expect(roll('initiative').text).toBe('2d20kh1+1d4+1d6+3');
    expect(roll('initiative').circumstance).toMatchObject({ label: 'Advantage, Extra die: +1d4 +1d6', short: 'A +1d4+1d6' });
    expect(resolve(initiative).dice.map(({ sides }) => sides)).toEqual([20, 20, 4, 6]);
  });

  it('is a roll and an action for each die of an item', () => {
    const { roll, actions } = wearing({ items: { 'fog-bells': 'attuned' } });

    expect(roll('initiative-die-fog-bells').dice).toBe('1d4');
    expect(roll('initiative-die-fog-bells-2').dice).toBe('1d6');
    expect(actions.flatMap(({ entry, rolls }) => (entry === id('magic-item:fog-bells') ? rolls! : []))).toEqual([
      'initiative-die-fog-bells',
      'initiative-die-fog-bells-2',
    ]);
  });

  it('is only for initiative and only while the item is in use', () => {
    const check: Roll = { id: 'check', type: 'check', stat: 'dex' };

    expect(wearing({ items: { 'fog-drum': 'attuned' } }).resolve(check).dice).toHaveLength(1);
    for (const state of withoutEffect) {
      const { roll, resolve } = wearing({ items: { 'fog-drum': state } });
      expect(roll('initiative').circumstance).toBeUndefined();
      expect(roll('initiative-die-fog-drum')).toBeUndefined();
      expect(resolve(initiative).dice).toHaveLength(1);
    }
  });
});

describe('disadvantage with other weapons', () => {
  const cursed = (state: State, locale?: string) =>
    wearing({ items: { 'fog-blade': state, 'weapon:longsword': 'equipped', 'weapon:shortbow': 'equipped' } }, locale);

  it('is on every weapon but the one with the rule', () => {
    const { roll, effects } = cursed('attuned');

    expect(roll('fog-blade-attack').dice).toBe('1d20+5');
    expect(roll('longsword-attack')).toMatchObject({
      dice: '2d20kl1+4',
      circumstance: { tone: 'unfavorable', reason: 'Attack with a weapon other than Fog Blade' },
    });
    expect(roll('shortbow-attack').dice).toBe('2d20kl1+5');
    expect(roll('unarmed-strike').dice).toBe('1d20+4');
    expect(effects!.en).toBe('Attacks with Other Weapons: Disadvantage (Fog Blade)');
    expect(cursed('attuned', 'de').roll('longsword-attack').circumstance?.reason).toBe(
      'Angriff mit einer anderen Waffe als Fog Blade (de)',
    );
  });

  it('stays while the character is attuned and holds only another weapon', () => {
    expect(cursed('attuned-only').roll('longsword-attack').dice).toBe('2d20kl1+4');
    expect(cursed('attuned-only').effects!.en).toContain('Disadvantage (Fog Blade)');
  });

  it.each(['equipped', 'carried'] as const)('does not count while the weapon is only %s', (state) => {
    expect(cursed(state).roll('longsword-attack').dice).toBe('1d20+4');
  });

  it('is in the result of an attack', () => {
    const { resolve } = cursed('attuned');
    const attackOf = (entry: Entry) => entry.rolls!.find(({ type }) => type === 'attack')!;
    const longsword = testHost().entries.get<Entry>(id('weapon:longsword'))!;

    expect(resolve(attackOf(longsword)).dice).toHaveLength(2);
    expect(resolve(attackOf(invented.find((entry) => entry.id.endsWith('fog-blade'))!)).dice).toHaveLength(1);
  });

  it('knows a weapon without a bonus from its plain base', () => {
    const { roll } = wearing({ items: { 'fog-saber': 'attuned', 'weapon:longsword': 'equipped' } });

    expect(roll('fog-saber-attack').dice).toBe('1d20+4');
    expect(roll('longsword-attack').dice).toBe('2d20kl1+4');
  });
});

describe('an effect of two items', () => {
  const alone = { 'fog-left': 'attuned' } as const;

  it('counts only while the character is attuned to both', () => {
    const both = wearing({ items: { ...alone, 'fog-right': 'attuned' } });
    const one = wearing({ items: alone });

    expect(both.values).toMatchObject({ initiative: 5, armorClass: 14, str: 19, 'resistance.poison': 1, 'resistance.cold': 1 });
    expect(both.inactive).toBeUndefined();
    expect(one.values).toMatchObject({ initiative: 3, armorClass: 14, str: 14, 'resistance.cold': 1 });
    expect(one.values['resistance.poison']).toBeUndefined();
  });

  it('says which item is missing, once', () => {
    expect(wearing({ items: alone }).inactive).toEqual({
      en: 'Fog Left (only while also attuned to Fog Right)',
      de: 'Fog Left (de) (nur, solange du auch auf Fog Right (de) eingestimmt bist)',
    });
  });

  it('accepts a variant of the other item, and one that is not equipped', () => {
    expect(wearing({ items: { ...alone, 'fog-right-old': 'attuned' } }).values.initiative).toBe(5);
    expect(wearing({ items: { ...alone, 'fog-right': 'attuned-only' } }).values.initiative).toBe(5);
  });

  it('accepts a second copy that the character is attuned to', () => {
    const inventory = {
      left: rowOf('fog-left', 'attuned'),
      worn: rowOf('fog-right-old', 'equipped'),
      stored: rowOf('fog-right-old', 'attuned-only'),
    };
    const character = { ...armored({ classId: 'fighter' }), play: { inventory } };

    expect(deriveStats(character, testHost({ extra: invented })).values.initiative).toBe(5);
  });

  it('needs attunement to the other item and a place for it', () => {
    expect(wearing({ items: { ...alone, 'fog-right': 'equipped' } }).values.initiative).toBe(3);
    const full = wearing({ items: { ...alone, 'fog-right': 'attuned' }, overrides: { 'attunement.max': 1 } });
    expect(full.values.initiative).toBe(3);
  });
});

describe('a rule that cannot be read', () => {
  it.each([
    { kind: 'proficiency', entries: [] },
    { kind: 'initiative-die', dice: '1d4+1' },
    { kind: 'initiative-die', dice: 'd4' },
    { kind: 'spell-bonus', targets: ['armorClass'], spells: { by: 'ids', ids: ['x'] }, amount: 1 },
    { kind: 'bonus', targets: ['armorClass'], amount: 1, attunedWith: [] },
  ])('is ignored: %j', (rule) => {
    const host = testHost({ extra: [charm('fog-odd', 'Fog Odd', [rule])] });
    const character = (state: State) => ({
      ...armored({ classId: 'wizard' }),
      play: { inventory: { odd: rowOf('fog-odd', state) } },
    });

    expect(deriveStats(character('attuned'), host).values).toEqual(deriveStats(character('carried'), host).values);
    expect(deriveStats(character('attuned'), host).texts!.itemEffects).toBeUndefined();
  });
});
