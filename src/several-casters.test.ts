import { readFileSync } from 'node:fs';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { validateChoices } from './choices';
import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { multiclassSpellSlots } from './tables';
import { tablesOf } from './test/book-tables';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';
import { packEntries } from './test/pack';
import { ofType } from './test/play-every-subclass';
import { options, validateStep } from './workflow';

type Blocks = Parameters<typeof leveled>[0];

const host = testHost();
const id = (local: string) => `dnd-2024:${local}`;
const spells = (...slugs: string[]) => ({ entries: slugs.map((slug) => id(`spell:${slug}`)) });

function slotsOf(character: CharacterDraft, from = host): number[] {
  const { resources } = deriveStats(character, from);
  const counts = Array.from({ length: 9 }, (_, index) => resources![`spellSlots.level${index + 1}`]?.max ?? 0);
  return counts.slice(0, counts.findLastIndex((count) => count > 0) + 1);
}

function withSpells(blocks: Blocks, picked: Record<string, string[]>, extra: Partial<CharacterDraft> = {}) {
  const choices = Object.entries(picked).map(([key, slugs]) => [id(key), spells(...slugs)]);
  return leveled(blocks, { ...extra, choices: { ...Object.fromEntries(choices), ...extra.choices } });
}

const values = (character: CharacterDraft, from = host) => deriveStats(character, from).values;
const texts = (character: CharacterDraft, from = host) => deriveStats(character, from).texts!;

function rollsOf(character: CharacterDraft, slug: string, from = host) {
  return describeRolls({ character }, from).filter(({ entry }) => entry === id(`spell:${slug}`));
}

const slotColumns = (last: number, slots: readonly number[]) => ({
  track: 'level' as const,
  max: 20,
  steps: [{ at: last, values: Object.fromEntries(slots.map((count, index) => [`spellSlots.level${index + 1}`, count])) }],
});

const lampClass = (data: object = {}): Entry => ({
  id: 'demo:class:lamp-weaver',
  type: 'class',
  name: { en: 'Lamp Weaver', de: 'Lampenweber' },
  data: { hitDie: 6, savingThrows: ['int', 'wis'], spellcastingAbility: 'int', ...data },
  progression: slotColumns(1, [2]),
});

const lampSubclass = (data: object = {}): Entry => ({
  id: 'demo:subclass:lamp-bearer',
  type: 'subclass',
  name: { en: 'Lamp Bearer', de: 'Lampenträger' },
  data: { class: id('class:fighter'), spellcastingAbility: 'int', casterLevels: 'third', ...data },
  progression: slotColumns(3, [2]),
});
const lampBearer = { [`${id('class:fighter')}#subclass`]: { entries: ['demo:subclass:lamp-bearer'] } };

describe('the table of the spell slots for several classes', () => {
  it.each(['en', 'de'])('is that of the SRD, in %s', (locale) => {
    const chapter = readFileSync(`${import.meta.dirname}/../srd/book/${locale}/03-character-creation.md`, 'utf8');
    const section = chapter.slice(chapter.indexOf('{#multiclassing}'));
    const table = tablesOf('multiclassing', section).find(({ head }) => head.join() === `${head[0]},1,2,3,4,5,6,7,8,9`)!;

    expect(table.body.map(([level]) => Number(level))).toEqual(multiclassSpellSlots.map((_, index) => index + 1));
    expect(table.body.map((row) => row.slice(1).filter((cell) => /^\d+$/.test(cell)).map(Number))).toEqual(
      multiclassSpellSlots,
    );
  });
});

describe('the spell slots', () => {
  it('are 4/3/2 for the Ranger 4 / Sorcerer 3 of the SRD, in either order', () => {
    expect(slotsOf(leveled([['ranger', 4], ['sorcerer', 3]]))).toEqual([4, 3, 2]);
    expect(slotsOf(leveled([['sorcerer', 3], ['ranger', 4]]))).toEqual([4, 3, 2]);
  });

  it('are those of the only class with Spellcasting', () => {
    expect(slotsOf(leveled([['fighter', 3], ['paladin', 5]]))).toEqual([4, 2]);
    expect(slotsOf(leveled([['wizard', 3], ['barbarian', 4]]))).toEqual([4, 2]);
    expect(slotsOf(leveled([['paladin', 3], ['warlock', 5]]))).toEqual([3]);
  });

  it.each([
    [[['cleric', 1], ['wizard', 1]], [3]],
    [[['bard', 10], ['druid', 10]], [4, 3, 3, 3, 3, 2, 2, 1, 1]],
    [[['paladin', 1], ['cleric', 1]], [3]],
    [[['paladin', 3], ['ranger', 2]], [4, 2]],
    [[['paladin', 1], ['ranger', 1]], [2]],
    [[['paladin', 5], ['ranger', 1], ['wizard', 1], ['fighter', 2]], [4, 3]],
  ] as [Blocks, number[]][])('add up the levels of %j', (blocks, slots) => {
    expect(slotsOf(leveled(blocks))).toEqual(slots);
  });

  it('count a third of the levels of an invented subclass, rounded down', () => {
    const extra = testHost({ extra: [lampSubclass()] });
    const of = (levels: number) => leveled([['fighter', levels], ['wizard', 3]], { choices: lampBearer });

    expect(slotsOf(of(5), extra)).toEqual([4, 3]);
    expect(slotsOf(of(6), extra)).toEqual([4, 3, 2]);
    expect(slotsOf(leveled([['fighter', 6]], { choices: lampBearer }), extra)).toEqual([2]);
  });

  it('are grouped with the spells, also at a level of which no spell can be chosen', () => {
    const { groups } = deriveStats(leveled([['ranger', 4], ['sorcerer', 3]]), host);

    expect(groups!.filter(({ resources }) => resources).map((group) => group.resources)).toEqual([
      ['spellSlots.level1'],
      ['spellSlots.level2'],
      ['spellSlots.level3'],
    ]);
  });
});

describe('a class whose pack does not say how its levels count', () => {
  const old = testHost({ extra: [lampClass()] });
  const lamp = 'demo:class:lamp-weaver';

  it('has its own slots as the only class with Spellcasting', () => {
    expect(slotsOf(leveled([[lamp, 3]]), old)).toEqual([2]);
    expect(slotsOf(leveled([[lamp, 3], ['fighter', 2]]), old)).toEqual([2]);
    expect(texts(leveled([[lamp, 3], ['warlock', 2]]), old).withoutCasterLevels).toBeUndefined();
  });

  it('is named beside another one, and no slots are guessed', () => {
    const character = leveled([['wizard', 3], [lamp, 2]]);

    expect(slotsOf(character, old)).toEqual([]);
    expect(texts(character, old).withoutCasterLevels).toEqual({
      en: expect.stringContaining('Lamp Weaver') as string,
      de: expect.stringContaining('Lampenweber') as string,
    });
    expect(texts(character, old).withoutCasterLevels!.en).not.toContain('Wizard');
  });

  it('counts once the pack says it', () => {
    const current = testHost({ extra: [lampClass({ casterLevels: 'full' })] });

    expect(slotsOf(leveled([['wizard', 3], [lamp, 2]]), current)).toEqual([4, 3, 2]);
  });
});

describe('Pact Magic', () => {
  it('is a resource of its own beside the slots', () => {
    const character = leveled([['warlock', 3], ['sorcerer', 3]]);
    const { resources, groups } = deriveStats(character, host);

    expect(slotsOf(character)).toEqual([4, 2]);
    expect(resources!.pactSlots).toEqual({ max: 2, recharge: 'short-rest' });
    expect(groups!.find((group) => group.id === 'spell-level-2')!.resources).toEqual(['spellSlots.level2', 'pactSlots']);
  });

  it('says that both kinds of slots cast the spells of all classes, only when there are both', () => {
    expect(texts(leveled([['warlock', 3], ['paladin', 1]])).sharedSpellSlots!.en).toContain('all your classes');
    expect(texts(leveled([['warlock', 5]])).sharedSpellSlots).toBeUndefined();
    expect(texts(leveled([['warlock', 3], ['fighter', 1]])).sharedSpellSlots).toBeUndefined();
    expect(texts(leveled([['wizard', 3], ['cleric', 1]])).sharedSpellSlots).toBeUndefined();
  });
});

const abilities = { str: 10, dex: 14, con: 12, int: 18, wis: 16, cha: 13 };

describe('the values of each class', () => {
  const character = leveled([['cleric', 3], ['wizard', 1], ['bard', 1], ['sorcerer', 1]], { values: abilities });

  it('are those of its spellcasting ability', () => {
    expect(values(character)).toMatchObject({
      spellSaveDc: 14,
      spellAttack: 6,
      'spellSaveDc.int': 15,
      'spellAttack.int': 7,
      'spellSaveDc.cha': 12,
      'spellAttack.cha': 4,
    });
    expect(values(character)).not.toHaveProperty(['spellSaveDc.wis']);
  });

  it('name their classes, and classes with the same ability share them', () => {
    const { spellcastingClasses, 'spellcastingClasses.int': int, 'spellcastingClasses.cha': cha } = texts(character);

    expect([spellcastingClasses, int, cha]).toEqual([
      { en: 'Cleric', de: 'Kleriker' },
      { en: 'Wizard', de: 'Magier' },
      { en: 'Bard, Sorcerer', de: 'Barde, Zauberer' },
    ]);
    expect(texts(character).spellcastingByClass!.en!.split('\n')).toEqual([
      'Cleric: save DC 14, spell attack +6 (WIS)',
      'Wizard: save DC 15, spell attack +7 (INT)',
      'Bard: save DC 12, spell attack +4 (CHA)',
      'Sorcerer: save DC 12, spell attack +4 (CHA)',
    ]);
  });

  it('can each be rolled', () => {
    const rolls = describeRolls({ character }, host).filter((roll) => roll.id.startsWith('spell-attack'));

    expect(rolls.map(({ id: rollId, label, dice, stat }) => [rollId, label, dice, stat])).toEqual([
      ['spell-attack', 'Spell Attack (Cleric)', '1d20+6', 'WIS'],
      ['spell-attack-int', 'Spell Attack (Wizard)', '1d20+7', 'INT'],
      ['spell-attack-cha', 'Spell Attack (Bard, Sorcerer)', '1d20+4', 'CHA'],
    ]);
  });

  it('are those of the first class that casts, not of the first class', () => {
    const later = leveled([['fighter', 2], ['wizard', 2], ['cleric', 1]], { values: abilities });

    expect(values(later)).toMatchObject({ spellSaveDc: 15, 'spellSaveDc.wis': 14 });
  });

  it('follow an override and a condition', () => {
    const blocks: Blocks = [['cleric', 1], ['wizard', 1]];
    const picked = { 'class:wizard#prepared-spells-1': ['charm-person'], 'class:wizard#cantrips-1': ['fire-bolt'] };
    const changed = (play: CharacterDraft['play']) => withSpells(blocks, picked, { values: abilities, play });
    const overridden = changed({ overrides: { 'spellSaveDc.int': 19 } });
    const exhausted = changed({ conditions: { [id('rule:exhaustion')]: 1 } });

    expect(values(overridden)).toMatchObject({ 'spellSaveDc.int': 19, spellSaveDc: 13 });
    expect(rollsOf(overridden, 'charm-person')[0]!.difficulty).toBe(19);
    expect(values(exhausted)).toMatchObject({ 'spellAttack.int': 4, 'spellSaveDc.int': 14 });
    expect(rollsOf(exhausted, 'fire-bolt')[0]!.modifier).toBe(4);
  });

  it('all ignore an override of the Proficiency Bonus, as those of one class do', () => {
    const changed = (blocks: Blocks) =>
      values(leveled(blocks, { values: abilities, play: { overrides: { proficiencyBonus: 5 } } }));

    expect(changed([['cleric', 1]])).toMatchObject({ spellSaveDc: 13 });
    expect(changed([['cleric', 1], ['wizard', 1]])).toMatchObject({ spellSaveDc: 13, 'spellSaveDc.int': 14 });
  });

  it('are none of their own for one class', () => {
    for (const { id: classId } of ofType(packEntries, 'class')) {
      const single = deriveStats(leveled([[classId, 20]]), host);
      const added = [...Object.keys(single.values), ...Object.keys(single.texts!)].filter((key) =>
        /^(spellcastingClasses|spellcastingByClass|sharedSpellSlots|withoutCasterLevels|spell(SaveDc|Attack)\.|spellcastingModifier\.)/.test(
          key,
        ),
      );
      expect([classId, added]).toEqual([classId, []]);
    }
  });
});

describe('a spell of one class', () => {
  it('uses the ability of that class, also when that of another class is better', () => {
    const character = withSpells(
      [['wizard', 3], ['cleric', 1]],
      { 'class:cleric#cantrips-1': ['sacred-flame'], 'class:wizard#cantrips-1': ['fire-bolt'] },
      { values: abilities },
    );

    expect(rollsOf(character, 'sacred-flame')).toMatchObject([
      { id: 'sacred-flame-save', difficulty: 13, label: 'Sacred Flame' },
      { type: 'damage' },
    ]);
    expect(rollsOf(character, 'fire-bolt')).toMatchObject([{ modifier: 6 }]);
  });

  it('is not cast through a spellbook that only holds it', () => {
    const character = withSpells(
      [['wizard', 1], ['druid', 1]],
      { 'class:wizard#spellbook-1': ['charm-person'], 'class:druid#prepared-spells-1': ['charm-person'] },
      { values: abilities },
    );

    expect(rollsOf(character, 'charm-person')).toMatchObject([{ difficulty: 13, label: 'Charm Person' }]);
  });
});

describe('a spell of two classes', () => {
  const blocks: Blocks = [['cleric', 1], ['druid', 1], ['wizard', 2]];
  const character = withSpells(
    blocks,
    {
      'class:druid#prepared-spells-1': ['charm-person', 'cure-wounds', 'fog-cloud'],
      'class:cleric#prepared-spells-1': ['cure-wounds'],
      'class:wizard#prepared-spells-1': ['charm-person', 'fog-cloud'],
      'class:druid#cantrips-1': ['poison-spray'],
      'class:wizard#cantrips-1': ['poison-spray', 'true-strike'],
    },
    { values: abilities },
  );

  it('is listed once and has a line with the ability of each class', () => {
    const listed = deriveStats(character, host).entries!.filter((entry) => entry.id === id('spell:charm-person'));

    expect(listed).toHaveLength(1);
    expect(rollsOf(character, 'charm-person').map(({ label, difficulty }) => [label, difficulty])).toEqual([
      ['Charm Person (Druid)', 13],
      ['Charm Person (Wizard)', 14],
    ]);
    expect(rollsOf(character, 'poison-spray').map(({ id: rollId, modifier }) => [rollId, modifier])).toEqual([
      ['poison-spray-attack-druid', 5],
      ['poison-spray-attack-wizard', 6],
    ]);
  });

  it('names both classes also without a roll', () => {
    expect(rollsOf(character, 'fog-cloud').map(({ label, text, dice }) => [label, text, dice])).toEqual([
      ['Druid', 'WIS', undefined],
      ['Wizard', 'INT', undefined],
    ]);
  });

  it('heals for each class, and only one of both', () => {
    const rolls = rollsOf(character, 'cure-wounds');

    expect(rolls.map(({ label, text, alternative }) => [label, text, alternative])).toEqual([
      ['Cure Wounds (Cleric)', '2d8+3 healing', undefined],
      ['Cure Wounds (Druid)', '2d8+3 healing', true],
    ]);
  });

  it('deals its damage once per saving throw', () => {
    const both = withSpells(
      [['druid', 1], ['wizard', 1]],
      { 'class:druid#prepared-spells-1': ['ice-knife'], 'class:wizard#prepared-spells-1': ['ice-knife'] },
      { values: abilities },
    );
    const rolls = rollsOf(both, 'ice-knife').map(({ label, type, damage }) => [label, type, damage!.map(({ text }) => text)]);

    expect(rolls).toEqual([
      ['Ice Knife (Druid)', 'attack', ['1d10 piercing']],
      ['Ice Knife (Druid)', 'save', ['2d6 cold']],
      ['Ice Knife (Wizard)', 'attack', ['1d10 piercing']],
      ['Ice Knife (Wizard)', 'save', ['2d6 cold']],
    ]);
  });

  it('deals at each of several saving throws only the damage of that one', () => {
    const symbol = { 'class:cleric#prepared-spells-1': ['symbol'], 'class:wizard#prepared-spells-1': ['symbol'] };
    const both = withSpells([['cleric', 1], ['wizard', 1]], symbol, { values: abilities });
    const rolls = rollsOf(both, 'symbol').map(({ label, onSuccess, damage }) => [label, onSuccess, damage?.map(({ text }) => text)]);

    expect(rolls.slice(0, 6)).toEqual([
      ['Death (Cleric)', 'half', ['10d10 necrotic']],
      ['Pain (Cleric)', 'none', []],
      ['Discord (Cleric)', 'none', []],
      ['Fear (Cleric)', 'none', []],
      ['Sleep (Cleric)', 'none', []],
      ['Stunning (Cleric)', 'none', []],
    ]);
    expect(rolls).toHaveLength(12);
  });

  it('is an action of each class', () => {
    const rows = deriveStats(character, host).actions!.filter(({ entry }) => entry === id('spell:poison-spray'));

    expect(rows.map(({ label, rolls }) => [label!.en, label!.de, rolls])).toEqual([
      ['Poison Spray (Druid)', expect.stringContaining('(Druide)'), ['poison-spray-attack-druid']],
      ['Poison Spray (Wizard)', expect.stringContaining('(Magier)'), ['poison-spray-attack-wizard']],
    ]);
  });

  it('attacks with a weapon for each class', () => {
    const both = withSpells(
      [['wizard', 1], ['bard', 1]],
      { 'class:wizard#cantrips-1': ['true-strike'], 'class:bard#cantrips-1': ['true-strike'] },
      { values: abilities },
    );
    both.entries.push({ id: id('weapon:dagger'), as: 'equipped' });
    const attacks = describeRolls({ character: both }, host).filter(({ label }) => label?.includes('True Strike'));
    const rows = deriveStats(both, host).actions!.filter(({ entry }) => entry === id('spell:true-strike'));

    expect(attacks.map(({ label, modifier }) => [label, modifier])).toEqual([
      ['Dagger (True Strike) (Wizard)', 6],
      ['Dagger (True Strike) (Bard)', 3],
    ]);
    expect(rows.map(({ rolls }) => rolls)).toEqual(attacks.map((attack) => [attack.id]));
  });

  it('has a feature of a class only through this class', () => {
    const potent = withSpells(
      [['druid', 7], ['wizard', 1]],
      { 'class:druid#cantrips-1': ['poison-spray'], 'class:wizard#cantrips-1': ['poison-spray'] },
      {
        values: abilities,
        choices: { [id('feature:druid-elemental-fury#elemental-fury')]: { options: ['potent-spellcasting'] } },
      },
    );
    const { [id('class:druid#cantrips-1')]: _, ...choices } = potent.choices;
    const damages = (draft: CharacterDraft) =>
      rollsOf(draft, 'poison-spray').map(({ damage }) => damage!.map(({ dice }) => dice).join());

    expect(damages(potent)).toEqual(['2d12+3', '2d12']);
    expect(damages({ ...potent, choices })).toEqual(['2d12']);
  });
});

describe('a spell of a feat or species', () => {
  it('keeps its own ability beside several classes', () => {
    const character = leveled([['cleric', 1], ['wizard', 1]], {
      values: abilities,
      entries: [{ id: id('class:cleric') }, { id: id('species:tiefling') }],
      choices: {
        'level-up@2#class': { entries: [id('class:wizard')] },
        [id('species:tiefling#legacy')]: { options: ['infernal'] },
        [id('species:tiefling#spellcasting-ability')]: { options: ['cha'] },
      },
    });

    expect(rollsOf(character, 'fire-bolt')).toMatchObject([{ modifier: 3, label: 'Fire Bolt' }]);
  });

  const cantrips = { 'class:druid#cantrips-1': ['poison-spray'], 'class:wizard#cantrips-1': ['poison-spray'] };
  const linesOf = (extra: Partial<CharacterDraft>) =>
    rollsOf(withSpells([['druid', 1], ['wizard', 1]], cantrips, { values: abilities, ...extra }), 'poison-spray')
      .filter(({ type }) => type === 'attack')
      .map(({ label, modifier }) => [label, modifier]);
  const ofClasses = [['Poison Spray (Druid)', 5], ['Poison Spray (Wizard)', 6]];

  it('has a line of its own when two classes have the same spell', () => {
    const lines = linesOf({
      entries: [{ id: id('class:druid') }, { id: id('species:tiefling') }],
      choices: {
        [id('species:tiefling#legacy')]: { options: ['abyssal'] },
        [id('species:tiefling#spellcasting-ability')]: { options: ['cha'] },
      },
    });

    expect(lines).toHaveLength(3);
    expect(lines).toEqual(expect.arrayContaining([...ofClasses, ['Poison Spray (Tiefling)', 3]]));
  });

  it('gets no bonus of a class in this line', () => {
    const character = withSpells([['druid', 15], ['wizard', 1]], cantrips, {
      values: abilities,
      entries: [{ id: id('class:druid') }, { id: id('species:tiefling') }],
      choices: {
        [id('feature:druid-elemental-fury#elemental-fury')]: { options: ['potent-spellcasting'] },
        [id('species:tiefling#legacy')]: { options: ['abyssal'] },
        [id('species:tiefling#spellcasting-ability')]: { options: ['cha'] },
      },
    });
    const rows = deriveStats(character, host).actions!.filter(({ entry }) => entry === id('spell:poison-spray'));

    expect(Object.fromEntries(rollsOf(character, 'poison-spray').map(({ label, damage }) => [label, damage![0]!.text]))).toEqual({
      'Poison Spray (Druid)': '3d12+3 poison',
      'Poison Spray (Wizard)': '3d12 poison',
      'Poison Spray (Tiefling)': '3d12 poison',
    });
    expect(Object.fromEntries(rows.map(({ label, range }) => [label.en, range!.en]))).toEqual({
      'Poison Spray (Druid)': '330 ft.',
      'Poison Spray (Wizard)': '30 ft.',
      'Poison Spray (Tiefling)': '30 ft.',
    });
  });

  describe('with the feature of a class for the cantrips of its list', () => {
    const potentCantrips = (classId: string, feat: string, picked: string[], from = host) => {
      const plain = leveled([[classId, 16], ['fighter', 4]], {
        values: abilities,
        choices: {
          [`${feat}#cantrips`]: spells(...picked),
          [`${feat}#spellcasting-ability`]: { options: ['wis'] },
          [id('feature:druid-elemental-fury#elemental-fury')]: { options: ['potent-spellcasting'] },
          [id('feature:cleric-blessed-strikes#blessed-strikes')]: { options: ['potent-spellcasting'] },
        },
      });
      const character = { ...plain, entries: [...plain.entries, { id: feat }] };
      const actions = deriveStats(character, from).actions!;
      return Object.fromEntries(
        picked.map((slug) => {
          const [damage] = rollsOf(character, slug, from).flatMap((roll) =>
            roll.type === 'damage' ? [roll.text] : (roll.damage ?? []).map(({ text }) => text),
          );
          const range = actions.find(({ entry }) => entry === id(`spell:${slug}`))?.range?.en;
          return [slug, [damage, range]];
        }),
      );
    };

    it.each([
      {
        classId: 'druid',
        feat: 'magic-initiate-druid',
        spells: { 'poison-spray': ['4d12+3 poison', '330 ft.'], 'produce-flame': ['4d8+3 fire', 'Self'] },
      },
      {
        classId: 'druid',
        feat: 'magic-initiate-wizard',
        spells: { 'poison-spray': ['4d12 poison', '30 ft.'], 'fire-bolt': ['4d10 fire', '120 ft.'] },
      },
      { classId: 'cleric', feat: 'magic-initiate-cleric', spells: { 'sacred-flame': ['4d8+3 radiant', '60 ft.'] } },
      { classId: 'cleric', feat: 'magic-initiate-wizard', spells: { 'fire-bolt': ['4d10 fire', '120 ft.'] } },
    ])('adds it to a $classId with the cantrips of $feat only from its list', ({ classId, feat, spells: rows }) => {
      expect(potentCantrips(classId, id(`feat:${feat}`), Object.keys(rows))).toEqual(rows);
    });

    it('adds it to the cantrips of a feat of a content pack with the list of the class', () => {
      const magicInitiate = packEntries.find((entry) => entry.id === id('feat:magic-initiate-druid'))!;
      const glade = (spellList: string): Entry => ({
        ...magicInitiate,
        id: 'demo:feat:glade-whisper',
        name: { en: 'Glade Whisper', de: 'Lichtungsflüstern' },
        data: { ...magicInitiate.data, spellList },
      });
      const damageWith = (spellList: string) =>
        potentCantrips('druid', 'demo:feat:glade-whisper', ['poison-spray'], testHost({ extra: [glade(spellList)] }));

      expect(damageWith('druid')).toEqual({ 'poison-spray': ['4d12+3 poison', '330 ft.'] });
      expect(damageWith('wizard')).toEqual({ 'poison-spray': ['4d12 poison', '30 ft.'] });
    });
  });

  it('counts for the first class when no entry gives it', () => {
    expect(linesOf({ entries: [{ id: id('class:druid') }, { id: id('spell:poison-spray') }] })).toEqual(ofClasses);
  });
});

describe('the spells that a class can choose', () => {
  const blocks: Blocks = [['ranger', 4], ['sorcerer', 3]];
  const offeredIn = (character: CharacterDraft, workflow = 'create') =>
    options({ workflow, step: 'spells', character }, host).choices ?? [];

  function levelsOf(character: CharacterDraft, prefix: string) {
    const found = offeredIn(character).filter(({ key }) => key.startsWith(id(prefix)));
    return [...new Set(found.map(({ choice }) => (choice.type === 'pick' ? choice.from?.anyTags?.join() : undefined)))];
  }
  function countOf(character: CharacterDraft, prefix: string) {
    return offeredIn(character)
      .filter(({ key }) => key.startsWith(id(prefix)))
      .reduce((total, { choice }) => total + (choice.type === 'pick' ? Number(choice.count) : 0), 0);
  }

  it('do not name what an invocation of another class gives', () => {
    const character = leveled([['wizard', 1], ['warlock', 1]], {
      choices: { [id('class:warlock#eldritch-invocations-1')]: { entries: [id('feature:warlock-armor-of-shadows')] } },
    });
    const { states } = options({ workflow: 'create', step: 'spells', character }, host);

    expect(deriveStats(character, host).entries!.map((entry) => entry.id)).toContain(id('spell:mage-armor'));
    expect(JSON.stringify(states)).not.toMatch(/mage-armor/);
  });

  it('are those of the SRD example, five of level 1 for the Ranger and six up to level 2 for the Sorcerer', () => {
    const character = leveled(blocks);

    expect(levelsOf(character, 'class:ranger#prepared')).toEqual(['level-1']);
    expect(levelsOf(character, 'class:sorcerer#prepared')).toEqual(['level-1,level-2']);
    expect(countOf(character, 'class:ranger#prepared')).toBe(5);
    expect(countOf(character, 'class:sorcerer#prepared')).toBe(6);
    expect(countOf(character, 'class:sorcerer#cantrips')).toBe(4);
  });

  it('may be the same for two classes, but not twice for one', () => {
    const issuesOf = (picked: Record<string, string[]>) => {
      const character = withSpells([['cleric', 2], ['druid', 2]], picked, { values: abilities });
      return validateStep({ workflow: 'create', step: 'spells', character }, host)
        .filter(({ code }) => code === 'not-allowed')
        .map(({ choice }) => choice);
    };

    expect(
      issuesOf({
        'class:cleric#prepared-spells-1': ['cure-wounds', 'detect-magic'],
        'class:druid#prepared-spells-1': ['cure-wounds', 'detect-magic'],
        'class:cleric#cantrips-1': ['guidance'],
        'class:druid#cantrips-1': ['guidance'],
      }),
    ).toEqual([]);
    expect(
      issuesOf({
        'class:cleric#prepared-spells-1': ['cure-wounds'],
        'class:cleric#prepared-spells-2': ['cure-wounds'],
      }),
    ).not.toEqual([]);
  });

  it('are not marked as known because of another class', () => {
    const character = withSpells(
      [['cleric', 1], ['druid', 1]],
      { 'class:cleric#cantrips-1': ['guidance'], 'class:cleric#prepared-spells-1': ['cure-wounds'] },
      { values: abilities },
    );
    const { states = {}, choices = [] } = options({ workflow: 'level-up', step: 'spells', character }, host);
    const ofDruid = choices.filter(({ key }) => key.startsWith(id('class:druid#')));

    expect(ofDruid).not.toEqual([]);
    for (const { key } of ofDruid) {
      expect(JSON.stringify([states[key]?.owned ?? [], states[key]?.limits ?? []])).not.toMatch(/guidance|cure-wounds/);
    }
  });

  it('name the ability of their class', () => {
    const character = leveled(blocks);
    const { states = {} } = options({ workflow: 'create', step: 'spells', character }, host);

    expect(states[id('class:ranger#prepared-spells-1')]!.description).toContain('Wisdom');
    expect(states[id('class:sorcerer#cantrips-1')]!.description).toContain('Charisma');
  });

  it('are asked of the class for an Eldritch Invocation', () => {
    const invocations = id('class:warlock#eldritch-invocations-2');
    const improving = (cantrips: Record<string, string[]>) => {
      const character = withSpells([['warlock', 2], ['sorcerer', 1]], cantrips, {
        values: abilities,
        choices: {
          [invocations]: { entries: [id('feature:warlock-agonizing-blast')] },
          [id('feature:warlock-agonizing-blast#cantrip')]: spells('poison-spray'),
        },
      });
      return validateChoices(character, host).filter(({ choice }) => choice.includes('agonizing-blast'));
    };

    expect(improving({ 'class:warlock#cantrips-1': ['poison-spray'] })).toEqual([]);
    expect(improving({ 'class:sorcerer#cantrips-1': ['poison-spray'] })).not.toEqual([]);
  });

  it('name their class, but not with only one', () => {
    const labelsOf = (character: CharacterDraft) =>
      offeredIn(character).map(({ choice }) => [choice.label!.en, choice.label!.de]);

    expect(labelsOf(leveled(blocks))).toContainEqual(['Cantrips (Sorcerer)', 'Zaubertricks (Zauberer)']);
    expect(labelsOf(leveled([['sorcerer', 3]]))).toContainEqual(['Cantrips', 'Zaubertricks']);
  });
});

describe('a spell with its own DC', () => {
  it.each([9, 17])('keeps the DC 15 of Contact Other Plane for a Warlock %i', (level) => {
    const character = leveled([['warlock', level]], { values: { ...abilities, cha: 18 } });

    expect(rollsOf(character, 'contact-other-plane').map(({ type, difficulty }) => [type, difficulty])).toEqual([
      ['save', 15],
      ['damage', undefined],
    ]);
  });
});
