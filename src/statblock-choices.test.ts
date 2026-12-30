import { describe, expect, it } from 'vitest';

import { settleStatblockChoices, type StatblockReadRequest } from '@lorewyrm/plugin-api';
import { createTestHostApi } from '@lorewyrm/plugin-api/testing';

import plugin from './system';
import { packEntries } from './test/pack';

type Locale = 'en' | 'de';
type Picks = Record<string, string[]>;

const hosts = {
  en: createTestHostApi({ entries: packEntries, locale: 'en' }),
  de: createTestHostApi({ entries: packEntries, locale: 'de' }),
};
const monsters = packEntries.filter(({ type }) => type === 'monster');

const requestOf = (slug: string, locale: Locale): StatblockReadRequest => {
  const { name, description, data } = monsters.find(({ id }) => id === `dnd-2024:monster:${slug}`)!;
  return { name: name[locale]!, description: description![locale]!, data };
};

const invented = (description: string | undefined, data: Record<string, unknown>): StatblockReadRequest => ({
  name: 'Glass Sprite',
  ...(description === undefined ? {} : { description }),
  data,
});

const choicesOf = (request: StatblockReadRequest, locale: Locale = 'en') =>
  plugin.statblockChoices!(request, hosts[locale]);

const optionIds = (request: StatblockReadRequest, id: string) =>
  choicesOf(request)
    .find((choice) => choice.id === id)
    ?.options.map((option) => option.id);

async function read(request: StatblockReadRequest, picks: Picks, locale: Locale = 'en') {
  const { choices } = await settleStatblockChoices(
    (settled) => choicesOf({ ...request, choices: settled }, locale),
    Object.fromEntries(Object.entries(picks).map(([id, options]) => [id, { options }])),
  );
  return plugin.readStatblock!({ ...request, choices }, hosts[locale]);
}

const plain = (text: string) => text.replace(/\s+/g, ' ');
const both = (en: string, de: string) => ({ en, de });
const languages = (count: number) => ({ id: 'languages', kind: 'languages', count });
const mood = {
  id: 'mood',
  kind: 'text',
  label: both('Mood', 'Laune'),
  options: [
    { id: 'calm', label: both('Calm', 'Ruhig') },
    { id: 'wild', label: both('Wild $& $1', 'Wild') },
  ],
  replaces: [{ text: both('some mood', 'irgendeine Laune'), with: both('{option} mood', 'Laune {option}') }],
};
const craft = {
  id: 'craft',
  kind: 'skill',
  label: both('Craft', 'Handwerk'),
  replaces: [{ text: both('any one skill', 'irgendeine Fertigkeit'), with: both('{option}', '{option}') }],
};

describe('statblockChoices', () => {
  it('offers the choices in the order size, then data', () => {
    const [size, training, ...others] = choicesOf(requestOf('commoner', 'en'));

    expect(others).toEqual([]);
    expect(size).toEqual({
      id: 'size',
      type: 'pick',
      label: both('Size', 'Größe'),
      count: 1,
      options: [
        {
          id: 'medium',
          label: both('Medium', 'Mittelgroß'),
          description: both('Controls a space of 5 by 5 feet.', 'Kontrolliert einen Bereich von 1,5 m x 1,5 m.'),
        },
        {
          id: 'small',
          label: both('Small', 'Klein'),
          description: both('Controls a space of 5 by 5 feet.', 'Kontrolliert einen Bereich von 1,5 m x 1,5 m.'),
        },
      ],
    });
    expect(training).toMatchObject({
      id: 'training',
      label: both('Training', 'Ausbildung'),
      description: { en: expect.stringContaining('Advantage'), de: expect.stringContaining('im Vorteil') },
      count: 1,
    });
    expect(training!.options).toHaveLength(18);
    expect(choicesOf(requestOf('archmage', 'en')).map(({ id, count }) => [id, count])).toEqual([
      ['size', 1],
      ['languages', 5],
    ]);
  });

  it('offers the languages with their summary, without the known ones', () => {
    const [choice] = choicesOf(requestOf('ghost', 'en'));
    const ids = choice!.options.map(({ id }) => id);

    expect(ids).toHaveLength(18);
    expect(ids).not.toContain('common');
    expect(ids).toEqual(expect.arrayContaining(['undercommon', 'common-sign-language']));
    expect(choice!.options.find(({ id }) => id === 'elvish')).toMatchObject({
      label: both('Elvish', 'Elfisch'),
      description: { en: expect.any(String), de: expect.any(String) },
    });
  });

  it.each([
    ['Undercommon', 'undercommon', 'common'],
    ['Common Sign Language', 'common-sign-language', 'common'],
    ['Deep\u00a0Speech; telepathy 60 ft.', 'deep-speech', 'common'],
  ])('knows from "%s" only the language it names', (named, known, other) => {
    const ids = optionIds(invented('', { languages: named, choices: [languages(1)] }), 'languages');

    expect(ids).not.toContain(known);
    expect(ids).toContain(other);
  });

  it('offers no skill that the stat block has', () => {
    const ids = optionIds(invented('', { skills: { stealth: 4 }, choices: [craft] }), 'craft');

    expect(ids).toHaveLength(17);
    expect(ids).not.toContain('stealth');
  });

  it('offers a skill to a second choice only while the first one has not taken it', async () => {
    const replaces = [{ text: both('one more', 'noch eine'), with: both('{option}', '{option}') }];
    const second = { ...craft, id: 'second-craft', replaces };
    const request = invented('**Senses** Passive Perception 10', { cr: 0, choices: [craft, second] });
    const picked = { ...request, choices: { craft: { options: ['perception'] } } };

    expect(optionIds(request, 'second-craft')).toContain('perception');
    expect(optionIds(picked, 'second-craft')).not.toContain('perception');
    expect(optionIds(picked, 'craft')).toContain('perception');
    expect(await read(request, { craft: ['perception'], 'second-craft': ['perception'] })).toMatchObject({
      skills: [{ id: 'perception', bonus: 2 }],
      senses: 'Passive Perception 12',
    });
    expect(await read(request, { craft: ['perception'], 'second-craft': ['arcana'] })).toMatchObject({
      skills: [
        { id: 'arcana', bonus: 2 },
        { id: 'perception', bonus: 2 },
      ],
    });
  });

  it('asks once for languages', () => {
    const choices = [languages(1), { ...languages(2), id: 'more-languages' }];

    expect(choicesOf(invented('', { choices })).map(({ id }) => id)).toEqual(['languages']);
  });

  it('never asks for more languages than are left', () => {
    const known = packEntries
      .filter(({ type, id }) => type === 'language' && !/:(?:orc|elvish)$/.test(id))
      .map(({ name }) => name.en)
      .join(', ');

    expect(choicesOf(invented('', { languages: known, choices: [languages(5)] }))).toMatchObject([
      { count: 2, options: [{ id: 'elvish' }, { id: 'orc' }] },
    ]);
  });

  it.each([
    ['no list', 'languages'],
    ['no object', ['languages']],
    ['an unknown kind', [{ ...mood, kind: 'glass' }]],
    ['an id that is no slug', [{ ...mood, id: 'Big Mood' }]],
    ['no other language', [languages(0)]],
    ['more languages than there are words for', [languages(6)]],
    ['a label without English', [{ ...mood, label: { de: 'Laune' } }]],
    ['no options', [{ ...mood, options: [] }]],
    ['only unreadable options', [{ ...mood, options: [{ id: 'calm' }, 'wild'] }]],
    ['no phrases', [{ ...mood, replaces: [] }]],
    ['an empty phrase', [{ ...mood, replaces: [{ text: { en: ' ' }, with: { en: 'x' } }] }]],
    ['an advantage that is a text', [{ ...craft, advantage: 'yes' }]],
  ])('ignores %s', (_, choices) => {
    expect(choicesOf(invented('', { choices }))).toEqual([]);
  });

  it('keeps the readable choices and options, each id once', () => {
    const options = [
      ...mood.options,
      { id: 'calm', label: both('Again', 'Nochmal') },
      { id: 'odd' },
      { id: 'dull', label: both('Dull', 'Matt'), description: both('Nothing glows.', 'Nichts leuchtet.') },
      { id: 'dim', label: both('Dim', 'Trüb'), description: 'No text' },
    ];
    const request = invented('', { size: ['Small', 'Large', 'glass'], choices: [null, { ...mood, options }, mood] });

    expect(choicesOf(request)).toMatchObject([
      { id: 'size', options: [{ id: 'small' }, { id: 'large' }] },
      {
        id: 'mood',
        options: [
          { id: 'calm', label: { en: 'Calm' } },
          { id: 'wild' },
          { id: 'dull', description: both('Nothing glows.', 'Nichts leuchtet.') },
          { id: 'dim' },
        ],
      },
    ]);
    expect(choicesOf(request)[1]!.options.at(-1)).not.toHaveProperty('description');
  });

  it.each([['medium'], [['medium']], [['medium', 'Medium']], [undefined]])('asks for no size with %j', (size) => {
    expect(choicesOf(invented('', { size }))).toEqual([]);
  });
});

describe('readStatblock with picks', () => {
  it.each([
    ['en', 'commoner', { size: ['small'] }, 'size', 'small'],
    ['en', 'ghost', { languages: ['elvish'] }, 'languages', 'Common, Elvish'],
    ['de', 'ghost', { languages: ['elvish'] }, 'languages', 'Gemeinsprache, Elfisch'],
    ['en', 'noble', { languages: ['elvish'] }, 'languages', 'Common, Elvish, plus one other language'],
    ['de', 'noble', { languages: ['elvish'] }, 'languages', 'Gemeinsprache, Elfisch und eine weitere Sprache'],
    ['en', 'mage', { languages: ['elvish'] }, 'languages', 'Common, Elvish, plus two other languages'],
    ['de', 'mage', { languages: ['elvish'] }, 'languages', 'Gemeinsprache, Elfisch und zwei weitere Sprachen'],
    ['en', 'mage', { languages: ['orc', 'elvish', 'draconic'] }, 'languages', 'Common, Draconic, Elvish, Orc'],
    ['en', 'zombie', { languages: ['elvish'] }, 'languages', 'Understands Common and Elvish but can’t speak'],
    [
      'de',
      'zombie',
      { languages: ['elvish'] },
      'languages',
      'Versteht Gemeinsprache und Elfisch, kann jedoch nicht sprechen',
    ],
    [
      'en',
      'stone-golem',
      { languages: ['elvish', 'draconic'] },
      'languages',
      'Understands Common, Draconic, and Elvish but can’t speak',
    ],
    [
      'de',
      'stone-golem',
      { languages: ['elvish', 'draconic'] },
      'languages',
      'Versteht Gemeinsprache, Drakonisch und Elfisch, kann jedoch nicht sprechen',
    ],
    [
      'en',
      'stone-golem',
      { languages: ['elvish'] },
      'languages',
      'Understands Common and Elvish plus one other language but can’t speak',
    ],
    [
      'de',
      'stone-golem',
      { languages: ['elvish'] },
      'languages',
      'Versteht Gemeinsprache, Elfisch und eine weitere Sprache, kann jedoch nicht sprechen',
    ],
    ['en', 'half-dragon', { 'draconic-origin': ['fire'] }, 'resistances', 'Fire'],
    ['de', 'half-dragon', { 'draconic-origin': ['cold'] }, 'resistances', 'Kälte'],
    ['en', 'swarm-of-insects', { speed: ['fly'] }, 'speed', '20 ft., Fly 20 ft.'],
    ['de', 'swarm-of-insects', { speed: ['climb'] }, 'speed', '6 m, Klettern 6 m'],
    ['en', 'otherworldly-steed', {}, 'type', 'Celestial, Fey, or Fiend (Your Choice)'],
    ['en', 'otherworldly-steed', { 'creature-type': ['fey'] }, 'type', 'Fey'],
    ['de', 'otherworldly-steed', { 'creature-type': ['celestial'] }, 'type', 'Celestisches Wesen'],
    ['en', 'animated-object', {}, 'type', 'Huge or Smaller Construct'],
    ['de', 'animated-object', {}, 'type', 'Konstrukt von höchstens riesiger Größe'],
    ['en', 'animated-object', { size: ['large'] }, 'type', 'Construct'],
    ['de', 'animated-object', { size: ['large'] }, 'type', 'Konstrukt'],
    ['en', 'animated-object', { size: ['large'] }, 'size', 'large'],
  ] as [Locale, string, Picks, string, string][])('%s: %s with %j', async (locale, slug, picks, field, expected) => {
    const statblock = await read(requestOf(slug, locale), picks, locale);

    expect(plain(String(statblock[field]))).toBe(expected);
  });

  it('gives the commoner the bonus of a skill and names it in the trait', async () => {
    const statblock = await read(requestOf('commoner', 'en'), { training: ['stealth'] });

    expect(statblock).toMatchObject({
      skills: [{ id: 'stealth', bonus: 2 }],
      senses: 'Passive Perception 10',
      traits:
        '***Training.*** The commoner has proficiency in Stealth and has Advantage whenever it makes an ability check using that skill.',
    });
    expect(plugin.describeStatblock!({ data: statblock }, hosts.en).facts).toContainEqual({
      label: 'Skills',
      value: 'Stealth +2',
    });
  });

  it.each([
    ['en', 'Passive Perception 17', 'proficiency in Perception and has'],
    ['de', 'Passive Wahrnehmung 17', 'Übung in Wahrnehmung und ist'],
  ] as const)('raises Passive Perception by proficiency and Advantage (%s)', async (locale, senses, trait) => {
    const statblock = await read(requestOf('commoner', locale), { training: ['perception'] }, locale);

    expect(plain(String(statblock.senses))).toBe(senses);
    expect(statblock).toMatchObject({
      skills: [{ id: 'perception', bonus: 2 }],
      traits: expect.stringContaining(trait),
    });
  });

  it('replaces the damage type of the half-dragon everywhere', async () => {
    const english = await read(requestOf('half-dragon', 'en'), { 'draconic-origin': ['fire'] });
    const german = await read(requestOf('half-dragon', 'de'), { 'draconic-origin': ['acid'] }, 'de');

    expect(String(english.actions).match(/\) Fire damage\./g)).toHaveLength(2);
    expect(english.traits).toContain('a type of dragon associated with Fire damage.');
    expect(String(german.actions).match(/\) Säureschaden\./g)).toHaveLength(2);
    expect(german.traits).toContain('die mit Säureschaden assoziiert ist.');
  });

  it('replaces the damage type of the breath of the draconic spirit', async () => {
    const picks = { 'breath-weapon': ['cold'] };

    expect((await read(requestOf('draconic-spirit', 'en'), picks)).actions).toContain('2d6 Cold damage.');
    expect((await read(requestOf('draconic-spirit', 'de'), picks, 'de')).actions).toContain('2W6 Kälteschaden.');
  });

  it('keeps the skills of a monster and uses the proficiency bonus of its challenge rating', async () => {
    const data = {
      cr: 9,
      abilities: { wis: 14, dex: { score: 16, mod: 3 } },
      skills: { stealth: 11 },
      senses: { darkvision: 60, passivePerception: 12 },
      choices: [craft],
    };

    expect(await read(invented(undefined, data), { craft: ['perception'] })).toMatchObject({
      skills: [
        { id: 'perception', bonus: 6 },
        { id: 'stealth', bonus: 11 },
      ],
      senses: 'Darkvision 60 ft., Passive Perception 16',
    });
    expect(await read(invented(undefined, data), { craft: ['acrobatics'] })).toMatchObject({
      skills: [
        { id: 'acrobatics', bonus: 7 },
        { id: 'stealth', bonus: 11 },
      ],
      senses: 'Darkvision 60 ft., Passive Perception 12',
    });
  });

  it('raises Passive Perception in the senses only', async () => {
    const description =
      '**Senses** Blindsight 10 ft.; Passive\u00a0Perception 12 **CR** 1\n\n### Traits\n\nHides from Passive Perception 15.';
    const statblock = await read(invented(description, { cr: 1, choices: [craft] }), { craft: ['perception'] });

    expect(statblock).toMatchObject({
      senses: 'Blindsight 10 ft.; Passive\u00a0Perception 14',
      traits: 'Hides from Passive Perception 15.',
    });
  });

  it('writes an English text in English under a German locale', async () => {
    const description =
      '**Languages** Common plus\u00a0one other\nlanguage\n\n### Traits\n\nIt is in some\u00a0mood and knows any one skill.';
    const data = { languages: 'Common plus one other language', choices: [languages(1), mood, craft] };
    const picks = { languages: ['elvish'], mood: ['calm'], craft: ['stealth'] };

    expect(await read(invented(description, data), picks, 'de')).toMatchObject({
      traits: expect.stringContaining('It is in Calm mood and knows Stealth.'),
    });
    expect(
      await read(invented('**Languages** Common plus\u00a0one other language', data), picks, 'de'),
    ).toMatchObject({ languages: 'Common, Elvish' });
  });

  it('works out the lines of the data without a description', async () => {
    const data = {
      languages: 'Common plus one other language',
      resistances: 'Damage of some mood',
      senses: 'Passive Perception 10',
      choices: [languages(1), mood, craft],
    };
    const picks = { languages: ['giant'], mood: ['wild'], craft: ['perception'] };

    expect(await read(invented(undefined, data), picks)).toMatchObject({
      languages: 'Common, Giant',
      resistances: 'Damage of Wild $& $1 mood',
      senses: 'Passive Perception 12',
    });
  });

  it.each([
    ['Common, Draconic plus one other language', 'Common, Draconic, Elvish'],
    ['Common and Draconic plus one other language; telepathy 60 ft.', 'Common, Draconic, Elvish; telepathy 60 ft.'],
    [
      'Understands Common and Draconic plus one other language but can’t speak',
      'Understands Common, Draconic, and Elvish but can’t speak',
    ],
    ['Common, Draconic, plus one other language', 'Common, Draconic, Elvish'],
    ['Glassish plus one other language', 'Glassish, Elvish'],
    ['Glassish, plus one other language', 'Glassish, Elvish'],
    [
      'Versteht Drakonisch, Gemeinsprache und eine weitere Sprache, schweigt',
      'Versteht Drakonisch, Gemeinsprache und Elfisch, schweigt',
    ],
  ])('adds to the languages of "%s"', async (line, expected) => {
    const request = invented(`**Languages** ${line}`, { choices: [languages(1)] });

    expect(await read(request, { languages: ['elvish'] })).toMatchObject({ languages: expected });
  });

  it('leaves the other sentences of a text alone', async () => {
    const request = invented('It walks, talks, and knows Common plus one other language.', { choices: [languages(1)] });

    expect((await read(request, { languages: ['elvish'] })).traits).toBe(
      'It walks, talks, and knows Common and Elvish.',
    );
  });
});

describe('readStatblock with picks and a text after the separator', () => {
  it.each([
    ['en', 'commoner', { training: ['perception'] }, '**Senses** Passive Perception 40'],
    ['de', 'noble', { languages: ['elvish'] }, 'Gemeinsprache und eine weitere Sprache'],
    ['en', 'half-dragon', { 'draconic-origin': ['fire'] }, '### Actions\n\nIt breathes.'],
  ] as [Locale, string, Picks, string][])('%s: %s ignores the text', async (locale, slug, picks, text) => {
    const request = requestOf(slug, locale);
    const description = `${request.description}\n\n---\n\n${text}`;

    expect(await read({ ...request, description }, picks, locale)).toEqual(await read(request, picks, locale));
  });
});

describe('the open decisions of the pack', () => {
  const signs = [
    {
      text: /GM’s choice|nach Wahl des SL|\(your choice|\(nach deiner Wahl/i,
      isAnsweredBy: (id: string) => id !== 'size' && id !== 'languages',
    },
    {
      text: /plus \w+ other languages?|weitere Sprachen?/,
      isAnsweredBy: (id: string) => id === 'languages',
    },
  ];
  const madeInPlay = new Map([['dnd-2024:monster:aboleth', 'the place where it revives is chosen after its death']]);
  const open = monsters.filter(({ id }) => !madeInPlay.has(id));

  it.each(['en', 'de'] as const)('are all offered (%s)', (locale) => {
    const missing = open.flatMap(({ id, name, description, data }) => {
      const text = plain(description![locale]!);
      const offered = choicesOf({ name: name[locale]!, description: text, data }, locale).map((choice) => choice.id);
      const sizes: unknown = data?.size;
      return [
        ...signs.filter((sign) => sign.text.test(text) && !offered.some(sign.isAnsweredBy)).map((sign) => `${sign.text}`),
        ...(Array.isArray(sizes) && sizes.length > 1 && !offered.includes('size') ? ['size'] : []),
      ].map((sign) => `${id} ${sign}`);
    });

    expect(missing).toEqual([]);
  });

  it('are found in the pack', () => {
    const count = (kind: string) =>
      open.filter(({ data }) => choicesOf({ name: 'x', data }).some(({ id }) => id === kind)).length;

    expect({ size: count('size'), languages: count('languages') }).toEqual({ size: 37, languages: 32 });
  });

  it.each(['en', 'de'] as const)('leave no open phrase once everything is picked (%s)', async (locale) => {
    const left: string[] = [];
    for (const { id, name, description, data } of open) {
      const request = { name: name[locale]!, description: description![locale]!, data };
      const choices = choicesOf(request, locale);
      const rounds = Math.max(0, ...choices.map(({ options }) => options.length));
      for (let round = 0; round < rounds; round++) {
        const picks = Object.fromEntries(
          choices.map(({ id: key, count, options }) => [
            key,
            Array.from({ length: count }, (_, index) => options[(round + index) % options.length]!.id),
          ]),
        );
        const statblock = await read(request, picks, locale);
        const text = plain(Object.values(statblock).filter((value) => typeof value === 'string').join('\n'));
        const replaced = Array.isArray(data?.choices) ? data.choices : [];
        const phrases = replaced.flatMap(({ replaces = [] }: { replaces?: { text: Record<Locale, string> }[] }) =>
          replaces.map((replacement) => replacement.text[locale]),
        );
        if (
          signs.some((sign) => sign.text.test(text)) ||
          phrases.some((phrase: string) => text.includes(phrase)) ||
          statblock.size === 'small-or-medium'
        ) {
          left.push(`${id} ${JSON.stringify(picks)}`);
        }
      }
    }

    expect(left).toEqual([]);
  });

  it('are named by phrases that stand in the description', () => {
    const missing = open.flatMap(({ id, description, data }) => {
      const choices = Array.isArray(data?.choices) ? data.choices : [];
      return choices.flatMap(({ replaces = [] }: { replaces?: { text: Record<Locale, string> }[] }) =>
        replaces.flatMap(({ text }) =>
          (['en', 'de'] as const)
            .filter((locale) => !plain(description![locale]!).includes(text[locale]))
            .map((locale) => `${id} ${text[locale]}`),
        ),
      );
    });

    expect(missing).toEqual([]);
  });
});
