import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;

function derived(draft: CharacterDraft, extra: Entry[] = []) {
  const stats = deriveStats(draft, testHost({ extra }));
  return {
    resources: stats.resources!,
    action: (actionId: string) => stats.actions!.find((found) => found.id === actionId)!,
  };
}

function sheet(character: Armored, extra: Entry[] = []) {
  const draft = armored(character);
  return derived({ ...draft, entries: [...draft.entries, ...extra.map((entry) => ({ id: entry.id }))] }, extra);
}

const mark = (en: string, de: string, entry: string) => ({ label: { en, de }, entry: id(entry) });

function ends(description: { en?: string; de?: string } | undefined, en: string, de: string) {
  expect(description!.en!.slice(-en.length - 1)).toBe(` ${en}`);
  expect(description!.de!.slice(-de.length - 1)).toBe(` ${de}`);
}

const nothing = ['Nothing chosen yet.', 'Noch nichts gewählt.'] as const;

describe('actions of the SRD that name what was chosen', () => {
  it.each([
    { list: 'cleric', spell: 'bless', en: 'Bless', de: 'Segnen' },
    { list: 'druid', spell: 'entangle', en: 'Entangle', de: 'Verstricken' },
    { list: 'wizard', spell: 'magic-missile', en: 'Magic Missile', de: 'Magisches Geschoss' },
  ])('names the spell of Magic Initiate ($list) and links to it', ({ list, spell, en, de }) => {
    const feat = `feat:magic-initiate-${list}`;
    const { action, resources } = sheet({
      classId: 'fighter',
      owned: [feat],
      choices: { [`${id(feat)}#level-1-spell`]: { entries: [id(`spell:${spell}`)] } },
    });
    const cast = action(`magic-initiate-${list}-level-1-spell`);

    expect(cast.description).toEqual({
      en: `Cast the level 1 spell you chose for this feat without expending a spell slot. Chosen: ${en}.`,
      de: `Wirke den für dieses Talent gewählten Zauber des 1. Grades, ohne einen Zauberplatz zu verbrauchen. Gewählt: ${de}.`,
    });
    expect(cast.marks).toEqual([mark(en, de, `spell:${spell}`)]);
    expect(cast.resource).toBe(`magicInitiate${list[0]!.toUpperCase()}${list.slice(1)}`);
    expect(resources[cast.resource!]).toMatchObject({ max: 1, recharge: 'long-rest' });
  });

  it('says that no spell of Magic Initiate is chosen yet', () => {
    const { action } = sheet({ classId: 'fighter', owned: ['feat:magic-initiate-druid'] });
    const cast = action('magic-initiate-druid-level-1-spell');

    ends(cast.description, ...nothing);
    expect(cast.marks).toBeUndefined();
  });

  it.each([
    { level: 6, spell: 'eyebite', en: 'Eyebite', de: 'Böser Blick', warlock: 11 },
    { level: 7, spell: 'finger-of-death', en: 'Finger of Death', de: 'Finger des Todes', warlock: 13 },
    { level: 8, spell: 'dominate-monster', en: 'Dominate Monster', de: 'Monster beherrschen', warlock: 15 },
    { level: 9, spell: 'foresight', en: 'Foresight', de: 'Voraussicht', warlock: 17 },
  ])('names the Mystic Arcanum of level $level', ({ level, spell, en, de, warlock }) => {
    const action = (choices: CharacterDraft['choices']) =>
      sheet({ classId: 'warlock', level: warlock, choices }).action(`warlock-mystic-arcanum-arcanum-${level}`);
    const picked = action({
      [`${id('feature:warlock-mystic-arcanum')}#arcanum-${level}`]: { entries: [id(`spell:${spell}`)] },
    });

    ends(picked.description, `Chosen: ${en}.`, `Gewählt: ${de}.`);
    expect(picked.marks).toEqual([mark(en, de, `spell:${spell}`)]);
    ends(action({}).description, ...nothing);
  });

  it('names both signature spells', () => {
    const action = (choices: CharacterDraft['choices']) =>
      sheet({ classId: 'wizard', level: 20, choices }).action('wizard-signature-spells-signature-spells');
    const picked = action({
      [`${id('feature:wizard-signature-spells')}#signature-spells`]: {
        entries: [id('spell:fireball'), id('spell:counterspell')],
      },
    });

    ends(picked.description, 'Chosen: Fireball, Counterspell.', 'Gewählt: Feuerball, Gegenzauber.');
    expect(picked.marks).toEqual([
      mark('Fireball', 'Feuerball', 'spell:fireball'),
      mark('Counterspell', 'Gegenzauber', 'spell:counterspell'),
    ]);
    ends(action({}).description, ...nothing);
  });

  it('names the known forms of Wild Shape, and marks as many as fit', () => {
    const feature = id('feature:druid-wild-shape');
    const forms = (...slugs: string[]) => ({ entries: slugs.map((slug) => id(`monster:${slug}`)) });
    const few = sheet({
      classId: 'druid',
      level: 2,
      choices: { [`${feature}#known-forms`]: forms('wolf', 'rat') },
    });
    const many = sheet({
      classId: 'druid',
      level: 4,
      choices: {
        [`${feature}#known-forms`]: forms('wolf', 'rat', 'spider', 'frog'),
        [`${feature}#known-forms-4`]: forms('cat', 'riding-horse'),
      },
    });

    ends(few.action('druid-wild-shape-wild-shape').description, 'Chosen: Wolf, Rat.', 'Gewählt: Wolf, Ratte.');
    expect(few.action('druid-wild-shape-wild-shape').marks).toEqual([
      mark('Wolf', 'Wolf', 'monster:wolf'),
      mark('Rat', 'Ratte', 'monster:rat'),
    ]);
    ends(
      many.action('druid-wild-shape-wild-shape').description,
      'Chosen: Wolf, Rat, Spider, Frog, Cat, Riding Horse.',
      'Gewählt: Wolf, Ratte, Spinne, Frosch, Katze, Reitpferd.',
    );
    expect(many.action('druid-wild-shape-wild-shape').marks!.map((found) => 'entry' in found && found.entry)).toEqual(
      ['wolf', 'rat', 'spider', 'frog', 'cat', 'riding-horse'].map((slug) => id(`monster:${slug}`)),
    );
    expect(many.action('druid-wild-shape-leave-form').description!.en).toBe('Leave your Beast form early.');
    ends(sheet({ classId: 'druid', level: 2 }).action('druid-wild-shape-wild-shape').description, ...nothing);
  });

  it('names the ancestry of the breath weapon with its damage type', () => {
    const species = id('species:dragonborn');
    const action = (choices: CharacterDraft['choices']) => {
      const draft = armored({ classId: 'fighter', level: 5, choices });
      return derived({ ...draft, entries: [{ id: id('class:fighter') }, { id: species }] }).action(
        'dragonborn-breath-weapon',
      );
    };

    ends(action({ [`${species}#draconic-ancestry`]: { options: ['red'] } }).description, 'Chosen: Red (Fire).', 'Gewählt: Rot (Feuer).');
    ends(action({}).description, ...nothing);
  });

  it('names the ability that Boon of Irresistible Offense increased', () => {
    const feat = 'feat:boon-of-irresistible-offense';
    const { action } = sheet({
      classId: 'fighter',
      level: 19,
      owned: [feat],
      choices: { [`${id(feat)}#ability-score`]: { assign: { dex: 1 } } },
    });
    const strike = action('boon-of-irresistible-offense-overwhelming-strike-dex');

    ends(strike.description, 'Chosen: Dexterity.', 'Gewählt: Geschicklichkeit.');
    expect(strike.marks).toBeUndefined();
  });

  it.each([
    { level: 6, actionId: 'circle-of-the-land-natural-recovery-free-circle-spell', en: 'Arid Land', de: 'Trockenes Land' },
    {
      level: 14,
      actionId: 'circle-of-the-land-natures-sanctuary-natures-sanctuary',
      en: 'Arid Land (Fire)',
      de: 'Trockenes Land (Feuer)',
    },
  ])('names the land of the circle in $actionId', ({ level, actionId, en, de }) => {
    const action = (choices: CharacterDraft['choices']) =>
      sheet({ classId: 'druid', level, owned: ['subclass:circle-of-the-land'], choices }).action(actionId);
    const land = { [`${id('feature:circle-of-the-land-circle-of-the-land-spells')}#land`]: { options: ['arid-land'] } };

    ends(action(land).description, `Chosen: ${en}.`, `Gewählt: ${de}.`);
    ends(action({}).description, ...nothing);
  });

  it('adds nothing where the choice is made in play', () => {
    const { action } = sheet({ classId: 'fighter', level: 19, owned: ['feat:boon-of-the-night-spirit'] });

    expect(action('boon-of-the-night-spirit-merge-with-shadows').description!.en!).not.toContain('chosen yet');
  });
});

const text = (en: string) => ({ en, de: `${en} (de)` });

function invented(slug: string, data: Entry['data'], rest: Partial<Entry> = {}): Entry {
  return { id: id(`feature:${slug}`), type: 'feature', name: text(slug), data, ...rest };
}

const spell = (slug: string): Entry => ({
  id: id(`spell:${slug}`),
  type: 'spell',
  name: text(slug),
  data: { level: 1 },
});

const spellPick = (choiceId: string, count = 1) => ({
  id: choiceId,
  type: 'pick' as const,
  count,
  from: { types: ['spell'] },
});

const spells = ['glass-bolt', 'glass-ward', 'glass-1', 'glass-2', 'glass-3', 'glass-4', 'glass-5'].map(spell);
const numbered = Array.from({ length: 21 }, (_, index) => `glass-many-${index}`);

function chooser(entries: Entry[], choices: CharacterDraft['choices']) {
  const draft = armored({ classId: 'fighter', choices });
  return derived({ ...draft, entries: [...draft.entries, ...entries.map((entry) => ({ id: entry.id }))] }, [
    ...entries,
    ...spells,
  ]);
}

describe('actions of an invented entry that names what was chosen', () => {
  const path = invented(
    'glass-path',
    {
      actions: [
        { id: 'gift', text: text('Use your path.'), resource: 'glassGift', chosen: [{ choice: 'path' }] },
        {
          id: 'spell',
          text: text('Cast the chosen spell.'),
          resource: 'glassSpell',
          chosen: [{ choice: 'sun-spell' }, { choice: 'moon-spell' }],
        },
      ],
      uses: ['glassGift', 'glassSpell'].map((resource) => ({
        resource,
        max: { kind: 'fixed', amount: 1 },
        recharge: 'long-rest',
      })),
    },
    {
      choices: [
        {
          id: 'path',
          type: 'pick',
          count: 1,
          options: ['sun', 'moon'].map((slug) => ({
            id: slug,
            label: text(slug),
            grants: [{ type: 'choice', choice: spellPick(`${slug}-spell`) }],
          })),
        },
      ],
    },
  );

  it('names only the spell of the open option', () => {
    const picks = {
      [`${path.id}#sun-spell`]: { entries: [id('spell:glass-bolt')] },
      [`${path.id}#moon-spell`]: { entries: [id('spell:glass-ward')] },
    };
    const of = (option: string) => chooser([path], { ...picks, [`${path.id}#path`]: { options: [option] } });

    ends(of('sun').action('glass-path-gift').description, 'Chosen: sun.', 'Gewählt: sun (de).');
    ends(of('sun').action('glass-path-spell').description, 'Chosen: glass-bolt.', 'Gewählt: glass-bolt (de).');
    ends(of('moon').action('glass-path-spell').description, 'Chosen: glass-ward.', 'Gewählt: glass-ward (de).');
    expect(of('moon').action('glass-path-spell').marks).toEqual([
      mark('glass-ward', 'glass-ward (de)', 'spell:glass-ward'),
    ]);
  });

  it('names options that each grant a resistance, without a resource', () => {
    const skin = invented(
      'glass-skin',
      { actions: [{ id: 'skin', text: text('Resist.'), chosen: [{ choice: 'kinds' }] }] },
      {
        choices: [
          {
            id: 'kinds',
            type: 'pick',
            count: 2,
            options: [
              { id: 'fire', label: { en: 'Fire', de: 'Feuer' }, grants: [resistance('fire')] },
              { id: 'shard', label: { en: 'Shard', de: 'Scherbe' }, grants: [resistance('cold')] },
            ],
          },
        ],
      },
    );

    ends(
      chooser([skin], { [`${skin.id}#kinds`]: { options: ['fire', 'shard'] } }).action('glass-skin-skin').description,
      'Chosen: Fire, Shard (Cold).',
      'Gewählt: Feuer, Scherbe (Kälte).',
    );
  });

  it('names what an assignment raised', () => {
    const ward = invented(
      'glass-ward-pick',
      { actions: [{ id: 'ward', text: text('Ward.'), chosen: [{ choice: 'ward' }] }] },
      { choices: [{ id: 'ward', type: 'assign', targets: ['resistance.acid', 'wis'], patterns: [[1, 1]] }] },
    );

    ends(
      chooser([ward], { [`${ward.id}#ward`]: { assign: { 'resistance.acid': 1, wis: 1 } } }).action(
        'glass-ward-pick-ward',
      ).description,
      'Chosen: Acid, Wisdom.',
      'Gewählt: Säure, Weisheit.',
    );
  });

  it('reads the choice of another entry, and nothing when the character lacks it', () => {
    const source = invented('glass-source', {}, { choices: [spellPick('spell')] });
    const user = invented('glass-user', {
      actions: [{ id: 'use', text: text('Use.'), chosen: [{ choice: 'spell', entry: source.id }] }],
    });
    const picks = { [`${source.id}#spell`]: { entries: [id('spell:glass-bolt')] } };

    ends(
      chooser([source, user], picks).action('glass-user-use').description,
      'Chosen: glass-bolt.',
      'Gewählt: glass-bolt (de).',
    );
    ends(chooser([user], picks).action('glass-user-use').description, ...nothing);
  });

  it('says it in the mark of a part of another action', () => {
    const entry = invented(
      'glass-blow',
      {
        actions: [
          { id: 'blow', text: text('Blow.'), chosen: [] },
          { id: 'sting', partOf: 'blow', text: text('Sting.'), chosen: [{ choice: 'spell' }] },
        ],
      },
      { choices: [spellPick('spell')] },
    );
    const action = chooser([entry], { [`${entry.id}#spell`]: { entries: [id('spell:glass-bolt')] } }).action(
      'glass-blow-blow',
    );

    expect(action.description).toEqual(text('Blow.'));
    expect(action.marks).toEqual([
      {
        label: text('glass-blow'),
        description: { en: 'Sting. Chosen: glass-bolt.', de: 'Sting. (de) Gewählt: glass-bolt (de).' },
      },
      mark('glass-bolt', 'glass-bolt (de)', 'spell:glass-bolt'),
    ]);
  });

  it('names all picks, and marks as many as fit', () => {
    const entry = invented(
      'glass-many',
      { actions: [{ id: 'many', text: text('Many.'), chosen: [{ choice: 'spells' }] }] },
      { choices: [spellPick('spells', 21)] },
    );
    const action = chooser([entry, ...numbered.map(spell)], {
      [`${entry.id}#spells`]: { entries: numbered.map((slug) => id(`spell:${slug}`)) },
    }).action('glass-many-many');

    ends(
      action.description,
      `Chosen: ${numbered.join(', ')}.`,
      `Gewählt: ${numbered.map((slug) => `${slug} (de)`).join(', ')}.`,
    );
    expect(action.marks).toEqual(numbered.slice(0, 20).map((slug) => mark(slug, `${slug} (de)`, `spell:${slug}`)));
  });

  it('names equal option ids of two choices, and no entry that is gone', () => {
    const colors = (choiceId: string, en: string) => ({
      id: choiceId,
      type: 'pick' as const,
      count: 1,
      options: [{ id: 'one', label: text(en) }],
    });
    const entry = invented(
      'glass-pair',
      {
        actions: [
          { id: 'left', text: text('Use.'), chosen: [{ choice: 'left' }, { choice: 'right' }] },
          { id: 'spell', text: text('Use.'), chosen: [{ choice: 'spell' }] },
        ],
      },
      { choices: [colors('left', 'Red'), colors('right', 'Blue'), spellPick('spell')] },
    );
    const { action } = chooser([entry], {
      [`${entry.id}#left`]: { options: ['one'] },
      [`${entry.id}#right`]: { options: ['one'] },
      [`${entry.id}#spell`]: { entries: [id('spell:glass-lost')] },
    });

    ends(action('glass-pair-left').description, 'Chosen: Red, Blue.', 'Gewählt: Red (de), Blue (de).');
    ends(action('glass-pair-spell').description, ...nothing);
  });

  it('keeps the sentence at the end of a long text', () => {
    const entry = invented(
      'glass-long',
      { actions: [{ id: 'long', text: text('x'.repeat(1200)), chosen: [{ choice: 'spell' }] }] },
      { choices: [spellPick('spell')] },
    );
    const { description } = chooser([entry], {}).action('glass-long-long');

    ends(description, ...nothing);
    expect(description!.en!.length).toBeLessThanOrEqual(1000);
  });

  it.each([
    { chosen: 'spell' },
    { chosen: [{}] },
    { chosen: [{ choice: 'spell', entry: 1 }] },
  ])('does not read an action with the invalid value $chosen', ({ chosen }) => {
    const entry = invented('glass-bad', { actions: [{ id: 'bad', text: text('Bad.'), chosen }] });

    expect(chooser([entry], {}).action('glass-bad-bad')).toBeUndefined();
  });
});

const noteIn = (en: string, de: string) => ({ en: `Chosen: ${en}.`, de: `Gewählt: ${de}.` });
const noNote = { en: 'Nothing chosen yet.', de: 'Noch nichts gewählt.' };

function built(classId: string, species: string | undefined, level: number, owned: string[], choices: CharacterDraft['choices']) {
  const draft = armored({ classId, level, owned, choices });
  const extra = species ? [{ id: id(`species:${species}`) }] : [];
  return deriveStats({ ...draft, entries: [...draft.entries, ...extra] }, testHost());
}

describe('the note of a use', () => {
  it.each([
    { list: 'cleric', spell: 'bless', en: 'Bless', de: 'Segnen' },
    { list: 'druid', spell: 'entangle', en: 'Entangle', de: 'Verstricken' },
    { list: 'wizard', spell: 'magic-missile', en: 'Magic Missile', de: 'Magisches Geschoss' },
  ])('links the spell of Magic Initiate ($list) and says when there is none', ({ list, spell, en, de }) => {
    const feat = `feat:magic-initiate-${list}`;
    const resource = `magicInitiate${list[0]!.toUpperCase()}${list.slice(1)}`;
    const of = (choices: CharacterDraft['choices']) =>
      sheet({ classId: 'fighter', owned: [feat], choices }).resources[resource];

    expect(of({ [`${id(feat)}#level-1-spell`]: { entries: [id(`spell:${spell}`)] } })).toEqual({
      max: 1,
      recharge: 'long-rest',
      note: noteIn(`[${en}](entry:dnd-2024:spell:${spell})`, `[${de}](entry:dnd-2024:spell:${spell})`),
    });
    expect(of({})!.note).toEqual(noNote);
  });

  it('says nothing at Wild Shape, which the class gives and other entries spend', () => {
    const { resources } = sheet({
      classId: 'druid',
      level: 14,
      owned: ['subclass:circle-of-the-land'],
      choices: {
        [`${id('feature:druid-wild-shape')}#known-forms`]: { entries: [id('monster:wolf')] },
        [`${id('feature:circle-of-the-land-circle-of-the-land-spells')}#land`]: { options: ['arid-land'] },
      },
    });

    expect(resources.wildShape!.note).toBeUndefined();
  });
});

describe('the note of a row', () => {
  const rows = [
    {
      row: 'circle-of-the-land-natures-ward',
      classId: 'druid',
      level: 10,
      owned: ['subclass:circle-of-the-land'],
      choice: 'circle-of-the-land-circle-of-the-land-spells#land',
      option: 'arid-land',
      en: 'Arid Land (Fire)',
      de: 'Trockenes Land (Feuer)',
    },
    {
      row: 'dragonborn-damage-resistance',
      classId: 'fighter',
      species: 'dragonborn',
      choice: 'species:dragonborn#draconic-ancestry',
      option: 'red',
      en: 'Red (Fire)',
      de: 'Rot (Feuer)',
    },
    {
      row: 'tiefling-otherworldly-presence',
      classId: 'fighter',
      species: 'tiefling',
      choice: 'species:tiefling#spellcasting-ability',
      option: 'cha',
      en: 'Charisma',
      de: 'Charisma',
    },
    {
      row: 'cleric-improved-blessed-strikes',
      classId: 'cleric',
      level: 14,
      choice: 'cleric-blessed-strikes#blessed-strikes',
      option: 'divine-strike',
      en: 'Divine Strike',
      de: 'Göttlicher Schlag',
    },
    {
      row: 'druid-improved-elemental-fury',
      classId: 'druid',
      level: 15,
      choice: 'druid-elemental-fury#elemental-fury',
      option: 'primal-strike',
      en: 'Primal Strike',
      de: 'Urschlag',
    },
  ];

  it.each(rows)('names the pick at $row', ({ row, classId, species, level = 1, owned = [], choice, option, en, de }) => {
    const key = choice.startsWith('species:') ? id(choice) : id(`feature:${choice}`);
    const note = (choices: CharacterDraft['choices']) =>
      built(classId, species, level, owned, choices).entries!.find((found) => found.id === id(`feature:${row}`))!.note;

    expect(note({ [key]: { options: [option] } })).toEqual(noteIn(en, de));
    expect(note({})).toEqual(noNote);
  });
});

describe('an entry of a content pack', () => {
  const gift = invented(
    'glass-gift',
    {
      chosen: [{ choice: 'spell' }],
      actions: [{ id: 'gift', text: text('Use.'), resource: 'glassGift', chosen: [{ choice: 'spell' }] }],
      uses: [{ resource: 'glassGift', max: { kind: 'fixed', amount: 1 }, recharge: 'long-rest' }],
    },
    { type: 'feat', choices: [spellPick('spell')] },
  );
  const named = { ...spell('glass-odd'), name: text('[glass] \\ odd') };
  const of = (entry: Entry, choices: CharacterDraft['choices']) => {
    const draft = armored({ classId: 'fighter', choices });
    const stats = deriveStats(
      { ...draft, entries: [...draft.entries, { id: entry.id }] },
      testHost({ extra: [entry, named, ...spells, ...numbered.map(spell)] }),
    );
    return { use: stats.resources!.glassGift, row: stats.entries!.find((found) => found.id === entry.id)!.note };
  };

  it('names its pick at its row and its use, with the brackets of a name escaped', () => {
    const { use, row } = of(gift, { [`${gift.id}#spell`]: { entries: [named.id] } });
    const written = '\\[glass\\] \\\\ odd';
    const note = noteIn(`[${written}](entry:${named.id})`, `[${written} (de)](entry:${named.id})`);

    expect(row).toEqual(note);
    expect(use!.note).toEqual(note);
  });

  it('names picks without links when the links do not fit a note', () => {
    const many = invented('glass-gift', gift.data, { type: 'feat', choices: [spellPick('spell', 21)] });
    const stats = of(many, { [`${many.id}#spell`]: { entries: numbered.map((slug) => id(`spell:${slug}`)) } });

    expect(stats.row!.en).toMatch(/^Chosen: glass-many-0, glass-many-1, /);
    expect(stats.row!.en).not.toContain('entry:');
    expect(stats.row!.en!.length).toBeLessThanOrEqual(1000);
  });
});

function resistance(type: string) {
  return { type: 'value' as const, target: `resistance.${type}`, amount: 1, mode: 'set' as const };
}
