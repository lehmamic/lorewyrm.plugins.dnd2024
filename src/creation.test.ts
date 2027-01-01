import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type Choice, type ChoiceSelection, type Entry, matchesFilter } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { skills } from './tables';
import { testHost } from './test/characters';
import { compendium } from './test/compendium';
import { packEntries } from './test/pack';
import { options, validateStep } from './workflow';

type PickChoice = Extract<Choice, { type: 'pick' }>;

const host = testHost({ extra: compendium });
const id = (local: string) => `dnd-2024:${local}`;

function character(
  owned: string[],
  choices: Record<string, ChoiceSelection> = {},
  equipped: string[] = [],
): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level: 1,
    values: { str: 15, dex: 14, con: 16, int: 8, wis: 12, cha: 10 },
    choices: Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection])),
    entries: [
      ...owned.map((local) => ({ id: id(local) })),
      ...equipped.map((local) => ({ id: id(local), as: 'equipped' })),
    ],
  };
}

const valuesOf = (draft: CharacterDraft) => deriveStats(draft, host).values;
const hitPointsOf = (draft: CharacterDraft) => deriveStats(draft, host).resources!.hitPoints!.max;
const offered = (step: string, draft: CharacterDraft) =>
  options({ workflow: 'create', step, character: draft }, host).choices!;
function lockedIn(step: string, draft: CharacterDraft, key: string): Record<string, string> {
  const { limits = [] } = options({ workflow: 'create', step, character: draft }, host).states?.[id(key)] ?? {};
  const locks = limits.filter(({ max }) => max === 0);
  return Object.fromEntries(locks.flatMap(({ options: ids, reason }) => ids.map((locked) => [locked, reason])));
}

const filterOf = (step: string, draft: CharacterDraft, key: string) =>
  (offered(step, draft).find((open) => open.key === id(key))!.choice as PickChoice).from!;
const pickable = (step: string, draft: CharacterDraft, key: string) => {
  const { states } = options({ workflow: 'create', step, character: draft }, host);
  const locked = (states?.[id(key)]?.limits ?? []).filter(({ max }) => max === 0).flatMap((limit) => limit.options);
  const filter = filterOf(step, draft, key);
  return packEntries
    .filter((entry) => matchesFilter(entry, filter) && !locked.includes(entry.id))
    .map((entry) => entry.id)
    .sort();
};
const codes = (step: string, draft: CharacterDraft) =>
  validateStep({ workflow: 'create', step, character: draft }, host).map(({ code, choice }) => [choice, code]);

describe('armor class', () => {
  it('adds Constitution for a barbarian without armor, also with a shield', () => {
    expect(valuesOf(character(['class:barbarian'])).armorClass).toBe(10 + 2 + 3);
    expect(valuesOf(character(['class:barbarian', 'feature:drill'], {}, ['armor:shield'])).armorClass).toBe(
      10 + 2 + 3 + 2,
    );
  });

  it('adds Wisdom for a monk only without armor and shield', () => {
    expect(valuesOf(character(['class:monk'])).armorClass).toBe(10 + 2 + 1);
    expect(valuesOf(character(['class:monk', 'feature:drill'], {}, ['armor:shield'])).armorClass).toBe(10 + 2 + 2);
  });

  it('adds Charisma for Draconic Resilience', () => {
    const draft = character(['class:scribe-mage', 'feature:draconic-sorcery-draconic-resilience']);
    draft.values.cha = 16;

    expect(valuesOf(draft).armorClass).toBe(10 + 2 + 3);
  });

  it('wears the armor and shield of the package until something else is equipped', () => {
    const packageA = { 'class:guard#equipment': { options: ['a'] } };

    expect(valuesOf(character(['class:guard', 'feature:drill'], packageA)).armorClass).toBe(16 + 2);
    expect(valuesOf(character(['class:guard', 'feature:drill'], packageA, ['armor:leather'])).armorClass).toBe(
      11 + 2 + 2,
    );
    expect(
      valuesOf(character(['class:guard', 'feature:drill'], { 'class:guard#equipment': { options: ['b'] } })).armorClass,
    ).toBe(12);
  });

  it('adds 1 for the Defense style only in armor', () => {
    const style = { 'feature:guard-style#fighting-style': { entries: [id('feat:defense')] } };

    expect(valuesOf(character(['class:guard', 'feature:drill'], style, ['armor:chain-mail'])).armorClass).toBe(17);
    expect(valuesOf(character(['class:guard', 'feature:drill'], style)).armorClass).toBe(12);
  });
});

describe('granted entries', () => {
  it('counts the origin feat of the background', () => {
    const values = valuesOf(character(['class:guard', 'background:watcher']));

    expect(values.initiative).toBe(2 + 2);
    expect(values['skill.perception']).toBe(1 + 2);
  });

  it('raises the hit points by a picked feat', () => {
    const folk = { 'species:versatile-folk#versatile': { entries: [id('feat:tough')] } };

    expect(hitPointsOf(character(['class:guard', 'species:versatile-folk']))).toBe(13);
    expect(hitPointsOf(character(['class:guard', 'species:versatile-folk'], folk))).toBe(15);
  });

  it('counts the starting gold of all packages', () => {
    expect(valuesOf(character(['class:guard'], { 'class:guard#equipment': { options: ['a'] } })).gold).toBe(4);
  });

  it('lists package weapons and spells with their own spellcasting ability as rolls', () => {
    const draft = character(['class:guard', 'background:scholar'], {
      'class:guard#equipment': { options: ['a'] },
      'class:guard#weapon-mastery-1': { entries: [id('weapon:longbow')] },
      'feat:magic-initiate-wizard#cantrips': { entries: [id('spell:spark')] },
      'feat:magic-initiate-wizard#spellcasting-ability': { options: ['wis'] },
    });

    const rolls = new Map(describeRolls({ character: draft }, host).map((roll) => [roll.id, roll]));
    expect(rolls.get('longsword-attack')?.modifier).toBe(2 + 2);
    expect(rolls.get('spark-attack')?.modifier).toBe(1 + 2);
    expect(rolls.has('longbow-attack')).toBe(false);
  });

  it('leaves out spell rolls as long as no spellcasting ability is chosen', () => {
    const draft = character(['class:guard', 'background:scholar'], {
      'feat:magic-initiate-wizard#cantrips': { entries: [id('spell:spark')] },
    });

    expect(describeRolls({ character: draft }, host).some(({ id: rollId }) => rollId === 'spark-attack')).toBe(false);
  });
});

describe('steps of the choices', () => {
  it('puts spells and casting abilities into the spells and every other choice where it comes from', () => {
    const draft = character(['class:guard', 'background:scholar', 'species:versatile-folk']);
    const keys = (step: string) => offered(step, draft).map(({ key }) => key.replace('dnd-2024:', ''));

    expect(keys('spells')).toEqual([
      'feat:magic-initiate-wizard#cantrips',
      'feat:magic-initiate-wizard#spellcasting-ability',
    ]);
    expect(keys('background')).toEqual([]);
    expect(keys('species')).toEqual([
      'species:versatile-folk#skillful',
      'species:versatile-folk#versatile',
      'create#languages',
    ]);
    expect(keys('class')).toEqual([
      'class:guard#skills',
      'class:guard#weapon-mastery-1',
      'feature:guard-style#fighting-style',
      'feature:guard-expertise#expertise',
    ]);
    expect(keys('equipment')).toEqual(['class:guard#equipment']);
  });

  it('takes over a linked choice instead of asking again', () => {
    const draft = character(['class:monk'], {
      'class:monk#tool': { entries: [id('tool:flute')] },
      'class:monk#equipment': { options: ['a'] },
    });

    expect(offered('equipment', draft).map(({ key }) => key)).toEqual([id('class:monk#equipment')]);
    expect(codes('equipment', draft)).toEqual([]);
  });
});

describe('narrowed picks', () => {
  it('offers spells up to the highest spell level', () => {
    const draft = character(['class:scribe-mage']);

    expect(filterOf('spells', draft, 'class:scribe-mage#spellbook-1').anyTags).toEqual(['level-1', 'level-2']);
    expect(
      codes(
        'spells',
        character(['class:scribe-mage'], {
          'class:scribe-mage#spellbook-1': { entries: [id('spell:mist'), id('spell:storm')] },
        }),
      ),
    ).toContainEqual([id('class:scribe-mage#spellbook-1'), 'not-allowed']);
  });

  it('prepares only spells from the spellbook', () => {
    const book = { 'class:scribe-mage#spellbook-1': { entries: [id('spell:mist'), id('spell:gust')] } };
    const prepared = 'class:scribe-mage#prepared-spells-1';

    expect(offered('spells', character(['class:scribe-mage'])).map(({ key }) => key)).not.toContain(id(prepared));
    expect(filterOf('spells', character(['class:scribe-mage'], book), prepared).ids).toEqual([
      id('spell:mist'),
      id('spell:gust'),
    ]);
  });

  it('refuses every pick of a choice that has nothing to offer yet', () => {
    const prepared = 'class:scribe-mage#prepared-spells-1';

    expect(
      codes('spells', character(['class:scribe-mage'], { [prepared]: { entries: [id('spell:mist')] } })),
    ).toContainEqual([id(prepared), 'blocked']);
  });

  it('does not ask for a skill when every offered one is already taken', () => {
    const keenSenses = 'species:keen-folk#keen-senses';
    const draft = (choices: Record<string, ChoiceSelection> = {}) =>
      character(['class:guard', 'background:watcher', 'species:keen-folk'], {
        'class:guard#skills': { entries: [id('skill:history'), id('skill:stealth')] },
        ...choices,
      });

    expect(offered('species', draft()).map(({ key }) => key)).not.toContain(id(keenSenses));
    expect(codes('species', draft()).map(([key]) => key)).not.toContain(id(keenSenses));
    expect(codes('species', draft({ [keenSenses]: { entries: [id('skill:history')] } }))).toContainEqual([
      id(keenSenses),
      'blocked',
    ]);
  });

  it('leaves out a cantrip, skill or feat the character already has', () => {
    const draft = character(['class:scribe-mage', 'background:scholar', 'species:versatile-folk'], {
      'class:scribe-mage#cantrips-1': { entries: [id('spell:glow')] },
    });
    expect(filterOf('species', draft, 'species:versatile-folk#versatile').exceptIds).toEqual([
      id('feat:magic-initiate-wizard'),
    ]);

    const watcher = character(['class:guard', 'background:watcher'], {
      'class:guard#skills': { entries: [id('skill:perception'), id('skill:stealth')] },
    });
    expect(codes('class', watcher)).toContainEqual([id('class:guard#skills'), 'not-allowed']);
  });

  it('leaves out a cantrip of the same class, but lets a feat teach it again', () => {
    const draft = character(['class:cleric', 'background:acolyte'], {
      'class:cleric#cantrips-1': { entries: [id('spell:light'), id('spell:guidance'), id('spell:mending')] },
    });
    const later = { ...draft, level: 4 };

    const again = {
      ...later,
      choices: { ...later.choices, [id('class:cleric#cantrips-4')]: { entries: [id('spell:light')] } },
    };

    expect(codes('spells', again)).toContainEqual([id('class:cleric#cantrips-4'), 'not-allowed']);
    expect(filterOf('spells', later, 'feat:magic-initiate-cleric#cantrips').exceptIds).toBeUndefined();
  });

  it('keeps the skill picks of a character whose boon brings every skill', () => {
    const draft = character(['class:fighter'], {
      'class:fighter#skills': { entries: [id('skill:history'), id('skill:perception')] },
    });
    const boon: Entry = {
      id: id('feat:every-skill'),
      type: 'feat',
      name: { en: 'Every Skill' },
      grants: Object.keys(skills).map((slug) => ({ type: 'entry', entry: id(`skill:${slug}`), as: 'proficiency' })),
    };
    const withBoon = { ...draft, level: 20, entries: [...draft.entries, { id: boon.id }] };
    const issues = validateStep(
      { workflow: 'create', step: 'class', character: withBoon },
      testHost({ extra: [...compendium, boon] }),
    );

    expect(issues.map(({ choice }) => choice)).not.toContain(id('class:fighter#skills'));
  });

  it('counts only the scores up to the own cap, not those of a boon with a higher one', () => {
    const draft = character(['class:fighter', 'feat:grappler', 'feat:boon-of-fate'], {
      'feat:grappler#ability-score': { assign: { str: 1 } },
      'feat:boon-of-fate#ability-score': { assign: { str: 1 } },
    });
    const capped = { ...draft, level: 20, values: { ...draft.values, str: 19 } };

    expect(codes('class', capped)).not.toContainEqual([id('feat:grappler#ability-score'), 'score-too-high']);
    expect(codes('class', { ...capped, values: { ...capped.values, str: 20 } })).toContainEqual([
      id('feat:grappler#ability-score'),
      'score-too-high',
    ]);
  });

  it('lets a wizard master a spell that is prepared now', () => {
    const draft = character(['class:wizard'], {
      'class:wizard#spellbook-1': { entries: [id('spell:shield'), id('spell:sleep')] },
      'class:wizard#prepared-spells-1': { entries: [id('spell:shield'), id('spell:sleep')] },
    });

    expect(pickable('spells', { ...draft, level: 18 }, 'feature:wizard-spell-mastery#level-1-spell')).toEqual([
      id('spell:sleep'),
    ]);
  });

  it('offers expertise only for proficient skills and keeps the skill picks valid', () => {
    const draft = character(['class:guard'], {
      'class:guard#skills': { entries: [id('skill:stealth'), id('skill:history')] },
      'feature:guard-expertise#expertise': { entries: [id('skill:stealth')] },
    });

    expect(pickable('class', draft, 'feature:guard-expertise#expertise')).toEqual([
      id('skill:history'),
      id('skill:stealth'),
    ]);
    expect(codes('class', draft).map(([key]) => key)).not.toContain(id('feature:guard-expertise#expertise'));
    expect(valuesOf(draft)['skill.stealth']).toBe(2 + 4);
  });

  it('improves only a known warlock cantrip that deals damage', () => {
    const invocations = 'class:warlock#eldritch-invocations-2';
    const warlock = (cantrips: string[], invocation?: string): CharacterDraft => ({
      ...character(['class:warlock'], {
        'class:warlock#cantrips-1': { entries: cantrips.map((slug) => id(`spell:${slug}`)) },
        ...(invocation ? { [invocations]: { entries: [id(`feature:${invocation}`)] } } : {}),
      }),
      level: 2,
    });
    const locked = (cantrips: string[]) => lockedIn('class', warlock(cantrips), invocations);

    expect(locked(['eldritch-blast', 'mage-hand'])).not.toHaveProperty(id('feature:warlock-agonizing-blast'));
    expect(locked(['minor-illusion', 'mage-hand'])).toHaveProperty(id('feature:warlock-agonizing-blast'));
    expect(
      pickable(
        'spells',
        warlock(['eldritch-blast', 'mage-hand'], 'warlock-agonizing-blast'),
        'feature:warlock-agonizing-blast#cantrip',
      ),
    ).toEqual([id('spell:eldritch-blast')]);
  });

  it('lets Eldritch Spear improve only a cantrip with a range of 10 feet or more', () => {
    const draft = character(['class:warlock', 'feature:warlock-eldritch-spear'], {
      'class:warlock#cantrips-1': { entries: [id('spell:chill-touch'), id('spell:eldritch-blast')] },
    });

    expect(pickable('spells', { ...draft, level: 2 }, 'feature:warlock-eldritch-spear#cantrip')).toEqual([
      id('spell:eldritch-blast'),
    ]);
  });

  it.each([2, 5])('takes a cantrip that attacks with a weapon for the invocations at level %i', (level) => {
    const picking = (invocation: string): CharacterDraft => ({
      ...character(['class:warlock', `feature:${invocation}`], {
        'class:warlock#cantrips-1': { entries: [id('spell:true-strike'), id('spell:mage-hand')] },
      }),
      level,
    });
    const accepted = (invocation: string) => pickable('spells', picking(invocation), `feature:${invocation}#cantrip`);
    const locked = lockedIn('class', picking('warlock-agonizing-blast'), 'class:warlock#eldritch-invocations-2');

    expect(accepted('warlock-agonizing-blast')).toEqual([id('spell:true-strike')]);
    expect(accepted('warlock-repelling-blast')).toEqual([id('spell:true-strike')]);
    expect(accepted('warlock-eldritch-spear')).toEqual([]);
    expect(locked).toHaveProperty(id('feature:warlock-eldritch-spear'));
    expect(locked).not.toHaveProperty(id('feature:warlock-repelling-blast'));
  });

  it('checks the prerequisites of a picked feat with the calculated scores', () => {
    const style = { 'feature:guard-style#fighting-style': { entries: [id('feat:strong-style')] } };
    const weak = character(['class:guard'], style);
    const strong = { ...weak, values: { ...weak.values, str: 17 } };

    expect(codes('class', weak)).toContainEqual([id('feature:guard-style#fighting-style'), 'prerequisite-unmet']);
    expect(codes('class', strong)).not.toContainEqual([id('feature:guard-style#fighting-style'), 'prerequisite-unmet']);
  });
});
