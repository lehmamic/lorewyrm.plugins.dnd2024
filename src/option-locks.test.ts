import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type ChoiceSelection,
  type Entry,
  type LocalizedText,
  matchesFilter,
} from '@lorewyrm/plugin-api';

import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const picks = (...locals: string[]): ChoiceSelection => ({ entries: locals.map(id) });

const spell = (slug: string, tags: string[], damage?: string): Entry => ({
  id: id(`spell:${slug}`),
  type: 'spell',
  name: { en: slug },
  tags,
  data: { level: tags.includes('cantrip') ? 0 : 1, range: { feet: 60 } },
  ...(damage
    ? { rolls: [{ id: slug, label: { en: slug }, type: 'attack', stat: 'spellAttack', damage: [{ dice: damage, type: 'damage' }] }] }
    : {}),
});

const invented: Entry[] = [
  spell('glass-dart', ['warlock', 'cantrip'], '1d6'),
  spell('glass-chime', ['warlock', 'cantrip']),
  {
    id: id('feature:glass-edge'),
    type: 'feature',
    name: { en: 'Glass Edge', de: 'Glasschneide' },
    tags: ['eldritch-invocation'],
    prerequisites: { value: 'level', min: 2 },
    data: {
      class: 'warlock',
      prerequisiteNote: { en: 'a cantrip of glass that deals damage', de: 'ein Zaubertrick aus Glas, der Schaden bewirkt' },
      choiceRules: [{ choice: 'cantrip', requiresRole: 'cantrip', requiresRoll: 'damage' }],
    },
    choices: [{ id: 'cantrip', type: 'pick', count: 1, from: { types: ['spell'], tags: ['cantrip', 'warlock'] } }],
  },
  {
    id: id('feat:glass-will'),
    type: 'feat',
    name: { en: 'Glass Will' },
    tags: ['general'],
    data: { category: 'general', choiceRules: [{ choice: 'ability', lacksRole: 'proficiency' }] },
    choices: [
      {
        id: 'ability',
        type: 'pick',
        count: 1,
        options: ['str', 'int', 'wis'].map((ability) => ({
          id: ability,
          label: { en: ability },
          grants: [
            { type: 'value', target: ability, amount: 1 },
            { type: 'entry', entry: id(`proficiency:save-${ability}`), as: 'proficiency' },
          ],
        })),
      },
    ],
  },
];

const hosts = { en: testHost({ extra: invented }), de: testHost({ extra: invented, locale: 'de' }) };

function character(classId: string, level: number, choices: Record<string, ChoiceSelection>): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level,
    values: { str: 13, dex: 14, con: 12, int: 10, wis: 12, cha: 16 },
    choices: Object.fromEntries(Object.entries(choices).map(([key, selection]) => [id(key), selection])),
    entries: [{ id: id(`class:${classId}`) }],
  };
}

type Workflow = 'create' | 'level-up';

function reasonsAt(
  step: string,
  draft: CharacterDraft,
  key: string,
  locale: 'en' | 'de' = 'en',
  workflow: Workflow = 'create',
): Record<string, string> {
  const { states } = options({ workflow, step, character: draft }, hosts[locale]);
  const limits = (states?.[id(key)]?.limits ?? []).filter(({ max }) => max === 0);
  return Object.fromEntries(limits.flatMap(({ options: ids, reason }) => ids.map((locked) => [locked, reason ?? ''])));
}

function isListed(step: string, draft: CharacterDraft, key: string, entry: Entry): boolean {
  const { choices = [] } = options({ workflow: 'create', step, character: draft }, hosts.en);
  const choice = choices.find((offered) => offered.key === id(key))?.choice;
  return choice?.type === 'pick' && matchesFilter(entry, choice.from);
}

const codes = (step: string, draft: CharacterDraft, key: string, workflow: Workflow = 'create') =>
  validateStep({ workflow, step, character: draft }, hosts.en).flatMap(({ choice, code }) =>
    choice === id(key) ? [code] : [],
  );

const noteOf = ({ data }: Entry) => (data as { prerequisiteNote?: LocalizedText } | undefined)?.prerequisiteNote;

describe('an option that needs a cantrip that deals damage', () => {
  const invocations = 'class:warlock#eldritch-invocations-2';
  const cantrips = 'class:warlock#cantrips-1';
  const needing = packEntries.filter((entry) => noteOf(entry));
  const first = { en: 'Choose it in the step “Spells” first', de: 'Wähle zuerst im Schritt „Zauber“' };

  it.each(needing.map((entry) => [entry.name.en, entry] as const))(
    'is listed and locked with the whole reason before the spells are picked: %s',
    (_, entry) => {
      const draft = character('warlock', 2, {});

      expect(isListed('class', draft, invocations, entry)).toBe(true);
      for (const locale of ['en', 'de'] as const) {
        const reason = reasonsAt('class', draft, invocations, locale)[entry.id];

        expect(reason).toContain(noteOf(entry)![locale]);
        expect(reason).toContain(first[locale]);
      }
    },
  );

  it.each(needing.map((entry) => [entry.name.en, entry] as const))(
    'stays locked beside cantrips without damage and opens with one that deals damage: %s',
    (_, entry) => {
      const withCantrips = (...slugs: string[]) =>
        character('warlock', 2, { [cantrips]: picks(...slugs.map((slug) => `spell:${slug}`)) });

      expect(reasonsAt('class', withCantrips('mage-hand', 'minor-illusion'), invocations)[entry.id]).toContain(
        noteOf(entry)!.en,
      );
      expect(reasonsAt('class', withCantrips('mage-hand', 'eldritch-blast'), invocations)).not.toHaveProperty([entry.id]);
    },
  );

  it('stays locked at the level-up when the only cantrip that deals damage comes from the feat of another class', () => {
    const spear = 'feature:warlock-eldritch-spear';
    const warlock = (...cantripsOfClass: string[]): CharacterDraft => {
      const draft = character('warlock', 2, {
        'species:elf#lineage': { options: ['wood-elf'] },
        'feat:magic-initiate-wizard#cantrips': picks('spell:acid-splash', 'spell:light'),
        [cantrips]: picks(...cantripsOfClass),
      });
      return { ...draft, entries: [...draft.entries, { id: id('background:sage') }, { id: id('species:elf') }] };
    };
    const elfSage = warlock('spell:mage-hand', 'spell:minor-illusion');
    const withSpear = { ...elfSage, choices: { ...elfSage.choices, [id(invocations)]: picks(spear) } };
    const withBlast = warlock('spell:mage-hand', 'spell:eldritch-blast');

    expect(reasonsAt('features', elfSage, invocations, 'en', 'level-up')[id(spear)]).toBe(
      'From level 2. Prerequisite: a Warlock Cantrip That Deals Damage. Choose it in the step “Spells” first, then come back to this choice.',
    );
    expect(reasonsAt('features', elfSage, invocations, 'de', 'level-up')[id(spear)]).toContain(
      'ein Hexenmeisterzaubertrick, der Schaden bewirkt',
    );
    expect(codes('features', withSpear, invocations, 'level-up')).toContain('prerequisite-unmet');
    expect(reasonsAt('features', withBlast, invocations, 'en', 'level-up')).not.toHaveProperty([id(spear)]);
  });

  it('names every part of the prerequisite at a level that is too low', () => {
    const reason = reasonsAt('class', character('warlock', 1, {}), 'class:warlock#eldritch-invocations-1')[
      id('feature:warlock-agonizing-blast')
    ];

    expect(reason).toContain('From level 2');
    expect(reason).toContain(noteOf(packEntries.find((entry) => entry.id === id('feature:warlock-agonizing-blast'))!)!.en);
  });

  it('can be picked in a Warlock who is created in the order of the steps', () => {
    const inClass = character('warlock', 2, {
      [invocations]: picks('feature:warlock-devils-sight', 'feature:warlock-eldritch-mind'),
    });
    expect(codes('class', inClass, invocations)).toEqual([]);

    const inSpells = {
      ...inClass,
      choices: { ...inClass.choices, [id(cantrips)]: picks('spell:eldritch-blast', 'spell:mage-hand') },
    };
    expect(codes('spells', inSpells, cantrips)).toEqual([]);

    const backInClass = {
      ...inSpells,
      choices: {
        ...inSpells.choices,
        [id(invocations)]: picks('feature:warlock-devils-sight', 'feature:warlock-agonizing-blast'),
      },
    };
    expect(codes('class', backInClass, invocations)).toEqual([]);
    expect(codes('spells', backInClass, 'feature:warlock-agonizing-blast#cantrip')).toEqual(['missing']);

    const finished = {
      ...backInClass,
      choices: { ...backInClass.choices, [id('feature:warlock-agonizing-blast#cantrip')]: picks('spell:eldritch-blast') },
    };
    expect(codes('class', finished, invocations)).toEqual([]);
    expect(codes('spells', finished, 'feature:warlock-agonizing-blast#cantrip')).toEqual([]);
  });

  it('is refused with the same reason when it comes from a content pack', () => {
    const picked = (...cantrip: string[]) =>
      character('warlock', 2, { [invocations]: picks('feature:glass-edge'), [cantrips]: picks(...cantrip) });

    expect(codes('class', picked('spell:glass-chime'), invocations)).toContain('prerequisite-unmet');
    expect(reasonsAt('class', picked('spell:glass-chime'), invocations)[id('feature:glass-edge')]).toContain(
      'a cantrip of glass that deals damage',
    );
    expect(codes('class', picked('spell:glass-dart'), invocations)).not.toContain('prerequisite-unmet');
    expect(reasonsAt('class', picked('spell:glass-dart'), invocations)).not.toHaveProperty([id('feature:glass-edge')]);
  });

  it('offers only cantrips that the character knows, also from a content pack', () => {
    const draft = character('warlock', 2, {
      [invocations]: picks('feature:warlock-agonizing-blast'),
      [cantrips]: picks('spell:eldritch-blast', 'spell:mage-hand'),
    });
    const known = {
      ...draft,
      choices: { ...draft.choices, [id(cantrips)]: picks('spell:eldritch-blast', 'spell:glass-dart') },
    };
    const own = 'feature:warlock-agonizing-blast#cantrip';
    const dart = invented[0]!;

    expect(isListed('spells', draft, own, dart)).toBe(false);
    expect(isListed('spells', known, own, dart)).toBe(true);
    expect(reasonsAt('spells', known, own)).not.toHaveProperty([dart.id]);
  });
});

describe('a feat that raises an ability and gives its saving throw', () => {
  const at = 'class:fighter#feat-4';
  const own = 'feat:glass-will#ability';
  const of = (option?: string) =>
    character('fighter', 4, { [at]: picks('feat:glass-will'), ...(option ? { [own]: { options: [option] } } : {}) });

  it('locks only the saving throws that the character has from elsewhere', () => {
    expect(reasonsAt('class', of(), own)).toEqual({ str: 'You already have this.' });
    expect(reasonsAt('class', of('wis'), own)).toEqual({ str: 'You already have this.' });
    expect(codes('class', of('wis'), own)).toEqual([]);
    expect(codes('class', of('str'), own)).toContain('not-allowed');
  });
});
