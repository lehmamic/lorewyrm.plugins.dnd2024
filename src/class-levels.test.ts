import { type CharacterDraft, entryLevelsOf, traceEntries } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { activeCharacter } from './character';
import { classLevels } from './class-levels';
import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { testHost } from './test/characters';
import { pack, packEntries } from './test/pack';
import { ofType } from './test/play-every-subclass';
import { options, validateStep } from './workflow';

const host = testHost();
const id = (local: string) => `dnd-2024:${local}`;
const classId = (slug: string) => id(`class:${slug}`);
const picks = (...locals: string[]) => ({ entries: locals.map(id) });

function leveled(
  blocks: readonly (readonly [string, number])[],
  { choices, ...rest }: Partial<CharacterDraft> = {},
): CharacterDraft {
  const classes = blocks.flatMap(([slug, count]) => Array.from({ length: count }, () => slug));
  const later = classes.flatMap((slug, index) =>
    slug === classes[0] ? [] : [[`level-up@${index + 1}#class`, picks(`class:${slug}`)]],
  );
  return {
    systemId: 'dnd-2024',
    level: classes.length,
    values: { str: 14, dex: 14, con: 14, int: 13, wis: 16, cha: 16 },
    entries: [{ id: classId(classes[0]!) }],
    choices: { ...Object.fromEntries(later), ...choices },
    ...rest,
  };
}

const sheet = (character: CharacterDraft) => deriveStats(character, host);
const idsOf = (character: CharacterDraft) => sheet(character).entries!.map((entry) => entry.id);
const maximum = (character: CharacterDraft, key: string) => sheet(character).resources![key]?.max;
const text = (character: CharacterDraft, key: string) => sheet(character).texts![key];
const clericPaladin = leveled([
  ['cleric', 5],
  ['paladin', 5],
]);

describe('the class of a level', () => {
  it('is declared in the pack as the code reads it', () => {
    expect(entryLevelsOf(pack)).toEqual(classLevels);
  });

  it('is offered by no step yet', () => {
    const { steps } = pack.workflows!.find((workflow) => workflow.id === 'level-up')!;
    const character = leveled([['cleric', 4]]);
    const offered = steps.flatMap(
      ({ id: step }) => options({ workflow: 'level-up', step, character }, host).choices ?? [],
    );

    expect(offered.map(({ key }) => key)).not.toContain('level-up#class');
  });

  it.each([
    ['blocks', clericPaladin],
    [
      'turns',
      leveled([
        ['rogue', 1],
        ['wizard', 2],
        ['rogue', 3],
        ['wizard', 1],
        ['fighter', 1],
      ]),
    ],
    ['the running level-up', leveled([['bard', 3]], { choices: { 'level-up#class': picks('class:monk') } })],
  ])('gives each class the level that the app calculates, with %s', (_, character) => {
    const traced = traceEntries(character, (entry) => host.entries.get(entry), entryLevelsOf(pack));
    const { classByLevel } = activeCharacter(character, host);

    expect(classByLevel).toHaveLength(character.level!);
    for (const found of traced.filter(({ entry }) => entry?.type === 'class')) {
      expect([found.id, classByLevel.filter((entry) => entry.id === found.id).length]).toEqual([found.id, found.level]);
    }
  });

  it('does not count picks of levels that the character does not have', () => {
    const character = { ...clericPaladin, level: 6 };

    expect(text(character, 'classLevels')).toEqual({ en: 'Cleric 5 / Paladin 1', de: 'Kleriker 5 / Paladin 1' });
  });

  it('gives nothing of a class without a level', () => {
    const second = leveled([['fighter', 3]]);
    second.entries.push({ id: classId('wizard') });

    expect(sheet(second)).toEqual(sheet(leveled([['fighter', 3]])));
  });

  it('can always be the first class', () => {
    const levels = Array.from({ length: 19 }, (_, index) => index + 2);
    for (const { id: only } of ofType(packEntries, 'class')) {
      const character = leveled([[only.split(':')[2]!, 20]]);
      const named = Object.fromEntries(levels.map((level) => [`level-up@${level}#class`, { entries: [only] }]));

      expect(sheet({ ...character, choices: named })).toEqual(sheet(character));
    }
  });
});

describe('a character with two classes', () => {
  it('has the features of each class up to its level', () => {
    const ids = idsOf(clericPaladin);

    expect(ids).toContain(id('feature:cleric-sear-undead'));
    expect(ids).not.toContain(id('feature:cleric-blessed-strikes'));
    expect(ids).toContain(id('feature:paladin-extra-attack'));
    expect(ids).not.toContain(id('feature:paladin-aura-of-protection'));
  });

  it('has the subclass and the choices of a class only from its level', () => {
    const offered = (paladin: number) => {
      const character = leveled([
        ['cleric', 5],
        ['paladin', paladin],
      ]);
      const { choices = [] } = options({ workflow: 'create', step: 'class', character }, host);
      return choices.map(({ key }) => key).filter((key) => key.startsWith(classId('paladin')));
    };

    expect(offered(2)).not.toContain(`${classId('paladin')}#subclass`);
    expect(offered(3)).toContain(`${classId('paladin')}#subclass`);
  });

  it('has the Proficiency Bonus and the experience of all its levels', () => {
    const { values } = sheet(
      leveled([
        ['fighter', 3],
        ['rogue', 2],
      ]),
    );

    expect(values.proficiencyBonus).toBe(3);
    expect(values['experience.next']).toBe(14000);
  });

  it('rolls cantrips by the level of the character', () => {
    const damage = (character: CharacterDraft) =>
      describeRolls({ character }, host).find(({ id: roll }) => roll.startsWith('fire-bolt'))?.damage?.[0]?.dice;
    const choices = { [`${classId('wizard')}#cantrips-1`]: picks('spell:fire-bolt') };

    expect(damage(leveled([['wizard', 3]], { choices }))).toBe('1d10');
    expect(
      damage(
        leveled(
          [
            ['wizard', 3],
            ['fighter', 2],
          ],
          { choices },
        ),
      ),
    ).toBe('2d10');
  });

  it('rolls the dice of a feature by its class, and an attack of a cantrip by the character', () => {
    const character = leveled(
      [
        ['druid', 1],
        ['fighter', 4],
      ],
      { choices: { [`${classId('druid')}#cantrips-1`]: picks('spell:shillelagh') } },
    );
    const entries = [...character.entries, { id: id('weapon:club'), as: 'equipped' }];
    const rolls = describeRolls({ character: { ...character, entries } }, host);
    const roll = (rollId: string) => rolls.find((found) => found.id === rollId)!;

    expect(roll('fighter-second-wind-second-wind-damage').text).toBe('1d10+4 healing');
    expect(roll('shillelagh-club-attack').damage![0]!.dice).toBe('1d10+3');
  });

  it('has the full die only at level 1 and then the die of each class', () => {
    const constitution = 2;
    const fighterFirst = leveled([
      ['fighter', 1],
      ['wizard', 2],
    ]);
    const wizardFirst = leveled([
      ['wizard', 2],
      ['fighter', 1],
    ]);

    expect(maximum(fighterFirst, 'hitPoints')).toBe(10 + 4 + 4 + 3 * constitution);
    expect(maximum(wizardFirst, 'hitPoints')).toBe(6 + 4 + 6 + 3 * constitution);
  });

  it('counts a rolled die only as far as the die of that level goes', () => {
    const rolled = (roll: number) =>
      leveled(
        [
          ['fighter', 1],
          ['wizard', 1],
        ],
        {
          choices: {
            'level-up@2#hit-points': { options: ['roll'] },
            'level-up@2#hit-points-roll': { rolls: [roll] },
          },
        },
      );

    expect(maximum(rolled(6), 'hitPoints')).toBe(10 + 6 + 4);
    expect(maximum(rolled(7), 'hitPoints')).toBe(10 + 4 + 4);
  });

  it('has saving throws only of the first class and the other proficiencies of a second one', () => {
    const { values, entries } = sheet(
      leveled([
        ['wizard', 1],
        ['fighter', 1],
      ]),
    );
    const proficiencies = entries!.map((entry) => entry.id).filter((entry) => entry.includes(':proficiency:'));

    expect([values['save.int'], values['save.wis'], values['save.str'], values['save.con']]).toEqual([3, 5, 2, 2]);
    expect(proficiencies.sort()).toEqual(
      ['light-armor', 'martial-weapons', 'medium-armor', 'save-int', 'save-wis', 'shields', 'simple-weapons'].map(
        (slug) => id(`proficiency:${slug}`),
      ),
    );
  });

  it('is proficient with the weapons that a second class names', () => {
    const attack = (character: CharacterDraft) =>
      describeRolls({ character }, host).find(({ id: roll }) => roll === 'greataxe-attack')?.modifier;
    const entries = [{ id: classId('wizard') }, { id: id('weapon:greataxe'), as: 'equipped' }];

    expect(attack(leveled([['wizard', 2]], { entries }))).toBe(2);
    expect(
      attack(
        leveled(
          [
            ['wizard', 1],
            ['fighter', 1],
          ],
          { entries },
        ),
      ),
    ).toBe(4);
  });

  it('chooses the skill of a second Rogue and not the four of a first one', () => {
    const character = leveled([
      ['fighter', 1],
      ['rogue', 1],
    ]);
    const { choices = [] } = options({ workflow: 'create', step: 'class', character }, host);
    const ofRogue = choices.map(({ key }) => key).filter((key) => key.startsWith(classId('rogue')));

    expect(ofRogue).toContain(`${classId('rogue')}#multiclass-skill`);
    expect(ofRogue).not.toContain(`${classId('rogue')}#skills`);
  });
});

describe('the Hit Dice', () => {
  it('are one pool for each kind', () => {
    const { resources, values, texts } = sheet(clericPaladin);

    expect(texts!.hitDice).toEqual({ en: '5d8 + 5d10', de: '5W8 + 5W10' });
    expect(resources).toMatchObject({ 'hitDice.d8': { max: 5 }, 'hitDice.d10': { max: 5 } });
    expect(resources).not.toHaveProperty('hitDice');
    expect(values).toMatchObject({ 'hitDie.d8': 8, 'hitDie.d10': 10 });
  });

  it('of the same kind are counted together', () => {
    const { resources, values, texts } = sheet(
      leveled([
        ['fighter', 5],
        ['paladin', 5],
      ]),
    );

    expect(texts!.hitDice).toEqual({ en: '10d10', de: '10W10' });
    expect(resources!.hitDice).toEqual({ max: 10, recharge: 'long-rest' });
    expect(values['hitDie.sides']).toBe(10);
  });

  it('can each be spent in a short rest', () => {
    const rest = pack.sheet!.rests!.find((candidate) => candidate.id === 'short-rest')!;
    const kinds = new Set(ofType(packEntries, 'class').map(({ data }) => (data as { hitDie: number }).hitDie));

    expect(rest.spends!.map(({ resource }) => resource).sort()).toEqual(
      ['hitDice', ...[...kinds].map((sides) => `hitDice.d${sides}`)].sort(),
    );
    expect(rest.spends!.map(({ sides }) => sides).sort()).toEqual(
      ['hitDie.sides', ...[...kinds].map((sides) => `hitDie.d${sides}`)].sort(),
    );
  });
});

describe('a level in a condition or formula', () => {
  const invocations = `${classId('warlock')}#eldritch-invocations-2`;
  const lockOf = (character: CharacterDraft, option: string) => {
    const { states = {} } = options({ workflow: 'create', step: 'class', character }, host);
    return states[invocations]?.limits?.find(({ max, options: ids }) => max === 0 && ids.includes(option))?.reason;
  };
  const thirstingBlade = id('feature:warlock-thirsting-blade');
  const choices = {
    [`${classId('warlock')}#eldritch-invocations-1`]: picks('feature:warlock-pact-of-the-blade'),
  };

  it('is that of the Warlock for an Eldritch Invocation', () => {
    const reason = lockOf(
      leveled(
        [
          ['fighter', 4],
          ['warlock', 4],
        ],
        { choices },
      ),
      thirstingBlade,
    );

    expect(reason).toContain('Warlock level 5');
    expect(
      lockOf(
        leveled(
          [
            ['fighter', 4],
            ['warlock', 5],
          ],
          { choices },
        ),
        thirstingBlade,
      ),
    ).toBeUndefined();
    expect(lockOf(leveled([['warlock', 4]], { choices }), thirstingBlade)).toMatch(/^From level 5/);
  });

  it('is refused when only the character has it', () => {
    const picked = { ...choices, [invocations]: picks('feature:warlock-thirsting-blade') };
    const issues = (warlock: number) => {
      const character = leveled(
        [
          ['fighter', 5],
          ['warlock', warlock],
        ],
        { choices: picked },
      );
      return validateStep({ workflow: 'create', step: 'class', character }, host).filter(
        ({ choice, code }) => choice === invocations && code === 'prerequisite-unmet',
      );
    };

    expect(issues(4)).toHaveLength(1);
    expect(issues(5)).toEqual([]);
  });

  it('is that of the class for a feature', () => {
    const character = leveled([
      ['fighter', 5],
      ['paladin', 3],
    ]);

    expect(maximum(character, 'layOnHands')).toBe(15);
    expect(maximum(leveled([['paladin', 8]]), 'layOnHands')).toBe(40);
  });

  it('is that of the class for a feature of its subclass', () => {
    const resilient = { [`${classId('sorcerer')}#subclass`]: picks('subclass:draconic-sorcery') };
    const blocks = [
      ['fighter', 2],
      ['sorcerer', 4],
    ] as const;

    expect(maximum(leveled(blocks, { choices: resilient }), 'hitPoints')).toBe(
      maximum(leveled(blocks), 'hitPoints')! + 4,
    );
  });

  it('is that of the character for a species and a magic item', () => {
    const entries = [{ id: classId('fighter') }, { id: id('species:dwarf') }];
    const axe = { entry: id('magic-item:berserker-axe'), quantity: 1, equipped: true, states: { attuned: true } };
    const character = leveled([
      ['fighter', 3],
      ['wizard', 2],
    ]);
    const before = maximum(character, 'hitPoints')!;

    expect(maximum({ ...character, entries }, 'hitPoints')).toBe(before + 5);
    expect(maximum({ ...character, play: { inventory: { axe } } }, 'hitPoints')).toBe(before + 5);
  });

  it('is that of the character for a feat, also when a class gives it', () => {
    const character = leveled([
      ['fighter', 2],
      ['rogue', 4],
    ]);
    const key = `${classId('rogue')}#feat-4`;
    const { states = {} } = options({ workflow: 'create', step: 'class', character }, host);
    const locked = (states[key]?.limits ?? []).filter(({ max }) => max === 0).flatMap(({ options: ids }) => ids);

    expect(states).toHaveProperty([key]);
    expect(locked).not.toContain(id('feat:ability-score-improvement'));
  });
});

describe('a feature that two classes have', () => {
  it('does not count twice as an Extra Attack', () => {
    const attacks = (character: CharacterDraft) =>
      sheet(character)
        .actions!.filter(({ label }) => /attack/i.test(label.en!))
        .map(({ id: action }) => action);
    const one = leveled([['fighter', 5]]);
    const two = leveled([
      ['fighter', 5],
      ['paladin', 5],
    ]);

    expect(idsOf(two)).toEqual(
      expect.arrayContaining([id('feature:fighter-extra-attack'), id('feature:paladin-extra-attack')]),
    );
    expect(attacks(two)).toEqual(attacks(one));
  });

  it('gives only the best Armor Class', () => {
    const armorClass = (blocks: Parameters<typeof leveled>[0], values: Record<string, number>) =>
      sheet(leveled(blocks, { values: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10, ...values } })).values
        .armorClass;
    const both = [
      ['barbarian', 1],
      ['monk', 1],
    ] as const;

    expect(armorClass(both, { con: 14, wis: 18 })).toBe(10 + 2 + 4);
    expect(armorClass(both, { con: 18, wis: 14 })).toBe(10 + 2 + 4);
  });

  it('has uses of its own of Channel Divinity for each class', () => {
    const { resources, actions } = sheet(clericPaladin);
    const resourceOf = (action: string) => actions!.find((candidate) => candidate.id === action)?.resource;

    expect(resources).toMatchObject({
      channelDivinity: { max: 2, recharges: expect.arrayContaining([{ rest: 'short-rest', amount: 1 }]) },
      'channelDivinity.paladin': { max: 2, recharges: expect.arrayContaining([{ rest: 'short-rest', amount: 1 }]) },
    });
    expect(resourceOf('cleric-channel-divinity-turn-undead')).toBe('channelDivinity');
    expect(resourceOf('paladin-channel-divinity-divine-sense')).toBe('channelDivinity.paladin');
  });

  it('keeps its uses when another class gets the same ones later', () => {
    const before = leveled([
      ['cleric', 1],
      ['paladin', 3],
    ]);
    const after = leveled([
      ['cleric', 1],
      ['paladin', 3],
      ['cleric', 1],
    ]);

    expect(Object.keys(sheet(before).resources!).filter((key) => key.startsWith('channel'))).toEqual([
      'channelDivinity',
    ]);
    expect(
      Object.keys(sheet(after).resources!)
        .filter((key) => key.startsWith('channel'))
        .sort(),
    ).toEqual(['channelDivinity', 'channelDivinity.cleric']);
  });
});

describe('the sheet of a character with two classes', () => {
  it('names each class with its level and has a group for it', () => {
    const { groups, texts } = sheet(clericPaladin);

    expect(texts!.classLevels).toEqual({ en: 'Cleric 5 / Paladin 5', de: 'Kleriker 5 / Paladin 5' });
    expect(texts!.classes).toEqual(texts!.classLevels);
    expect(groups!.filter(({ id: group }) => group.startsWith('class-')).map(({ label }) => label)).toEqual([
      { en: 'Class: Cleric (Level 5)', de: 'Klasse: Kleriker (Stufe 5)' },
      { en: 'Class: Paladin (Level 5)', de: 'Klasse: Paladin (Stufe 5)' },
    ]);
  });

  it('stays without levels for one class', () => {
    const { groups, texts } = sheet(leveled([['cleric', 5]]));

    expect(texts).not.toHaveProperty('classLevels');
    expect(groups![0]!.label).toEqual({ en: 'Class: Cleric', de: 'Klasse: Kleriker' });
  });
});

describe('the swaps of a level-up', () => {
  const kept = {
    [id('feature:fighter-fighting-style#fighting-style')]: picks('feat:defense'),
    [id('feat:magic-initiate-cleric#cantrips')]: picks('spell:thaumaturgy', 'spell:guidance'),
    [id('background:acolyte#feat')]: picks('feat:magic-initiate-cleric'),
    [`${classId('sorcerer')}#cantrips-1`]: picks(
      'spell:fire-bolt',
      'spell:mage-hand',
      'spell:minor-illusion',
      'spell:light',
    ),
    'level-up@2#class': picks('class:sorcerer'),
  };
  const offered = (rising: string, step: string) => {
    const character = leveled([['fighter', 3]], {
      entries: [{ id: classId('fighter') }, { id: id('background:acolyte') }],
      choices: { ...kept, 'level-up#class': picks(`class:${rising}`) },
    });
    const { choices = [] } = options(
      { workflow: 'level-up', step, character, kept: { choices: kept, entries: [] } },
      host,
    );
    return choices.map(({ key }) => key).filter((key) => key in kept);
  };

  it('are those of the class of the level', () => {
    expect(offered('fighter', 'features')).toEqual([id('feature:fighter-fighting-style#fighting-style')]);
    expect(offered('sorcerer', 'features')).toEqual([]);
    expect(offered('sorcerer', 'spells')).toContain(`${classId('sorcerer')}#cantrips-1`);
    expect(offered('fighter', 'spells')).not.toContain(`${classId('sorcerer')}#cantrips-1`);
  });

  it('are always those of a feat', () => {
    expect(offered('fighter', 'spells')).toContain(id('feat:magic-initiate-cleric#cantrips'));
    expect(offered('sorcerer', 'spells')).toContain(id('feat:magic-initiate-cleric#cantrips'));
  });
});

describe('a column that several classes have', () => {
  const blocks = [
    ['fighter', 10],
    ['barbarian', 3],
  ] as const;

  it('has the value of the class with the most', () => {
    expect(sheet(leveled(blocks)).values.weaponMasteries).toBe(5);
    expect(sheet(leveled([...blocks].reverse())).values.weaponMasteries).toBe(5);
  });

  it('keeps it when the subclass of the other class sets the column too', () => {
    const subclass = {
      id: 'demo:subclass:lamp-bearer',
      type: 'subclass',
      name: { en: 'Lamp Bearer' },
      data: { class: classId('barbarian') },
      progression: { track: 'level', max: 20, steps: [{ at: 3, values: { weaponMasteries: 3 } }] },
    };
    const character = leveled(blocks, {
      choices: { [`${classId('barbarian')}#subclass`]: { entries: [subclass.id] } },
    });
    const { values, entries } = deriveStats(character, testHost({ extra: [subclass] }));

    expect(entries!.map((entry) => entry.id)).toContain(subclass.id);
    expect(values.weaponMasteries).toBe(5);
  });
});

describe('the level-up of a second class', () => {
  const running = leveled([['fighter', 4]], { choices: { 'level-up#class': picks('class:wizard') } });

  it('rolls the die of that class', () => {
    const { choices = [] } = options({ workflow: 'level-up', step: 'hit-points', character: running }, host);
    const [method] = choices.map(({ choice }) => choice);

    expect(method?.type === 'pick' && method.options?.map(({ label }) => label?.en)).toEqual([
      'Average (4)',
      'Roll (1d6)',
    ]);
  });

  it('shows what its first level brings', () => {
    const { gains } = options({ workflow: 'level-up', step: 'features', character: running }, host);

    expect(gains).toContain(id('feature:wizard-arcane-recovery'));
    expect(gains).not.toContain(id('feature:fighter-second-wind'));
    expect(gains).not.toContain(id('feature:fighter-action-surge'));
  });

  it('offers its choices', () => {
    const { choices = [] } = options({ workflow: 'level-up', step: 'spells', character: running }, host);

    expect(choices.map(({ key }) => key)).toContain(`${classId('wizard')}#cantrips-1`);
  });
});
