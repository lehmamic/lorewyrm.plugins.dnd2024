import type { Choice, Entry, EntryFilter, Grant } from '@lorewyrm/plugin-api';

const id = (local: string) => `dnd-2024:${local}`;

function entry(local: string, rest: Partial<Entry> = {}): Entry {
  return { id: id(local), type: local.split(':')[0]!, name: { en: local }, ...rest };
}

const grant = (local: string, as?: string): Grant => ({ type: 'entry', entry: id(local), ...(as ? { as } : {}) });

const pick = (choiceId: string, count: number, from: EntryFilter, grantAs?: string): Choice => ({
  id: choiceId,
  type: 'pick',
  count,
  from,
  ...(grantAs ? { grantAs } : {}),
});

const spell = (slug: string, ...tags: string[]) => entry(`spell:${slug}`, { tags });

export const compendium: Entry[] = [
  entry('class:barbarian', {
    data: { hitDie: 12, savingThrows: ['str', 'con'], weaponProficiencies: ['simple', 'martial'] },
    grants: [grant('feature:barbarian-unarmored-defense')],
  }),
  entry('class:monk', {
    data: {
      hitDie: 8,
      savingThrows: ['str', 'dex'],
      weaponProficiencies: ['simple', 'martial-light'],
      linkedChoices: [{ choice: 'equipment-tool', sameAs: 'tool' }],
    },
    grants: [grant('feature:monk-unarmored-defense')],
    choices: [
      pick('tool', 1, { types: ['tool'] }, 'proficiency'),
      {
        id: 'equipment',
        type: 'pick',
        count: 1,
        options: [
          { id: 'a', grants: [{ type: 'choice', choice: pick('equipment-tool', 1, { types: ['tool'] }) }] },
          { id: 'b', grants: [{ type: 'currency', currency: 'gp', amount: 50 }] },
        ],
      },
    ],
  }),
  entry('class:scribe-mage', {
    data: {
      hitDie: 6,
      savingThrows: ['int', 'wis'],
      spellcastingAbility: 'int',
      choiceRules: [{ choice: 'prepared-spells-1', fromRole: 'spellbook' }],
    },
    progression: { track: 'level', steps: [{ at: 1, values: { maxSpellLevel: 2 } }] },
    choices: [
      pick('cantrips-1', 1, { types: ['spell'], tags: ['wizard', 'cantrip'] }, 'cantrip'),
      pick('spellbook-1', 2, { types: ['spell'], tags: ['wizard', 'leveled'] }, 'spellbook'),
      pick('prepared-spells-1', 1, { types: ['spell'], tags: ['wizard', 'leveled'] }, 'prepared'),
    ],
  }),
  entry('class:guard', {
    data: { hitDie: 10, savingThrows: ['str', 'con'], weaponProficiencies: ['simple', 'martial'] },
    grants: [grant('feature:guard-style'), grant('feature:guard-expertise')],
    choices: [
      pick('skills', 2, { types: ['skill'] }, 'proficiency'),
      {
        id: 'equipment',
        type: 'pick',
        count: 1,
        options: [
          {
            id: 'a',
            grants: [
              grant('armor:chain-mail'),
              grant('armor:shield'),
              grant('weapon:longsword'),
              { type: 'currency', currency: 'gp', amount: 4 },
            ],
          },
          { id: 'b', grants: [{ type: 'currency', currency: 'gp', amount: 155 }] },
        ],
      },
      pick('weapon-mastery-1', 1, { types: ['weapon'] }, 'mastery'),
    ],
  }),
  entry('feature:drill', {
    grants: ['light-armor', 'medium-armor', 'heavy-armor', 'shields'].map((slug) =>
      grant(`proficiency:${slug}`, 'proficiency'),
    ),
  }),
  entry('feature:barbarian-unarmored-defense'),
  entry('feature:monk-unarmored-defense'),
  entry('feature:draconic-sorcery-draconic-resilience'),
  entry('feature:guard-style', { choices: [pick('fighting-style', 1, { types: ['feat'], tags: ['fighting-style'] })] }),
  entry('feature:guard-expertise', {
    data: { choiceRules: [{ choice: 'expertise', requiresRole: 'proficiency', lacksRole: 'expertise' }] },
    choices: [pick('expertise', 1, { types: ['skill'] }, 'expertise')],
  }),
  entry('feat:defense', { tags: ['fighting-style'], prerequisites: { has: id('feature:guard-style') } }),
  entry('feat:strong-style', { tags: ['fighting-style'], prerequisites: { value: 'str', min: 17 } }),
  entry('feat:alert', { tags: ['origin'] }),
  entry('feat:tough', { tags: ['origin'], grants: [{ type: 'value', target: 'hitPoints.max', amount: 2 }] }),
  entry('feat:magic-initiate-wizard', {
    tags: ['origin'],
    choices: [
      pick('cantrips', 1, { types: ['spell'], tags: ['wizard', 'cantrip'] }, 'cantrip'),
      {
        id: 'spellcasting-ability',
        type: 'pick',
        count: 1,
        options: [{ id: 'int' }, { id: 'wis' }, { id: 'cha' }],
      },
    ],
  }),
  entry('background:watcher', { grants: [grant('feat:alert'), grant('skill:perception', 'proficiency')] }),
  entry('background:scholar', { grants: [grant('feat:magic-initiate-wizard')] }),
  entry('species:versatile-folk', {
    choices: [
      pick('skillful', 1, { types: ['skill'] }, 'proficiency'),
      pick('versatile', 1, { types: ['feat'], tags: ['origin'] }),
    ],
  }),
  entry('species:keen-folk', {
    choices: [
      pick(
        'keen-senses',
        1,
        { types: ['skill'], ids: ['skill:history', 'skill:perception', 'skill:stealth'].map(id) },
        'proficiency',
      ),
    ],
  }),
  entry('tool:flute'),
  {
    ...spell('spark', 'wizard', 'cantrip'),
    rolls: [{ id: 'attack', type: 'attack', stat: 'spellAttack', damage: [{ type: 'damage', dice: '1d10' }] }],
  },
  spell('glow', 'wizard', 'cantrip'),
  spell('mist', 'wizard', 'leveled', 'level-1'),
  spell('gust', 'wizard', 'leveled', 'level-2'),
  spell('storm', 'wizard', 'leveled', 'level-3'),
];
