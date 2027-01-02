import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  isLimitBroken,
  matchesFilter,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { srdSpell } from './candidates';
import plugin from './system';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { keptOf, keptOfLevelUp } from './test/kept';
import { pack, packEntries } from './test/pack';
import { ofType } from './test/play-every-subclass';

const id = (local: string) => `dnd-2024:${local}`;
const spell = (slug: string) => id(`spell:${slug}`);

const echo: Entry = {
  id: spell('glass-echo'),
  type: 'spell',
  name: { en: 'Glass Echo' },
  tags: ['wizard', 'cleric', 'leveled', 'level-1'],
};
const host = testHost({ extra: [echo] });
const entries = [...packEntries, echo];
const player = createAutoPlayer(entries, host);

const wizardClass = id('class:wizard');
const prepared = `${wizardClass}#prepared-spells-5`;
const book6 = `${wizardClass}#spellbook-6`;
const mastery1 = `${id('feature:wizard-spell-mastery')}#level-1-spell`;
const mastery2 = `${id('feature:wizard-spell-mastery')}#level-2-spell`;
const signature = `${id('feature:wizard-signature-spells')}#signature-spells`;
const fireball = spell('fireball');

const wizardSpells = packEntries.filter(
  (entry) => entry.type === 'spell' && entry.tags?.includes('wizard') && entry.tags.includes('leveled'),
);

function played(level: number, classId = wizardClass, classAt?: Record<number, string>): CharacterDraft {
  const subclass = ofType(packEntries, 'subclass').find(
    (entry) => (entry.data as { class: string }).class === classId,
  )!;
  const plan = {
    classId,
    subclassId: subclass.id,
    backgroundId: id('background:sage'),
    speciesId: id('species:human'),
    ...(classAt ? { classAt } : {}),
  };
  return player.playToLevel(plan, level).draft;
}

const wizard5 = played(5);

function adding(character: CharacterDraft, ...ids: string[]): CharacterDraft {
  return { ...character, additions: ids.map((added) => ({ id: added, as: 'spellbook' })) };
}

function preparing(character: CharacterDraft, key: string, ...ids: string[]): CharacterDraft {
  return choosing(character, key, ...ids, ...picksOf(character.choices[key]).slice(ids.length));
}

function choosing(character: CharacterDraft, key: string, ...ids: string[]): CharacterDraft {
  return { ...character, choices: { ...character.choices, [key]: { entries: ids } } };
}

const picksOf = (selection: ChoiceSelection | undefined) => selection?.entries ?? [];

type Request = Pick<StepRequest, 'workflow' | 'step' | 'character'> & Partial<Pick<StepRequest, 'kept'>>;

const change = (character: CharacterDraft, before: CharacterDraft = character, step = 'spells'): Request => ({
  workflow: 'change-choices',
  step,
  character,
  kept: keptOf(before),
});

const optionsAt = (request: Request): StepOptions => plugin.options!(request, host);

/** The issues of a step as the server gets them: those of the plugin and of the limits that it offers. */
function issuesAt(request: Request) {
  const { states = {} } = optionsAt(request);
  const broken = Object.entries(states).flatMap(([choice, { limits = [] }]) =>
    limits
      .filter((limit) =>
        isLimitBroken(limit, picksOf(request.character.choices[choice]), picksOf(request.kept?.choices[choice])),
      )
      .map(({ reason }) => ({ code: 'limit-exceeded', choice, message: reason })),
  );
  return [...plugin.validateStep!(request, host), ...broken];
}

function offers(request: Request, key: string, offered: string): boolean {
  const { choices = [], states = {} } = optionsAt(request);
  const choice = choices.find((open) => open.key === key)!.choice;
  const entry = entries.find((found) => found.id === offered)!;
  return (
    choice.type === 'pick' &&
    matchesFilter(entry, choice.from!) &&
    !(states[key]?.limits ?? []).some((limit) => isLimitBroken(limit, [offered]))
  );
}

const rolesOf = (character: CharacterDraft, held: string) =>
  plugin.deriveStats(character, host).entries!.find((entry) => entry.id === held)?.roles;

function hooks(character: CharacterDraft) {
  plugin.deriveStats(character, host);
  plugin.describeRolls!({ character }, host);
  optionsAt(change(character));
}

describe('the addition kind of the spell book', () => {
  const kind = pack.additionKinds!.find((found) => found.id === 'spellbook')!;

  it('takes every leveled spell of wizards, also of a content pack', () => {
    const taken = entries.filter((entry) => matchesFilter(entry, kind.from));

    expect(taken.map((entry) => entry.id).sort()).toEqual([...wizardSpells.map((entry) => entry.id), echo.id].sort());
    expect(taken.some((entry) => entry.tags!.includes('cantrip'))).toBe(false);
  });

  it('is the only one that the owner adds to', () => {
    expect(pack.additionKinds!.filter((found) => found.ownerMayAdd).map((found) => found.id)).toEqual(['spellbook']);
  });
});

describe('a spell that was added to the spell book', () => {
  const character = adding(wizard5, fireball);
  const withFireball = preparing(character, prepared, fireball);

  it('is not in the book of the character before', () => {
    expect(rolesOf(wizard5, fireball)).toBeUndefined();
  });

  it('is in the book and can be prepared', () => {
    expect(rolesOf(character, fireball)).toEqual(['spellbook']);
    expect(offers(change(character), prepared, fireball)).toBe(true);
    expect(issuesAt(change(withFireball, character))).toEqual([]);
    expect(plugin.validateChoices!(withFireball, host)).toEqual([]);
    expect(plugin.deriveStats(withFireball, host).actions).toContainEqual(
      expect.objectContaining({ entry: fireball }),
    );
  });

  it('comes after the cantrips in the actions', () => {
    const actions = plugin.deriveStats(withFireball, host).actions!.map((action) => action.entry);
    const cantrips = picksOf(wizard5.choices[`${wizardClass}#cantrips-1`]).filter((held) => actions.includes(held));

    expect(cantrips).not.toEqual([]);
    for (const cantrip of cantrips) {
      expect(actions.indexOf(cantrip)).toBeLessThan(actions.indexOf(fireball));
    }
  });

  it('stays in the book without being preparable above the spell level of the wizard', () => {
    const banishment = spell('banishment');
    const high = adding(wizard5, banishment);
    const issues = issuesAt(change(preparing(high, prepared, banishment), high));

    expect(rolesOf(high, banishment)).toEqual(['spellbook']);
    expect(offers(change(high), prepared, banishment)).toBe(false);
    expect(issues).toContainEqual(expect.objectContaining({ choice: prepared, code: 'not-allowed' }));
  });

  it('is reported when it was removed and is still prepared', () => {
    const removed = preparing(wizard5, prepared, fireball);

    expect(issuesAt(change(removed, withFireball))).toContainEqual(
      expect.objectContaining({ choice: prepared, code: 'not-allowed' }),
    );
    expect(() => hooks(removed)).not.toThrow();
  });

  it('stops nothing when its content pack is gone', () => {
    const gone = spell('glass-gone');

    expect(() => hooks(preparing(adding(wizard5, gone), prepared, gone))).not.toThrow();
  });
});

describe('a page of the spell book', () => {
  const listedWith = (added: string) => {
    const read: string[] = [];
    const counting = {
      ...host,
      entries: { get: <T>(wanted: string) => (read.push(wanted), host.entries.get<T>(wanted)) },
    };
    const listed = plugin.deriveStats(adding(wizard5, added), counting).entries!.find((found) => found.id === added);
    return { listed, read };
  };

  it('knows the level and the tags of each SRD spell as its entry says', () => {
    const spells = ofType(packEntries, 'spell').map((found) => [found.id, srdSpell(found.id)]);
    expect(spells).toEqual(
      ofType(packEntries, 'spell').map((found) => [found.id, { level: found.data?.level, tags: found.tags }]),
    );
  });

  it('lists an SRD spell with its level without reading its entry', () => {
    const banishment = spell('banishment');
    const { listed, read } = listedWith(banishment);

    expect(listed).toEqual({ id: banishment, roles: ['spellbook'], level: 4, group: 'spell-level-4' });
    expect(read).not.toContain(banishment);
  });

  it('reads the entry of a spell of a content pack', () => {
    const { listed, read } = listedWith(echo.id);

    expect(listed).toEqual({ id: echo.id, roles: ['spellbook'] });
    expect(read).toContain(echo.id);
  });
});

describe('a level-up of a wizard with an added spell', () => {
  const before = adding(wizard5, fireball);
  const at6: CharacterDraft = { ...before, level: 6 };
  const request = (character: CharacterDraft): Request => ({
    workflow: 'level-up',
    step: 'spells',
    character,
    kept: keptOfLevelUp(before),
  });

  it('asks for both new spells and refuses the added one', () => {
    const { choices = [], states = {} } = optionsAt(request(at6));
    const choice = choices.find((open) => open.key === book6)!.choice;
    const picked = choosing(at6, book6, fireball, spell('counterspell'));

    expect(choice.type === 'pick' && choice.count).toBe(2);
    expect(states[book6]?.limits).toContainEqual(
      expect.objectContaining({ options: [fireball], max: 0, reason: expect.stringContaining('already') }),
    );
    expect(issuesAt(request(picked))).toContainEqual(expect.objectContaining({ choice: book6 }));
    expect(issuesAt(request(choosing(at6, book6, spell('fly'), spell('counterspell'))))).not.toContainEqual(
      expect.objectContaining({ choice: book6 }),
    );
  });

  it('keeps the spell in the book', () => {
    const after = choosing(at6, book6, spell('fly'), spell('counterspell'));

    expect(rolesOf(after, fireball)).toEqual(['spellbook']);
    expect(offers(change(after), prepared, fireball)).toBe(true);
    expect(issuesAt(change(after)).map((issue) => issue.choice)).not.toContain(book6);
  });

  it('keeps a spell that was picked before it was added', () => {
    const picked = choosing({ ...wizard5, level: 6 }, book6, fireball, spell('counterspell'));
    const both = adding(picked, fireball);

    expect(issuesAt(change(both))).not.toContainEqual(expect.objectContaining({ choice: book6 }));
    expect(plugin.validateChoices!(both, host)).toEqual(plugin.validateChoices!(picked, host));
    expect(rolesOf(both, fireball)).toEqual(['spellbook']);
    expect(plugin.deriveStats(both, host)).toEqual(plugin.deriveStats(picked, host));
  });

  it('asks for no spell of the book when every one was added', () => {
    const all = adding(wizard5, ...wizardSpells.map((entry) => entry.id), echo.id);
    const levelUp = { ...request({ ...all, level: 6 }), kept: keptOfLevelUp(all) };

    expect(offers(change(all), prepared, fireball)).toBe(true);
    expect((optionsAt(levelUp).choices ?? []).map((open) => open.key)).not.toContain(book6);
    expect(issuesAt(levelUp).map((issue) => issue.choice)).not.toContain(book6);
  });

  it('refuses to pick an added spell anew after the level-up', () => {
    const other = choosing(at6, book6, spell('fly'), spell('counterspell'));

    expect(issuesAt(change(choosing(other, book6, fireball, spell('counterspell')), other))).toContainEqual(
      expect.objectContaining({ choice: book6 }),
    );
  });
});

describe('the spells of a high wizard', () => {
  const wizard20 = adding(
    played(20),
    ...['sleep', 'feather-fall', 'invisibility', 'misty-step', 'fireball', 'fly', 'banishment'].map(spell),
  );

  it.each([
    [mastery1, ['sleep'], ['feather-fall']],
    [mastery2, ['invisibility'], ['misty-step']],
    [signature, ['fireball', 'fly'], ['banishment']],
  ])('%s takes the added spells %j and not %j', (key, allowed, refused) => {
    const taken = choosing(wizard20, key, ...allowed.map(spell));

    for (const slug of allowed) {
      expect(offers(change(wizard20), key, spell(slug))).toBe(true);
    }
    for (const slug of refused) {
      expect(offers(change(wizard20), key, spell(slug))).toBe(false);
    }
    expect(issuesAt(change(taken, wizard20))).toEqual([]);
    expect(issuesAt(change(choosing(wizard20, key, ...allowed.map(spell)), taken))).toEqual([]);
    const removed: CharacterDraft = { ...taken, additions: [] };
    expect(issuesAt(change(removed, taken))).toContainEqual(
      expect.objectContaining({ choice: key, code: 'not-allowed' }),
    );
    expect(() => hooks(removed)).not.toThrow();
  });
});

describe('a character without a spell book', () => {
  const added = wizardSpells.map((entry) => entry.id);
  const classes = ofType(packEntries, 'class')
    .map((entry) => entry.id)
    .filter((classId) => classId !== wizardClass);

  it.each(classes)('%s has the same values and choices with added spells', (classId) => {
    const character = played(5, classId);
    const withBook = adding(character, ...added);
    const { entries: held = [], ...stats } = plugin.deriveStats(character, host);
    const { entries: heldWith = [], ...statsWith } = plugin.deriveStats(withBook, host);
    const before = new Map(held.map((entry) => [entry.id, entry]));
    const withoutBook = heldWith.flatMap((entry) => {
      const roles = entry.roles?.filter((role) => role !== 'spellbook');
      return before.has(entry.id) ? [{ ...entry, ...(roles ? { roles } : {}) }] : [];
    });

    expect(statsWith).toEqual(stats);
    expect(plugin.describeRolls!({ character: withBook }, host)).toEqual(
      expect.arrayContaining(plugin.describeRolls!({ character }, host)),
    );
    expect(withoutBook).toEqual(held);
    expect(heldWith.filter((entry) => !before.has(entry.id)).every((entry) => entry.roles?.join() === 'spellbook')).toBe(
      true,
    );
    for (const workflow of ['create', 'change-choices']) {
      for (const step of ['class', 'background', 'species', 'spells']) {
        expect(optionsAt({ ...change(withBook, character, step), workflow })).toEqual(
          optionsAt({ ...change(character, character, step), workflow }),
        );
        expect(issuesAt({ ...change(withBook, character, step), workflow })).toEqual(
          issuesAt({ ...change(character, character, step), workflow }),
        );
      }
    }
    for (const step of ['features', 'spells']) {
      const levelUp = (draft: CharacterDraft): Request => ({
        workflow: 'level-up',
        step,
        character: { ...draft, level: 6 },
        kept: keptOfLevelUp(character),
      });
      expect(optionsAt(levelUp(withBook))).toEqual(optionsAt(levelUp(character)));
    }
  });
});

describe('a fighter with the feat Magic Initiate', () => {
  const level1 = `${id('feat:magic-initiate-wizard')}#level-1-spell`;
  const fighter = played(5, id('class:fighter'));

  it('can still choose an added spell there', () => {
    const character = adding(fighter, spell('shield'));

    expect(offers(change(character, character, 'spells'), level1, spell('shield'))).toBe(true);
  });
});

describe('a cleric who is a wizard too', () => {
  const draft = played(6, id('class:cleric'), Object.fromEntries([2, 3, 4, 5, 6].map((level) => [level, wizardClass])));
  const scored = preparing(draft, prepared, fireball);
  const character = adding(
    {
      ...scored,
      choices: {
        ...scored.choices,
        'create#standard-array': { assign: { str: 8, dex: 13, con: 14, int: 15, wis: 12, cha: 10 } },
      },
    },
    fireball,
    echo.id,
  );

  it('casts an added spell as a wizard', () => {
    const { values } = plugin.deriveStats(character, host);
    const save = plugin.describeRolls!({ character }, host).find((roll) => roll.id === 'fireball-save')!;

    expect(values.intModifier).not.toBe(values.wisModifier);
    expect(save).toMatchObject({ difficulty: 8 + values.proficiencyBonus! + values.intModifier! });
  });

  it('does not mark an added spell as known at the spells of the cleric', () => {
    const { states = {} } = optionsAt(change(character));
    const ofCleric = Object.entries(states).filter(([key]) => key.startsWith(id('class:cleric')));

    expect(ofCleric).not.toEqual([]);
    expect(ofCleric.flatMap(([, { owned = [] }]) => owned.map((row) => row.id))).not.toContain(`owned:${echo.id}`);
  });

  it('gains no added spell when the first wizard level comes later', () => {
    const cleric = adding(played(5, id('class:cleric')), fireball, echo.id);
    const taking: CharacterDraft = choosing({ ...cleric, level: 6 }, 'level-up#class', wizardClass);

    expect(rolesOf(cleric, fireball)).toEqual(['spellbook']);
    for (const step of ['features', 'spells']) {
      const { gains = [] } = optionsAt({
        workflow: 'level-up',
        step,
        character: taking,
        kept: keptOfLevelUp(cleric),
      });
      expect(gains).not.toContain(fireball);
      expect(gains).not.toContain(echo.id);
    }
  });
});
