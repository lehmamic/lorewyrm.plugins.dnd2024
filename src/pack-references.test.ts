import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type EntryFilter, layoutSectionIds, matchesFilter } from '@lorewyrm/plugin-api';

import { describeStatblock } from './describe-statblock';
import { levelUpWorkflow } from './class-levels';
import { hitPointMethodId, rollMethod } from './hit-points';
import { isItem } from './inventory';
import { optionTexts } from './option-texts';
import { originKinds } from './origins';
import { readStatblock } from './read-statblock';
import { lineIds, sectionIds, sizes } from './statblock-texts';
import { abilityKeys, skills, textsFor, xpByChallengeRating } from './tables';
import { fighter, testHost } from './test/characters';
import { isBelow, isKnownBind, known, knownEntries } from './test/known';
import { pack, packEntries } from './test/pack';
import { everyCheck, everySave, valueRulesOf } from './value-rules';
import { options, validateStep } from './workflow';

const host = testHost();
const sheet = pack.sheet!;
const views = pack.entryViews!;
const sheetFields = sheet.sections.flatMap((section) => section.fields);
// Why: a section of the area preview stands beside the steps of a workflow and not on the sheet.
const shownFields = sheet.sections.filter(({ area }) => area !== 'preview').flatMap((section) => section.fields);
const parts = sheet.print!.pages.flatMap((page) => page.blocks.flatMap((block) => block.parts));
const conditions = sheetFields.find(({ widget }) => widget === 'conditions')!;
const offeredConditions = packEntries.filter((entry) => matchesFilter(entry, conditions.from)).map(({ id }) => id);
const statblockEntries = packEntries.filter(({ data }) => data?.abilities);
const damageTypes = Object.keys(textsFor('de').damageTypes);
const immunitiesOfContentPacks = damageTypes.map((type) => `immunity.${type}`);

const isList = ({ widget }: { widget: string }) => widget === 'value-list' || widget === 'resource-list';
const fieldsOf = (sectionId: string) => sheet.sections.find(({ id }) => id === sectionId)!.fields;
const header = sheet.header!;
const headerLayout = header.layout!;
const headerSections = [header.hitPoints!, header.atZero!, ...layoutSectionIds(headerLayout)];
const headerFields = headerSections.flatMap(fieldsOf);

function shows({ bind, except = [], ...field }: (typeof sheetFields)[number], other: string): boolean {
  if (bind === other) {
    return true;
  }
  const key = other.slice(other.indexOf('.') + 1);
  return isList(field) && isBelow(other, bind) && !except.some((left) => isBelow(key, left));
}

const entriesOf = (type: string) => packEntries.filter((entry) => entry.type === type);
const typeOf = (bind: string) => bind.replace('entries:', '');
const missingFrom = (keys: Iterable<string>, expected: Iterable<string>) => {
  const found = new Set(keys);
  return [...new Set(expected)].filter((key) => !found.has(key));
};

function objectsIn(value: unknown): Record<string, unknown>[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  return [value as Record<string, unknown>, ...Object.values(value).flatMap(objectsIn)];
}

function valueAt(data: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], data);
}

describe('the sheet', () => {
  const grants = objectsIn(packEntries);
  const granted = (type: string, key: string) =>
    grants.filter((grant) => grant.type === type).flatMap((grant) => (grant[key] as string | undefined) ?? []);
  const keys: Record<string, string[]> = {
    values: [...known.values, ...granted('value', 'target'), ...immunitiesOfContentPacks],
    resources: [...known.resources, ...granted('resource', 'resource')],
  };

  it('binds only to values that a character has', () => {
    const binds = sheetFields
      .filter((field) => !isList(field))
      .flatMap(({ bind, max }) => [bind, ...(max ? [max] : [])]);

    expect(binds.filter((bind) => !bind.startsWith('entries:') && !isKnownBind(bind))).toEqual([]);
  });

  it.each(sheetFields.filter(isList))(
    'lists only values that exist and have a label in $id',
    ({ bind, except = [] }) => {
      const [scope, ...path] = bind.split('.');
      const all = [...new Set(keys[scope!])];
      const listed = all.filter((key) => path.length === 0 || isBelow(key, path.join('.')));
      const shown = listed.filter((key) => !except.some((left) => isBelow(key, left)));

      expect(shown).not.toEqual([]);
      expect(except.filter((left) => !listed.some((key) => isBelow(key, left)))).toEqual([]);
      expect(missingFrom(Object.keys(pack.values!), shown)).toEqual([]);
    },
  );

  it('shows every type of entry a character has, except those that are part of a roll, a form, or a text', () => {
    const lists = shownFields.filter(({ widget }) => widget === 'entries');
    const hidden = knownEntries.filter(
      ({ id, roles = ['owned'] }) =>
        !lists.some(
          (field) =>
            id.split(':')[1] === typeOf(field.bind) &&
            (!field.roles || field.roles.some((role) => roles.includes(role))) &&
            roles.some((role) => !field.exceptRoles?.includes(role)),
        ),
    );

    expect([...new Set(hidden.map(({ id }) => id.split(':')[1]))].sort()).toEqual([
      'class',
      'monster',
      'skill',
      'weapon',
    ]);
    const classes = hidden.filter(({ id }) => id.split(':')[1] === 'class');
    expect(classes.map(({ roles }) => roles)).toEqual(classes.map(() => ['leveled']));
  });

  it('names only rolls, roles, tags and slots that exist', () => {
    const lists = [...sheetFields, ...parts];
    const tagged = parts.filter(({ tags }) => tags);

    expect(
      missingFrom(
        known.rolls,
        lists.flatMap(({ rolls = [] }) => rolls),
      ),
    ).toEqual([]);
    expect(
      missingFrom(
        known.roles,
        lists.flatMap(({ roles = [], exceptRoles = [] }) => [...roles, ...exceptRoles]),
      ),
    ).toEqual([]);
    expect(
      missingFrom(
        known.slots,
        parts.flatMap(({ fields = [] }) => fields.flatMap(({ slot }) => slot ?? [])),
      ),
    ).toEqual([]);
    for (const { bind, tags } of tagged) {
      const offered = entriesOf(typeOf(bind!)).flatMap((entry) => entry.tags ?? []);
      expect(missingFrom(offered, tags!)).toEqual([]);
    }
  });

  it('rolls only what a character can roll', () => {
    const rolls = sheetFields.flatMap(({ roll }) => roll ?? []);

    expect(rolls).not.toEqual([]);
    expect(missingFrom(known.rolls, rolls)).toEqual([]);
  });

  it('explains values only with entries that exist', () => {
    const explained = Object.values(pack.values!).flatMap(({ entry }) => entry ?? []);

    expect(explained).not.toEqual([]);
    expect(
      missingFrom(
        packEntries.map(({ id }) => id),
        explained,
      ),
    ).toEqual([]);
  });

  it('puts every proficiency in one group, except a saving throw, which the abilities show', () => {
    const groups = shownFields.filter(({ bind }) => bind === 'entries:proficiency');
    const proficiencies = entriesOf('proficiency');
    const wrong = proficiencies.filter(
      (entry) =>
        groups.filter(({ from }) => matchesFilter(entry, from)).length !==
        (entry.tags?.includes('saving-throw') ? 0 : 1),
    );

    expect(proficiencies).not.toEqual([]);
    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it.each([
    ['immunity', damageTypes],
    ['resistance', damageTypes],
    ['conditionImmunity', offeredConditions.map((id) => id.split(':')[2]!)],
  ])('has a label in both languages for every %s', (kind, keys) => {
    const unlabelled = keys.filter((key) => {
      const label = pack.values![`${kind}.${key}`]?.label;
      return !label?.en || !label.de;
    });

    expect(keys).not.toEqual([]);
    expect(unlabelled).toEqual([]);
  });

  it('has a label for every level of a spell', () => {
    const levels = entriesOf('spell').map(({ data }) => String(data!.level));

    for (const { groupLabels } of sheetFields.filter((field) => field.groupLabels)) {
      expect(Object.keys(groupLabels!).sort()).toEqual([...new Set(levels)].sort());
    }
  });

  it('shows the spells as a table that rolls the spell attack and explains its badges', () => {
    const [table, ...others] = sheetFields.filter((field) => field.table);
    const ids = new Set(packEntries.map(({ id }) => id));
    const badges = views.spell!.badges!.filter((badge) => badge.entry);

    expect([table!.bind, others]).toEqual(['entries:spell', []]);
    expect([table!.facts, table!.groupLabels]).toEqual([undefined, undefined]);
    expect(missingFrom([...known.roles, ...originKinds.map((kind) => `from-${kind}`)], Object.keys(table!.roleLabels!))).toEqual([]);
    expect(
      missingFrom(
        known.rolls,
        sheetFields.flatMap(({ roll }) => roll ?? []),
      ),
    ).toEqual([]);
    expect(badges.map(({ id }) => id)).toEqual(['concentration', 'ritual']);
    expect(badges.filter(({ entry }) => !ids.has(entry!))).toEqual([]);
  });

  it('has its own icon for every condition and for nothing else', () => {
    const icons = Object.values(conditions.icons!).map((icon) => JSON.stringify(icon));

    expect(Object.keys(conditions.icons!).sort()).toEqual([...offeredConditions].sort());
    expect(new Set(icons).size).toBe(offeredConditions.length);
  });

  it('offers every condition that has levels or that a rest lowers', () => {
    const lowered = sheet.rests!.flatMap(({ lowersConditions = [] }) => lowersConditions);

    expect(missingFrom(offeredConditions, [...Object.keys(conditions.levels!), ...lowered])).toEqual([]);
  });

  it('has every group of an action, and a roll and a resource for what an action names', () => {
    const groups = sheet.actionGroups!.map(({ id }) => id);

    expect(missingFrom(groups, known.actions.flatMap(({ group }) => group ?? []))).toEqual([]);
    expect(
      missingFrom(
        known.rolls,
        known.actions.flatMap(({ rolls = [] }) => rolls),
      ),
    ).toEqual([]);
    expect(
      missingFrom(
        known.resources,
        known.actions.flatMap(({ resource }) => resource ?? []),
      ),
    ).toEqual([]);
  });

  it('counts the attunement places in a resource that no list shows', () => {
    const { limit } = sheetFields.find(({ itemState }) => itemState)!.itemState!;

    expect(known.resources).toContain(limit!.resource);
    expect(pack.values).toHaveProperty([limit!.resource]);
    expect(sheetFields.filter(({ widget, bind }) => widget === 'resource-list' && bind === 'resources')).toEqual([]);
  });

  it('has rests that give back the resources of a character', () => {
    expect(
      missingFrom(
        known.recharges,
        sheet.rests!.flatMap(({ recharge }) => recharge),
      ),
    ).toEqual([]);
  });
});

describe('the header of the sheet', () => {
  const columns = headerLayout.rows.flatMap((row) => row.columns);
  const bindsOf = (sectionId: string) => fieldsOf(sectionId).map(({ bind }) => bind);

  it('shows each of its values in its column', () => {
    const shown = columns.map(({ id, blocks }) => [
      id,
      blocks.flatMap((block) => {
        if ('section' in block) {
          return bindsOf(block.section);
        }
        return block.part === 'hitPoints' ? [header.hitPoints!, header.atZero!].flatMap(bindsOf) : [block.part];
      }),
    ]);

    expect(Object.fromEntries(shown)).toEqual({
      character: [
        'avatar',
        'name',
        'entries:species',
        'entries:class',
        'texts.classLevels',
        'entries:subclass',
        'values.level',
        'status',
        'values.experience',
      ],
      rests: ['rests'],
      values: [
        'values.armorClass',
        'values.initiative',
        'values.proficiencyBonus',
        'values.speed.walk',
        'values.passive.perception',
        'values.heroicInspiration',
        'texts.armorTraining',
        'texts.armorStrength',
      ],
      defenses: [
        'values.resistance',
        'values.immunity',
        'values.conditionImmunity',
        'texts.saveAdvantages',
        'conditions',
      ],
      'hit-points': ['resources.hitPoints', 'resources.hitDice', 'resources.deathSaves'],
    });
  });

  it('puts the hit points and the defenses before the rests and the values on a small screen', () => {
    expect(headerLayout.compact).toEqual(['character', 'hit-points', 'defenses', 'rests', 'values']);
  });

  it('does not show the abilities', () => {
    const abilities: string[] = abilityKeys.map((key) => `values.${key}`);

    expect(headerFields.filter(({ bind }) => abilities.includes(bind))).toEqual([]);
  });

  it.each(headerFields)('is the only place of the sheet that shows $bind', (field) => {
    const repeats = sheetFields.filter((other) => other !== field && shows(other, field.bind));

    expect(repeats.map(({ id }) => id)).toEqual([]);
  });
});

describe('the items', () => {
  const inventory = sheetFields.find(({ widget }) => widget === 'inventory')!;
  const filters: [string, EntryFilter | undefined][] = [
    ['inventory', inventory.from],
    ['loot', { types: pack.loot!.entryTypes }],
  ];

  it.each(filters)('are all offered in the %s', (_, filter) => {
    expect(packEntries.filter((entry) => isItem(entry) && !matchesFilter(entry, filter)).map(({ id }) => id)).toEqual(
      [],
    );
  });
});

describe('the initiative', () => {
  const { value, hitPoints, roll } = pack.initiative!;

  it('names values and a roll that a character has', () => {
    expect(known.values).toContain(value);
    expect(known.resources).toContain(hitPoints);
    expect(known.rolls).toContain(roll);
  });

  it('names values that a stat block has', () => {
    const { values } = describeStatblock({ data: { hp: 9 } }, host);

    expect(missingFrom(Object.keys(values), [value, hitPoints!])).toEqual([]);
  });
});

describe('the workflows', () => {
  const steps = pack.workflows!.flatMap(({ id: workflow, steps }) =>
    steps.map(({ id: step, kind, entries }) => ({ workflow, step, kind, entries })),
  );
  const character: CharacterDraft = fighter({
    level: 2,
    choices: { [`${levelUpWorkflow}#${hitPointMethodId}`]: { options: [rollMethod] } },
  });

  it.each(steps.filter(({ kind }) => !['text', 'review'].includes(kind)))(
    'have choices of the plugin in $workflow $step',
    ({ workflow, step }) => {
      const { choices } = options({ workflow, step, character }, host);
      const owners = choices?.map(({ key }) => key.split('#')[0]!).filter((owner) => !owner.includes(':'));
      const targets = choices?.flatMap(({ choice }) => ('targets' in choice ? choice.targets : []));

      expect(choices).toBeDefined();
      expect(
        missingFrom(
          pack.workflows!.map(({ id }) => id),
          owners!,
        ),
      ).toEqual([]);
      expect(missingFrom(Object.keys(pack.values!), targets!)).toEqual([]);
    },
  );

  it.each(steps.filter(({ kind }) => kind === 'select-entry'))(
    'offer an entry that completes $workflow $step',
    ({ workflow, step, entries }) => {
      const missing = (draft: CharacterDraft) =>
        validateStep({ workflow, step, character: draft }, host).filter(({ code }) => code === `missing-${step}`);
      const offered = packEntries.find((entry) => matchesFilter(entry, entries));

      expect(missing(fighter({ entries: [] }))).toHaveLength(1);
      expect(missing(fighter({ entries: offered ? [{ id: offered.id }] : [] }))).toEqual([]);
    },
  );

  it.each(pack.workflows!)('show the hints about armor in the preview of $id', ({ preview = [] }) => {
    const binds = preview.flatMap(fieldsOf).map(({ bind }) => bind);

    expect(missingFrom(binds, ['texts.armorTraining', 'texts.armorStrength'])).toEqual([]);
  });
});

const damageDice = [1, 2, 3, 4].flatMap((count) => [4, 6, 8, 10, 12].map((sides) => `${count}d${sides}`));
const srdWeaponDamage = [
  ...['1d4', '1d6', '1d8', '2d6'].map((die) => `${die}-bludgeoning`),
  ...['1', '1d4', '1d6', '1d8', '1d10', '1d12'].map((die) => `${die}-piercing`),
  ...['1d4', '1d6', '1d8', '1d10', '1d12', '2d6'].map((die) => `${die}-slashing`),
];
const srdMagicDamage = [...srdWeaponDamage, '1d8-radiant', '1d6-force', '1d8-force'];

const damageOnlyInContentPacks = (inSrd: readonly string[]) =>
  Object.keys(optionTexts('en').damage)
    .flatMap((type) => ['1', ...damageDice].map((die) => `${die}-${type}`))
    .filter((key) => !inSrd.includes(key))
    .map((key) => `display.damage.${key}`);
const versatileOnlyInContentPacks = damageDice
  .filter((die) => !['1d8', '1d10'].includes(die))
  .map((die) => `display.versatileDice.${die}`);

const onlyInContentPacks: Record<string, readonly string[]> = {
  armor: ['unsoldPrice'],
  item: ['unsoldPrice'],
  tool: ['unsoldPrice'],
  weapon: ['unsoldPrice', ...damageOnlyInContentPacks(srdWeaponDamage), ...versatileOnlyInContentPacks],
  'magic-item': [
    ...damageOnlyInContentPacks(srdMagicDamage),
    ...versatileOnlyInContentPacks,
    'display.rarities.common',
    'display.rarities.artifact',
    ...['barbarian', 'fighter', 'monk', 'ranger', 'rogue'].map((name) => `attunementBy.dnd-2024:class:${name}`),
  ],
};

describe('the entry types', () => {
  it('have a name for one entry and for several in both languages', () => {
    const inBoth = { en: expect.any(String), de: expect.any(String) };
    const onlyInContentPacks = ['bastion-facility', 'bastion-rules', 'blessing', 'charm', 'hazard', 'siege-equipment'];
    const used = [...new Set(packEntries.map(({ type }) => type)), ...onlyInContentPacks].sort();
    const named = [...pack.entryTypes!].sort((left, right) => (left.type < right.type ? -1 : 1));

    expect(named).toEqual(used.map((type) => expect.objectContaining({ type, name: inBoth, plural: inBoth })));
  });
});

describe('the entry views', () => {
  it.each(Object.entries(views).filter(([type]) => entriesOf(type).length > 0))(
    'read only data that a %s has',
    (type, view) => {
      const { subtitle, facts = [], badges = [], scores = [] } = view;
      const paths = [
        ...[...(subtitle ? [subtitle] : []), ...facts, ...badges].map(({ path }) => path),
        ...facts.flatMap(({ path, detail, flags = [] }) => [
          ...(detail ? [detail] : []),
          ...flags.map(({ key }) => `${path}.${key}`),
        ]),
        ...scores.flatMap(({ score, modifier, save }) => [
          score,
          ...(modifier ? [modifier] : []),
          ...(save ? [save] : []),
        ]),
      ];
      const isInData = (path: string) => entriesOf(type).some(({ data }) => valueAt(data, path) !== undefined);

      expect(paths.filter((path) => !isInData(path))).toEqual(onlyInContentPacks[type] ?? []);
    },
  );

  it('have the facts and badges that the printed spell table reads', () => {
    const { facts, badges } = views[typeOf(parts.find(({ kind }) => kind === 'spells')!.bind!)]!;

    expect(
      missingFrom(
        facts!.map(({ id }) => id),
        ['level', 'castingTime', 'range', 'duration'],
      ),
    ).toEqual([]);
    expect(
      missingFrom(
        badges!.map(({ id }) => id),
        ['concentration', 'ritual', 'material'],
      ),
    ).toEqual([]);
  });

  it('show the scores of every entry that has some', () => {
    const types = [...new Set(statblockEntries.map(({ type }) => type))];

    expect(types).not.toEqual([]);
    expect(types.filter((type) => !views[type]?.scores)).toEqual([]);
  });
});

describe('the stat block form', () => {
  const { entryTypes, fields } = pack.statblock!;
  const read = statblockEntries.map(({ name, description, data }) =>
    readStatblock({ name: name.en!, description: description?.en, data }, host),
  );

  it('can start from every entry with ability scores', () => {
    expect(
      missingFrom(
        entryTypes,
        statblockEntries.map(({ type }) => type),
      ),
    ).toEqual([]);
  });

  it('has a field for everything the plugin reads', () => {
    const ids = fields.flatMap(({ id, marks }) => [id, ...(marks ? [marks.id] : [])]);

    expect(missingFrom(ids, [...read.flatMap((data) => Object.keys(data)), ...lineIds, ...sectionIds])).toEqual([]);
  });

  it.each([
    ['size', sizes],
    ['cr', Object.keys(xpByChallengeRating)],
    ['abilities', abilityKeys],
    ['skills', Object.keys(skills)],
  ])('offers for %s the options the plugin knows', (field, known) => {
    const offered = fields.find(({ id }) => id === field)!.options!.map(({ id }) => id);

    expect(offered.sort()).toEqual([...known].sort());
  });
});

describe('the value rules of the SRD entries', () => {
  const rulesOf = (entry: (typeof packEntries)[number]) =>
    (entry.data as { valueRules?: unknown[] } | undefined)?.valueRules ?? [];
  const ruled = packEntries.filter((entry) => rulesOf(entry).length > 0);
  const rules = ruled.flatMap((entry) => valueRulesOf(entry).map((rule) => ({ entry, rule })));
  const choiceOf = (entry: (typeof packEntries)[number], id: string) =>
    entry.choices?.find((choice) => choice.id === id);

  it('are read completely', () => {
    expect(ruled).not.toEqual([]);
    expect(ruled.filter((entry) => valueRulesOf(entry).length !== rulesOf(entry).length)).toEqual([]);
  });

  it('name values that a character has', () => {
    const named = rules.flatMap(({ rule }) => [
      ...(rule.kind === 'bonus' ? rule.targets : []),
      ...((rule.kind === 'bonus' || rule.kind === 'spell-damage') && typeof rule.amount !== 'number'
        ? [rule.amount.value]
        : []),
      ...(rule.kind === 'speed' ? rule.movements.map((movement) => `speed.${movement}`) : []),
    ]);

    const isKnownTarget = (key: string) =>
      known.values.has(key) || [everySave, everyCheck, 'hitPoints.max'].includes(key);

    expect(named.filter((key) => !isKnownTarget(key))).toEqual([]);
  });

  it('name choices and options of their entry', () => {
    const wrong = rules.flatMap(({ entry, rule }) => {
      const { option } = rule;
      const picked = option && choiceOf(entry, option.choice);
      const isOption = !option || (picked?.type === 'pick' && picked.options?.some(({ id }) => id === option.option));
      const isSpellChoice =
        rule.kind !== 'spell-damage' || rule.spells.by !== 'choice' || choiceOf(entry, rule.spells.choice);
      return isOption && isSpellChoice ? [] : [entry.id];
    });

    expect(wrong).toEqual([]);
  });

  it('name tags that a spell of the SRD has', () => {
    const spells = packEntries.filter(({ type }) => type === 'spell');
    const empty = rules.flatMap(({ entry, rule }) => {
      if (rule.kind !== 'spell-damage' || rule.spells.by !== 'tags') {
        return [];
      }
      const { tags } = rule.spells;
      return spells.some((spell) => tags.every((tag) => spell.tags?.includes(tag))) ? [] : [entry.id];
    });

    expect(empty).toEqual([]);
  });
});

describe('the head of a spell description', () => {
  // Why: the app reads time, range, components and duration from the head, and reads none of it at markup in a value.
  const labelled = /\*\*[^*\n]{1,40}?:?\*\*[ \t]*[^*\s][^*\n]*/g;

  it.each(['en', 'de'] as const)('has no markup in a value in %s', (locale) => {
    const unreadable = packEntries
      .filter(({ type }) => type === 'spell')
      .filter(({ description }) => {
        const head = (description as Record<'en' | 'de', string>)[locale].split('\n\n').slice(1, 5).join('\n');
        return head.split('\n').some((line) => /^\*\*[^*]/.test(line) && line.replace(labelled, '') !== '');
      })
      .map(({ id }) => id);

    expect(unreadable).toEqual([]);
  });
});
