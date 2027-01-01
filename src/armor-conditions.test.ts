import { describe, expect, it } from 'vitest';

import { choiceKey, type Entry, type Roll } from '@lorewyrm/plugin-api';

import { armorRulesOf, type WornCondition } from './armor-rules';
import { conditionText } from './armor-texts';
import { describeRolls } from './describe';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { type Armored, armored, sheetOf } from './test/armored';
import { testHost } from './test/characters';

function glass(slug: string, armorRules: object[], rest: Partial<Entry> = {}): Entry {
  const name = { en: `Glass ${slug}`, de: `Glas-${slug}` };
  return { id: `dnd-2024:feature:glass-${slug}`, type: 'feature', name, data: { armorRules }, ...rest };
}

const owning = (entry: Entry, character: Partial<Armored> = {}): Armored => ({
  classId: 'fighter',
  owned: [entry.id.replace('dnd-2024:', '')],
  ...character,
});

const sheetWith = (entry: Entry, character: Partial<Armored> = {}, further: Entry[] = []) =>
  sheetOf(owning(entry, character), [entry, ...further]);

describe('max-dexterity', () => {
  const sway = glass('sway', [{ kind: 'max-dexterity', max: 3, while: { shield: false } }]);

  it.each([
    { wear: ['breastplate'], dex: 14, armorClass: 14 + 2 },
    { wear: ['breastplate'], dex: 16, armorClass: 14 + 3 },
    { wear: ['breastplate'], dex: 18, armorClass: 14 + 3 },
    { wear: ['breastplate', 'shield'], dex: 18, armorClass: 14 + 2 + 2 },
    { wear: ['leather'], dex: 18, armorClass: 11 + 4 },
    { wear: ['chain-mail'], dex: 18, armorClass: 16 },
    { wear: [], dex: 18, armorClass: 10 + 4 },
  ])('gives Armor Class $armorClass with Dexterity $dex wearing $wear', ({ wear, dex, armorClass }) => {
    expect(sheetWith(sway, { wear, abilities: { dex } }).armorClass).toBe(armorClass);
  });

  it('counts the highest maximum', () => {
    const rules = (...maxima: number[]) => maxima.map((max) => ({ kind: 'max-dexterity', max, while: {} }));
    const character = { wear: ['breastplate'], abilities: { dex: 20 } };

    expect(sheetWith(glass('two', rules(3, 4)), character).armorClass).toBe(14 + 4);
  });

  it('is named among the effects of a magic item', () => {
    const belt = glass('belt', [{ kind: 'max-dexterity', max: 3, while: {} }], {
      id: 'dnd-2024:magic-item:glass-belt',
      type: 'magic-item',
    });
    const worn = { wear: ['breastplate'], owned: [], equipped: ['magic-item:glass-belt'] };

    expect(sheetWith(belt, worn).texts.itemEffects?.en).toBe('Armor Class: +1 (Glass belt)');
    expect(sheetWith(sway, { wear: ['breastplate'] }).texts.itemEffects).toBeUndefined();
  });

  it('names only what the item adds to a feature', () => {
    const belt = glass('belt', [{ kind: 'max-dexterity', max: 4, while: {} }], {
      id: 'dnd-2024:magic-item:glass-belt',
      type: 'magic-item',
    });
    const worn = { wear: ['breastplate'], equipped: ['magic-item:glass-belt'], abilities: { dex: 20 } };

    const sheet = sheetWith(sway, worn, [belt]);

    expect(sheet.armorClass).toBe(14 + 4);
    expect(sheet.texts.itemEffects?.en).toBe('Armor Class: +1 (Glass belt)');
  });
});

describe('an option of an armor rule', () => {
  const speed = (amount: number) => ({ type: 'value' as const, target: 'speed.walk', amount });
  const option = (id: string) => ({ choice: 'glass', option: id });
  const unarmored = { armor: ['none'] };
  const ways = glass(
    'ways',
    [
      { kind: 'grants', targets: ['speed.walk'], option: option('pane'), while: unarmored },
      { kind: 'feature', option: option('pane'), while: unarmored },
    ],
    {
      grants: [speed(1)],
      choices: [
        {
          id: 'glass',
          type: 'pick',
          count: 2,
          label: { en: 'Glass' },
          options: [
            { id: 'pane', label: { en: 'Pane', de: 'Scheibe' }, grants: [speed(10)] },
            { id: 'shard', label: { en: 'Shard' }, grants: [speed(5)] },
          ],
        },
      ],
      rolls: [{ id: 'zap', type: 'check', stat: 'str' }],
    },
  );
  const withActions: Entry = {
    ...ways,
    data: {
      ...ways.data,
      actions: [
        { id: 'pane', option: option('pane'), text: { en: 'x' } },
        { id: 'shard', option: option('shard'), text: { en: 'x' } },
        { id: 'plain', text: { en: 'x' } },
      ],
    },
  };
  const picking = (picked: string[], wear: string[] = []) =>
    owning(withActions, { wear, choices: { [choiceKey(withActions.id, 'glass')]: { options: picked } } });
  const statsOf = (character: Armored) => deriveStats(armored(character), testHost({ extra: [withActions] }));
  const blocked = (character: Armored) =>
    statsOf(character)
      .actions!.filter(({ properties }) => properties?.en.startsWith('Not available'))
      .map(({ id }) => id);

  it('keeps everything while the condition of the picked option is met', () => {
    const stats = statsOf(picking(['pane', 'shard']));

    expect(stats.values['speed.walk']).toBe(30 + 1 + 10 + 5);
    expect(stats.texts!.inactiveFeatures).toBeUndefined();
    expect(blocked(picking(['pane', 'shard']))).toEqual([]);
  });

  it('switches off only what belongs to the option whose condition is not met', () => {
    const character = picking(['pane', 'shard'], ['leather']);
    const { values, texts } = statsOf(character);
    const sheet = sheetOf(character, [withActions]);

    expect(values['speed.walk']).toBe(30 + 1 + 5);
    expect(texts!.inactiveFeatures).toMatchObject({
      en: 'Glass ways: Pane (only without armor)',
      de: 'Glas-ways: Scheibe (nur ohne Rüstung)',
    });
    expect(blocked(character)).toEqual([expect.stringContaining('pane')]);
    expect(sheet.roll('glass-ways-zap').circumstance).toBeUndefined();
  });

  it('does not exist when the option is not picked', () => {
    const character = picking(['shard'], ['leather']);
    const { values, texts } = statsOf(character);

    expect(values['speed.walk']).toBe(30 + 1 + 5);
    expect(texts!.inactiveFeatures).toBeUndefined();
    expect(blocked(character)).toEqual([]);
  });

  it.each([
    { name: 'its own strike', own: { strike: 'attack' }, part: undefined },
    { name: 'a plain strike as its part', own: {}, part: { strike: 'attack' } },
  ])('blocks an action with $name only while its option is not met', ({ own, part }) => {
    const kicks: Entry = {
      ...ways,
      data: {
        armorRules: [{ kind: 'feature', option: option('pane'), while: unarmored }],
        actions: [
          { id: 'kick', option: option('pane'), text: { en: 'x' }, ...own },
          ...(part ? [{ id: 'part', partOf: 'kick', text: { en: 'x' }, ...part }] : []),
          { id: 'other', option: option('shard'), strike: 'attack', text: { en: 'x' } },
        ],
      },
    };
    const shown = (wear: string[]) => {
      const character = picking(['pane', 'shard'], wear);
      const { actions } = deriveStats(armored(character), testHost({ extra: [kicks] }));
      const { rolls } = sheetOf(character, [kicks]);
      return ['kick', 'other'].map((id) => {
        const action = actions!.find((found) => found.id === `glass-ways-${id}`)!;
        const marks = rolls.filter((roll) => action.rolls?.includes(roll.id)).map(({ circumstance }) => circumstance?.reason);
        return [action.properties?.en, ...marks].some((text) => text?.includes('only without armor'));
      });
    };

    expect(shown(['leather'])).toEqual([true, false]);
    expect(shown([])).toEqual([false, false]);
  });

  it('names the picked entry when the choice has no label for it', () => {
    const shard: Entry = { id: 'dnd-2024:feature:glass-shard', type: 'feature', name: { en: 'Glass Shard' } };
    const picker = glass(
      'picker',
      [{ kind: 'feature', option: { choice: 'glass', option: shard.id }, while: { shield: true } }],
      { choices: [{ id: 'glass', type: 'pick', count: 1, from: { types: ['feature'] } }] },
    );
    const choices = { [choiceKey(picker.id, 'glass')]: { entries: [shard.id] } };

    expect(sheetWith(picker, { choices }, [shard]).texts.inactiveFeatures?.en).toBe(
      'Glass picker: Glass Shard (only with a shield)',
    );
  });
});

describe('a condition on the held weapons', () => {
  const blade = (slug: string, base: string, category: string): Entry => ({
    id: `dnd-2024:magic-item:glass-${slug}`,
    type: 'magic-item',
    name: { en: `Glass ${slug}` },
    data: { baseWeapon: `dnd-2024:weapon:${base}`, baseCategory: category },
  });
  const blades = [blade('cudgel', 'club', 'simple'), blade('edge', 'longsword', 'martial')];
  const held = {
    nothing: {},
    'a club': { weapons: ['club'] },
    'a longsword': { weapons: ['longsword'] },
    'a club and a longsword': { weapons: ['club', 'longsword'] },
    'a carried longsword': { owned: ['weapon:longsword'] },
    'a magic club': { equipped: ['magic-item:glass-cudgel'] },
    'a magic longsword': { equipped: ['magic-item:glass-edge'] },
  } satisfies Record<string, Partial<Armored>>;

  function isMetWhile(condition: WornCondition, { owned = [], ...character }: Partial<Armored>) {
    const stride = glass('stride', [{ kind: 'bonus', target: 'speed.walk', amount: 5, while: condition }]);
    const carried = ['feature:glass-stride', ...owned];
    return sheetWith(stride, { ...character, owned: carried }, blades).speed === 35;
  }

  const simple = { only: [{ category: 'simple', range: 'melee' as const }] };

  it.each([
    { weapons: 'none' as const, met: ['nothing', 'a carried longsword'] },
    {
      weapons: 'any' as const,
      met: ['a club', 'a longsword', 'a club and a longsword', 'a magic club', 'a magic longsword'],
    },
    { weapons: simple, met: ['nothing', 'a club', 'a carried longsword', 'a magic club'] },
  ])('counts what is equipped for $weapons', ({ weapons, met }) => {
    const found = Object.entries(held).flatMap(([name, character]) =>
      isMetWhile({ weapons }, character) ? [name] : [],
    );

    expect(found).toEqual(met);
  });

  it.each([
    { name: 'neither', character: {}, expected: false },
    { name: 'a shield', character: { wear: ['shield'] }, expected: true },
    { name: 'a weapon', character: { weapons: ['club'] }, expected: true },
    { name: 'both', character: { wear: ['shield'], weapons: ['club'] }, expected: true },
  ])('with alternatives holds for a shield or a weapon: $name', ({ character, expected }) => {
    expect(isMetWhile({ anyOf: [{ shield: true }, { weapons: 'any' }] }, character)).toBe(expected);
  });

  it('reads the category of a magic weapon whose base is missing', () => {
    const lost: Entry = { ...blade('cudgel', 'lost', 'simple'), tags: ['melee'] };
    const stride = glass('stride', [{ kind: 'bonus', target: 'speed.walk', amount: 5, while: { weapons: simple } }]);
    const speedWith = (weapon: Entry) =>
      sheetWith(stride, { equipped: ['magic-item:glass-cudgel'] }, [weapon]).speed;

    expect(speedWith(lost)).toBe(35);
    expect(speedWith({ ...lost, data: { ...lost.data, baseCategory: 'martial' } })).toBe(30);
  });

  it('names Martial Arts inactive with a weapon that is no Monk weapon', () => {
    const monk = (weapon: string) => sheetOf({ classId: 'monk', weapons: [weapon] });

    expect(monk('club').roll('unarmed-strike').damage![0]!.text).toBe('1d6+3 bludgeoning');
    expect(monk('longsword').roll('unarmed-strike').damage![0]!.text).toBe('3 bludgeoning');
    expect(monk('longsword').texts.inactiveFeatures?.de).toContain(
      'nur ohne Rüstung und Schild und ohne andere Waffen als einfache Nahkampfwaffen oder Nahkampf-Kriegswaffen (Leicht)',
    );
  });

  describe('of a new Monk', () => {
    const soldier = 'dnd-2024:background:soldier';
    const newMonk = (pack: string, further: { id: string; as?: string; quantity?: number }[] = []) => {
      const character = {
        systemId: 'dnd-2024',
        level: 1,
        values: { str: 10, dex: 15, con: 13, int: 8, wis: 14, cha: 12 },
        choices: {
          [choiceKey(soldier, 'ability-scores')]: { assign: { con: 1, str: 2 } },
          [choiceKey(soldier, 'equipment')]: { options: [pack] },
          [choiceKey('dnd-2024:class:monk', 'equipment')]: { options: ['a'] },
        },
        entries: [{ id: 'dnd-2024:class:monk' }, { id: 'dnd-2024:species:human' }, { id: soldier }, ...further],
      };
      const host = testHost();
      const rolls = describeRolls({ character }, host);
      const roll = (id: string) => rolls.find((found) => found.id === id)!;
      return {
        inventory: Object.values(deriveStats(character, host).inventory ?? {}),
        martialArts: {
          damage: roll('unarmed-strike').damage![0]!.text,
          difficulty: roll('unarmed-strike-save').difficulty,
          tone: roll('bonus-unarmed-strike').circumstance?.tone,
        },
      };
    };
    const kept = { damage: '1d6+2 bludgeoning', difficulty: 12, tone: undefined };
    const carried = (inventory: object[], weapon: string) =>
      inventory.find((item) => 'entry' in item && item.entry === `dnd-2024:weapon:${weapon}`);

    it('keeps Martial Arts with a bow of the starting equipment and carries the bow', () => {
      const { inventory, martialArts } = newMonk('a');

      expect(martialArts).toEqual(kept);
      expect(carried(inventory, 'shortbow')).toMatchObject({ equipped: false });
      expect(carried(inventory, 'spear')).toMatchObject({ equipped: true });
    });

    it.each(['greataxe', 'light-crossbow'])('keeps Martial Arts with a bought %s', (weapon) => {
      const { inventory, martialArts } = newMonk('b', [{ id: `dnd-2024:weapon:${weapon}`, as: 'purchased' }]);

      expect(martialArts).toEqual(kept);
      expect(carried(inventory, weapon)).toMatchObject({ equipped: false });
    });

    it('loses Martial Arts when the player equips such a weapon', () => {
      const { martialArts } = newMonk('b', [{ id: 'dnd-2024:weapon:greataxe', as: 'equipped' }]);

      expect(martialArts.tone).toBe('impossible');
    });
  });

  it.each([
    { weapons: [], attack: '1d20+6', damage: '1d8+3 bludgeoning', difficulty: 14, tone: undefined },
    { weapons: ['quarterstaff'], attack: '1d20+6', damage: '1d8+3 bludgeoning', difficulty: 14, tone: undefined },
    { weapons: ['dagger', 'shortsword'], attack: '1d20+6', damage: '1d8+3 bludgeoning', difficulty: 14, tone: undefined },
    { weapons: ['longsword'], attack: '1d20+3', damage: '1 bludgeoning', difficulty: 11, tone: 'impossible' },
    { weapons: ['rapier'], attack: '1d20+3', damage: '1 bludgeoning', difficulty: 11, tone: 'impossible' },
    { weapons: ['whip'], attack: '1d20+3', damage: '1 bludgeoning', difficulty: 11, tone: 'impossible' },
    { weapons: ['shortbow'], attack: '1d20+3', damage: '1 bludgeoning', difficulty: 11, tone: 'impossible' },
    { weapons: ['quarterstaff', 'longsword'], attack: '1d20+3', damage: '1 bludgeoning', difficulty: 11, tone: 'impossible' },
  ])('gives Martial Arts only with Monk weapons, holding $weapons', ({ weapons, attack, damage, difficulty, tone }) => {
    const monk = sheetOf({ classId: 'monk', level: 5, abilities: { str: 10, dex: 16 }, weapons });

    expect({
      attack: monk.roll('unarmed-strike').dice,
      damage: monk.roll('unarmed-strike').damage![0]!.text,
      difficulty: monk.roll('unarmed-strike-save').difficulty,
      tone: monk.roll('bonus-unarmed-strike').circumstance?.tone,
    }).toEqual({ attack, damage, difficulty, tone });
  });
});

describe('a weapon style with a fixed die', () => {
  const edge = glass('edge', [
    {
      kind: 'weapon-style',
      weapons: [{ category: 'simple', range: 'melee' }],
      ability: 'dex',
      die: 8,
      while: { armor: ['none'] },
    },
  ]);

  it.each([
    { wear: [], damage: '1d8+3' },
    { wear: ['leather'], damage: '1d4+2' },
  ])('does $damage wearing $wear', ({ wear, damage }) => {
    const [first] = sheetWith(edge, { wear, weapons: ['club'] }).roll('club-attack').damage!;

    expect(first!.dice).toBe(damage);
  });
});

describe('an unarmed-strike rule', () => {
  const strike = (sheet: ReturnType<typeof sheetOf>) => ({
    attack: sheet.roll('unarmed-strike').dice,
    damage: sheet.roll('unarmed-strike').damage![0]!.text,
    difficulty: sheet.roll('unarmed-strike-save').difficulty,
  });
  const die = (sides: string | number, ability: string, condition: object = {}) => ({
    kind: 'unarmed-strike',
    damage: { die: sides, ability },
    while: condition,
  });

  it.each([
    { wear: [], attack: '1d20+5' },
    { wear: ['shield'], attack: '1d20+4' },
  ])('gives its ability to the attack roll only, wearing $wear', ({ wear, attack }) => {
    const aim = glass('aim', [{ kind: 'unarmed-strike', attack: 'dex', while: { shield: false } }]);

    expect(strike(sheetWith(aim, { wear }))).toEqual({ attack, damage: '3 bludgeoning', difficulty: 12 });
  });

  it.each([
    { name: 'the die when it is better', rule: die(6, 'dex'), str: 18, dex: 16, damage: '1d6+3 bludgeoning' },
    { name: 'the normal damage when the die is worse', rule: die(2, 'dex'), str: 18, dex: 16, damage: '5 bludgeoning' },
    { name: 'the normal damage on a tie', rule: die(3, 'dex'), str: 14, dex: 12, damage: '3 bludgeoning' },
    { name: 'no die of an unknown value', rule: die('glassDie', 'dex'), str: 10, dex: 18, damage: '1 bludgeoning' },
  ])('takes $name and keeps the higher Strength for the attack', ({ rule, str, dex, damage }) => {
    const fists = glass('fists', [{ ...rule, attack: 'dex' }]);
    const attack = 2 + Math.floor((Math.max(str, dex) - 10) / 2);

    const found = strike(sheetWith(fists, { abilities: { str, dex } }));

    expect(found).toMatchObject({ attack: `1d20+${attack}`, damage });
    expect(found.difficulty).toBe(8 + 2 + Math.floor((str - 10) / 2));
  });

  it('changes no attack with a weapon', () => {
    const fists = glass('fists', [{ ...die(12, 'dex'), attack: 'dex' }]);

    const club = sheetWith(fists, { weapons: ['club'] }).roll('club-attack');

    expect([club.dice, club.damage![0]!.dice]).toEqual(['1d20+4', '1d4+2']);
  });

  it('is reported while only another entry or another part of the strike is met', () => {
    const always = glass('always', [die(4, 'str')]);
    const aim = { kind: 'unarmed-strike', attack: 'dex', while: {} };
    const inactiveOf = (entry: Entry, further: Entry[] = []) =>
      sheetWith(
        entry,
        { wear: ['shield'], owned: [entry, ...further].map(({ id }) => id.replace('dnd-2024:', '')) },
        further,
      ).texts.inactiveFeatures?.en;

    expect(inactiveOf(glass('late', [die(10, 'str', { shield: false })]), [always])).toBe(
      'Glass late (only without a shield)',
    );
    expect(inactiveOf(glass('late', [aim, die(10, 'str', { shield: false })]))).toBe(
      'Glass late (only without a shield)',
    );
  });

  it('of one option is reported while only that of another option is met', () => {
    const forms = glass(
      'forms',
      [
        { ...die(4, 'str'), option: { choice: 'glass', option: 'pane' } },
        { ...die(10, 'str', { shield: false }), option: { choice: 'glass', option: 'shard' } },
      ],
      {
        choices: [
          {
            id: 'glass',
            type: 'pick',
            count: 2,
            options: ['pane', 'shard'].map((id) => ({ id, label: { en: id } })),
          },
        ],
      },
    );
    const choices = { [choiceKey(forms.id, 'glass')]: { options: ['pane', 'shard'] } };

    expect(sheetWith(forms, { choices, wear: ['shield'] }).texts.inactiveFeatures?.en).toBe(
      'Glass forms: shard (only without a shield)',
    );
  });

  const bare = { shield: false, weapons: 'none' };
  const training = glass('training', [], {
    data: {
      armorRules: [die(4, 'str'), die(10, 'str', bare)],
      actions: [{ id: 'kick', strike: 'attack', text: { en: 'x' } }],
    },
  });

  it.each([
    { name: 'bare hands', character: {}, damage: '1d10+2' },
    { name: 'a weapon', character: { weapons: ['club'] }, damage: '1d4+2' },
    { name: 'a shield', character: { wear: ['shield'] }, damage: '1d4+2' },
  ])('has a bigger die only without weapon and shield: $name', ({ character, damage }) => {
    const sheet = sheetWith(training, character);

    expect(sheet.roll('unarmed-strike').damage![0]!.dice).toBe(damage);
    expect(sheet.texts.inactiveFeatures).toBeUndefined();
    expect(sheet.roll('bonus-unarmed-strike').circumstance).toBeUndefined();
  });

  it('is reported and blocks while no other one of the entry is met', () => {
    const only = glass('only', [], {
      data: { armorRules: [die(10, 'str', bare)], actions: [{ id: 'kick', strike: 'attack', text: { en: 'x' } }] },
    });
    const sheet = sheetWith(only, { weapons: ['club'] });

    expect(sheet.texts.inactiveFeatures?.en).toBe('Glass only (only without weapon and shield)');
    expect(sheet.roll('bonus-unarmed-strike').circumstance?.tone).toBe('impossible');
  });

  it.each([
    { wear: [], damage: '1d8+3', ability: 'str' },
    { wear: ['shield'], damage: '2 bludgeoning', ability: 'str' },
    { wear: [], damage: '1d8+4', ability: 'wis' },
  ])('lets a monk use $ability for its die, wearing $wear', ({ wear, damage, ability }) => {
    const fists = glass('fists', [die(8, ability, { shield: false })]);
    const monk = { classId: 'monk', wear, abilities: { str: 12, dex: 16, wis: 18 } };

    const found = strike(sheetWith(fists, monk));

    expect(found.damage).toContain(damage);
    expect(found.difficulty).toBe(wear.length > 0 ? 11 : 13);
  });

  it('keeps the flat bonus and damage type of an unarmed value rule', () => {
    const claws: Entry = {
      ...glass('claws', []),
      data: {
        valueRules: [{ kind: 'unarmed', damage: 1, dice: '1d1', damageType: 'force' }],
        armorRules: [die(6, 'str')],
      },
    };

    expect(sheetWith(claws).roll('unarmed-strike').damage![0]!.text).toBe('1d6+3 force');
  });

  it('resolves as it is described, also on a critical hit', () => {
    const character = owning(training);
    const host = testHost({ extra: [training] });
    const described = describeRolls({ character: armored(character) }, host).find(({ id }) => id === 'unarmed-strike')!;
    const damage = { id: 'damage', type: 'damage', dice: '1d1', stat: 'str', data: { unarmed: true } } as Roll;
    const resolveWith = (options: Record<string, boolean>) =>
      resolveRoll({ roll: damage, character: armored(character), options }, host);

    expect(described.damage![0]!.dice).toBe('1d10+2');
    expect(resolveWith({}).dice.map(({ sides }) => sides)).toEqual([10]);
    expect(resolveWith({ critical: true }).dice.map(({ sides }) => sides)).toEqual([10, 10]);
  });
});

describe('armor rules with unreadable parts', () => {
  it.each([
    { kind: 'feature', while: { weapons: 'some' } },
    { kind: 'feature', while: { weapons: { only: [] } } },
    { kind: 'feature', while: { weapons: { only: [{ category: 'simple' }] } } },
    { kind: 'feature', while: { anyOf: [] } },
    { kind: 'feature', while: { anyOf: [{ anyOf: [{ shield: true }] }] } },
    { kind: 'feature', while: {}, option: { choice: 'glass' } },
    { kind: 'weapon-style', weapons: [], ability: 'dex', die: 1, while: {} },
    { kind: 'unarmed-strike', while: {} },
    { kind: 'unarmed-strike', attack: 'luck', damage: { die: 6, ability: 'str' }, while: {} },
    { kind: 'unarmed-strike', damage: { die: 6 }, while: {} },
    { kind: 'max-dexterity', max: 2, while: {} },
  ])('are skipped: %j', (rule) => {
    expect(armorRulesOf(glass('broken', [rule]))).toEqual([]);
  });
});

describe('the text of a condition', () => {
  it.each<{ condition: WornCondition; en: string; de: string }>([
    { condition: { weapons: 'none' }, en: 'only without a weapon', de: 'nur ohne Waffe' },
    { condition: { weapons: 'any' }, en: 'only with a weapon', de: 'nur mit Waffe' },
    { condition: { weapons: 'none', shield: false }, en: 'only without weapon and shield', de: 'nur ohne Waffe und Schild' },
    {
      condition: { armor: ['none'], weapons: 'none', shield: false },
      en: 'only without armor, weapon and shield',
      de: 'nur ohne Rüstung, Waffe und Schild',
    },
    {
      condition: {
        weapons: {
          only: [
            { category: 'simple', range: 'ranged' },
            { category: 'martial', range: 'melee', property: 'light' },
          ],
        },
      },
      en: 'only without weapons other than Simple Ranged weapons or Martial Melee weapons (Light)',
      de: 'nur ohne andere Waffen als einfache Fernkampfwaffen oder Nahkampf-Kriegswaffen (Leicht)',
    },
    {
      condition: { armor: ['none'], anyOf: [{ shield: true }, { weapons: 'any' }] },
      en: 'only without armor and either with a shield or with a weapon',
      de: 'nur ohne Rüstung und entweder mit Schild oder mit Waffe',
    },
  ])('is $en', ({ condition, en, de }) => {
    expect([conditionText(condition, 'en'), conditionText(condition, 'de')]).toEqual([en, de]);
  });
});
