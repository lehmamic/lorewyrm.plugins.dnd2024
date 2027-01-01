import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { packEntries } from './test/pack';

type Text = { en: string; de: string };

type Grant = { type: string; resource?: string };

type Choice = { id: string; options?: { id: string }[]; targets?: string[] };

type SrdEntry = {
  id: string;
  description?: Text;
  data?: { species?: string; class?: string };
  choices?: Choice[];
  rolls?: { type: string }[];
  grants?: Grant[];
  progression?: { steps: { at: number; grants?: Grant[]; choices?: Choice[] }[] };
};

type Maximum =
  | { kind: 'fixed'; amount: number }
  | { kind: 'value'; value: string; times?: number; min?: number }
  | { kind: 'steps'; steps: { at: number; amount: number }[] };

type Action = {
  id: string;
  label?: Text;
  group?: string;
  text: Text;
  condition?: Text;
  damage?: object;
  spell?: string;
  resource?: string;
  from?: number;
  option?: { choice: string; option: string };
};

type Uses = { resource: string; max: Maximum; recharge: string; option?: { choice: string; option: string }; };

type Row = { actions: Action[]; uses?: Uses[] };

const root = `${import.meta.dirname}/..`;
const written: Record<string, Row> = JSON.parse(readFileSync(`${root}/action-rules.json`, 'utf8'));
const table = Object.fromEntries(
  Object.entries(written).filter(([, row]) => Object.keys(row).some((key) => key !== 'chosen')),
);
const entriesOf = (type: string): SrdEntry[] =>
  JSON.parse(readFileSync(`${root}/srd/entries/${type}.json`, 'utf8'));

const candidateEntries = ['feature', 'feat', 'species'].flatMap(entriesOf);
const classes = entriesOf('class');
const spells = entriesOf('spell');
const magicItems = packEntries.filter(({ type }) => type === 'magic-item') as SrdEntry[];
const entries = new Map(
  [...candidateEntries, ...spells, ...entriesOf('rule'), ...magicItems].map((entry) => [entry.id, entry]),
);
const rows = Object.entries(table);
const rowsOfCharacterOptions = rows.filter(([id]) => !/^dnd-2024:(rule|spell|magic-item):/.test(id));
const short = (id: string) => id.replace('dnd-2024:', '');

const wording = new RegExp(
  [
    /\b(actions?|reactions?|uses|a use|use this|use it|once|rest|times|again|per turn)\b/,
    /\b(expend|regain|restore|spend)/,
    /each of your turns|without (expending )?a spell slot|roll initiative/,
    /\bextra\b[^.]{0,60}\bdamage/,
    /\broll a number of d\d+s\b/,
    /you can impose one of/,
  ]
    .map((pattern) => pattern.source)
    .join('|'),
  'i',
);

const exceptions: Record<string, string[]> = {
  'changes how many attacks the Attack action has': [
    'feature:barbarian-extra-attack',
    'feature:fighter-extra-attack',
    'feature:fighter-two-extra-attacks',
    'feature:fighter-three-extra-attacks',
    'feature:monk-extra-attack',
    'feature:paladin-extra-attack',
    'feature:ranger-extra-attack',
    'feature:warlock-thirsting-blade',
  ],
  'adds an effect to a hit and has no damage of its own': [
    'feat:boon-of-combat-prowess',
    'feat:grappler',
    'feat:savage-attacker',
  ],
  'raises the damage, which the row of the first version shows': [
    'feature:barbarian-improved-brutal-strike-17',
    'feature:cleric-improved-blessed-strikes',
    'feature:druid-improved-elemental-fury',
  ],
  'is an option of Sneak Attack, paid with its dice': [
    'feature:thief-supreme-sneak',
  ],
  'adds movement to another action': [
    'feature:barbarian-instinctive-pounce',
    'feature:fighter-tactical-shift',
    'feature:warrior-of-the-open-hand-fleet-step',
    'feat:boon-of-dimensional-travel',
  ],
  'changes another action, whose text names the change': [
    'feature:cleric-greater-divine-intervention',
    'feature:monk-heightened-focus',
    'feature:paladin-restoring-touch',
    'feature:warlock-eldritch-master',
  ],
  'works without a decision of the player': [
    'feature:bard-superior-inspiration',
    'feature:champion-survivor',
    'feature:monk-perfect-focus',
    'feature:monk-self-restoration',
    'feature:life-domain-blessed-healer',
    'feature:life-domain-disciple-of-life',
    'feature:life-domain-supreme-healing',
    'feat:boon-of-spell-recall',
    'species:human',
  ],
  'changes a check or a saving throw and has no limit of uses': [
    'feature:barbarian-primal-knowledge',
    'feature:bard-jack-of-all-trades',
    'feature:rogue-evasion',
    'feature:rogue-reliable-talent',
  ],
  'happens when Initiative is rolled and has no limit of uses': ['feat:alert'],
  'has no limit of uses, a rest only resets the DC': ['feature:barbarian-relentless-rage'],
  'is a choice that changes at a rest': [
    'feature:barbarian-weapon-mastery',
    'feature:fighter-weapon-mastery',
    'feature:paladin-weapon-mastery',
    'feature:ranger-weapon-mastery',
    'feature:rogue-weapon-mastery',
    'feature:circle-of-the-land-circle-of-the-land-spells',
    'feature:fiend-patron-fiendish-resilience',
    'feature:hunter-defensive-tactics',
    'feature:warlock-pact-of-the-tome',
    'feature:wizard-memorize-spell',
  ],
  'explains the spells and slots of the class': [
    'feature:bard-spellcasting',
    'feature:cleric-spellcasting',
    'feature:druid-spellcasting',
    'feature:pact-magic',
    'feature:paladin-spellcasting',
    'feature:ranger-spellcasting',
    'feature:sorcerer-spellcasting',
    'feature:spellcasting',
    'feature:warlock-pact-magic',
    'feature:wizard-spellcasting',
  ],
  'casts a spell at will, with the casting time of the spell': [
    'feature:warlock-armor-of-shadows',
    'feature:warlock-ascendant-step',
    'feature:warlock-fiendish-vigor',
    'feature:warlock-mask-of-many-faces',
    'feature:warlock-master-of-myriad-forms',
    'feature:warlock-misty-visions',
    'feature:warlock-one-with-shadows',
    'feature:warlock-otherworldly-leap',
    'feature:warlock-visions-of-distant-realms',
    'feature:warlock-whispers-of-the-grave',
    'feature:wizard-spell-mastery',
  ],
  'can be taken more than once': [
    'feature:warlock-agonizing-blast',
    'feature:warlock-eldritch-spear',
    'feature:warlock-lessons-of-the-first-ones',
    'feature:warlock-repelling-blast',
    'feat:ability-score-improvement',
    'feat:skilled',
  ],
  'is the choice of options that have entries of their own': [
    'feature:sorcerer-metamagic',
    'feature:warlock-eldritch-invocations',
  ],
  'changes the cost of Metamagic options': ['feature:sorcerer-arcane-apotheosis'],
  'changes the charges of magic items': ['feature:thief-use-magic-device'],
  'changes when the Hide action is possible': ['species:halfling'],
};

const actionsOfSpeciesTraits: Record<string, string[]> = {
  'dragonborn Breath Weapon': ['breath-weapon'],
  'dragonborn Draconic Flight': ['draconic-flight'],
  'dwarf Stonecunning': ['stonecunning'],
  'elf Elven Lineage': [
    'faerie-fire',
    'darkness',
    'detect-magic',
    'misty-step',
    'longstrider',
    'pass-without-trace',
  ],
  'gnome Gnomish Lineage': ['speak-with-animals', 'activate-device', 'dismantle-device'],
  'goliath Giant Ancestry': [
    'clouds-jaunt',
    'fires-burn',
    'frosts-chill',
    'hills-tumble',
    'stones-endurance',
    'storms-thunder',
  ],
  'goliath Large Form': ['large-form'],
  'orc Adrenaline Rush': ['adrenaline-rush'],
  'orc Relentless Endurance': ['relentless-endurance'],
  'tiefling Fiendish Legacy': [
    'ray-of-sickness',
    'hold-person',
    'false-life',
    'ray-of-enfeeblement',
    'hellish-rebuke',
    'darkness',
  ],
};

const traitsWithoutAction: Record<string, string> = {
  'dwarf Dwarven Toughness': 'raises the Hit Point maximum',
  'elf Trance': 'shortens the Long Rest',
  'tiefling Otherworldly Presence': 'gives a cantrip',
};

const wordingOfGroups: Record<string, RegExp> = {
  action: /\bas a (magic|utilize) action|take an action to/i,
  'bonus-action': /\b(as|use) a bonus action|\btake a bonus action to/i,
  reaction: /\btake a reaction\b/i,
};

const everyCharacterHas = ['hitDice'];
const resourcesFromValues: Record<string, string[]> = { warlock: ['pactSlots'] };

const englishOf = (entry: SrdEntry) =>
  (entry.description?.en ?? '').replace(/\*Prerequisite:[^\n]*\*/g, '');
const choicesOf = (entry: SrdEntry) => [
  ...(entry.choices ?? []),
  ...(entry.progression?.steps ?? []).flatMap((step) => step.choices ?? []),
];
const grantedResources = (entry: SrdEntry | undefined) =>
  [...(entry?.grants ?? []), ...(entry?.progression?.steps ?? []).flatMap((step) => step.grants ?? [])]
    .filter((grant) => grant.type === 'resource')
    .flatMap((grant) => grant.resource ?? []);
const usesOf = (id: string) => table[id]?.uses ?? [];
const resourcesOf = (entry: SrdEntry | undefined) => [
  ...grantedResources(entry),
  ...usesOf(entry?.id ?? '').map((uses) => uses.resource),
];

function resourcesWith(entry: SrdEntry): string[] {
  const className = entry.data?.class;
  if (!className) {
    return [...everyCharacterHas, ...resourcesOf(entry)];
  }
  const classEntry = classes.find((candidate) => candidate.id === `dnd-2024:class:${className}`);
  const features = candidateEntries.filter(
    (candidate) => candidate.data?.class === className && !('subclass' in candidate.data),
  );
  return [
    ...everyCharacterHas,
    ...(resourcesFromValues[className] ?? []),
    ...[entry, classEntry, ...features].flatMap(resourcesOf),
  ];
}

const exempt = Object.values(exceptions).flat();

describe('the table of actions', () => {
  it('has only entries of the SRD, sorted by id', () => {
    const ids = Object.keys(written);

    expect(ids.filter((id) => !entries.has(id))).toEqual([]);
    expect(ids).toEqual([...ids].sort());
  });

  it('has the general actions of the SRD glossary', () => {
    const general = rows.filter(([id]) => id.startsWith('dnd-2024:rule:')).map(([id]) => id.split(':')[2]);

    expect(general).toEqual([
      'attack',
      'dash',
      'disengage',
      'dodge',
      'help',
      'hide',
      'influence',
      'magic',
      'opportunity-attacks',
      'ready',
      'search',
      'study',
      'unarmed-strike',
      'utilize',
    ]);
  });

  it('has ids that are unique within an entry', () => {
    const repeated = rows.filter(
      ([, { actions }]) => new Set(actions.map((action) => action.id)).size !== actions.length,
    );

    expect(repeated.map(([id]) => id)).toEqual([]);
  });

  it('has short texts in both languages', () => {
    const wrong = rows.flatMap(([id, { actions }]) =>
      actions
        .filter(({ text, label, condition }) =>
          [
            [text, 1000] as const,
            ...(label ? [[label, 300] as const] : []),
            ...(condition ? [[condition, 100] as const] : []),
          ].some(([{ en, de }, limit]) => [en, de].some((part) => !part || part.length > limit)),
        )
        .map((action) => `${id} ${action.id}`),
    );

    expect(wrong).toEqual([]);
  });

  it('names the same distances, dice, levels and costs in both languages', () => {
    const numbersOf = (text: string) => {
      const compared = text
        .replace(/\d+ (minutes?|hours?|Stunden|spell levels)/g, '')
        .replace(/(\d)W(\d)/g, '$1d$2')
        .replace(/\beiner? Ladung\b/gi, '1 Ladung');
      return [...compared.matchAll(/\d+d\d+|\d+/g)].map((match) => match[0]).sort();
    };
    const different = rows.flatMap(([id, { actions }]) =>
      actions.flatMap(({ id: actionId, text, condition }) =>
        [text, ...(condition ? [condition] : [])]
          .filter(({ en, de }) => numbersOf(en).join() !== numbersOf(de).join())
          .map(({ en, de }) => `${short(id)} ${actionId}: ${numbersOf(en)} | ${numbersOf(de)}`),
      ),
    );

    expect(different).toEqual([]);
  });

  it('names only choices and options that the entry has', () => {
    const unknown = rows.flatMap(([id, { actions, uses = [] }]) =>
      [...actions, ...uses]
        .filter(({ option }) => {
          const choice = option && choicesOf(entries.get(id)!).find((candidate) => candidate.id === option.choice);
          const offered = [...(choice?.options ?? []).map((candidate) => candidate.id), ...(choice?.targets ?? [])];
          return option && !offered.includes(option.option);
        })
        .map((rule) => `${id} ${'id' in rule ? rule.id : rule.resource}`),
    );

    expect(unknown).toEqual([]);
  });

  it('names only resources that a character with the entry has', () => {
    const unknown = rows.flatMap(([id, { actions }]) =>
      actions
        .filter(({ resource }) => resource && !resourcesWith(entries.get(id)!).includes(resource))
        .map((action) => `${id} ${action.id} ${action.resource}`),
    );

    expect(unknown).toEqual([]);
  });

  it('uses every resource it adds, and adds none that a grant already gives', () => {
    const granted = new Set([...classes, ...candidateEntries].flatMap(grantedResources));
    const named = new Set(rows.flatMap(([, { actions }]) => actions.map((action) => action.resource)));
    const added = rows.flatMap(([, { uses }]) => uses ?? []).map((uses) => uses.resource);

    expect(added.filter((resource) => granted.has(resource))).toEqual([]);
    expect(added.filter((resource) => !named.has(resource))).toEqual([]);
  });

  it('starts an action at the level at which its uses start', () => {
    const wrong = rows.flatMap(([id, { actions, uses = [] }]) =>
      uses.flatMap(({ resource, max }) => {
        const start = max.kind === 'steps' ? max.steps[0]?.at : undefined;
        return actions
          .filter((action) => action.resource === resource && action.from !== start)
          .map((action) => `${id} ${action.id}`);
      }),
    );

    expect(wrong).toEqual([]);
  });
});

describe('the entries of the SRD that give an action or limited uses', () => {
  const candidates = candidateEntries.filter((entry) => wording.test(englishOf(entry)));

  it('are in the table or are an exception with a reason', () => {
    const missing = candidates
      .filter((entry) => !entry.data?.species)
      .map((entry) => entry.id)
      .filter((id) => !table[id] && !exempt.includes(short(id)));

    expect(missing).toEqual([]);
  });

  it('are exceptions only when the search finds them and the table does not have them', () => {
    const found = new Set(candidates.map((entry) => short(entry.id)));

    expect(exempt.filter((id) => !found.has(id) || table[`dnd-2024:${id}`])).toEqual([]);
    expect(exempt).toHaveLength(new Set(exempt).size);
  });

  it('are found by the search when they are in the table', () => {
    const found = new Set(candidates.map((entry) => entry.id));

    expect(rowsOfCharacterOptions.map(([id]) => id).filter((id) => !found.has(id))).toEqual([]);
  });

  it('have an action for every trait of a species', () => {
    const traits = entriesOf('species')
      .filter((entry) => table[entry.id])
      .flatMap((entry) =>
        englishOf(entry)
          .split(/\n(?=\*\*\*)/)
          .slice(1)
          .filter((trait) => wording.test(trait))
          .map((trait) => `${entry.id.split(':')[2]} ${/^\*\*\*(.+?)\.\*\*\*/.exec(trait)?.[1]}`),
      );
    const missing = Object.entries(actionsOfSpeciesTraits).flatMap(([trait, ids]) => {
      const { actions } = table[`dnd-2024:species:${trait.split(' ')[0]}`]!;
      return ids.filter((id) => !actions.some((action) => action.id === id));
    });

    expect(traits.sort()).toEqual([...Object.keys(actionsOfSpeciesTraits), ...Object.keys(traitsWithoutAction)].sort());
    expect(missing).toEqual([]);
  });

  it('have an action in the group that their wording names', () => {
    const missing = rowsOfCharacterOptions.flatMap(([id, { actions }]) =>
      Object.entries(wordingOfGroups)
        .filter(([group, pattern]) => {
          const isNamed = pattern.test(englishOf(entries.get(id)!));
          return isNamed && !actions.some((action) => action.group === group);
        })
        .map(([group]) => `${short(id)} ${group}`),
    );

    expect(missing).toEqual([]);
  });
});

const extraDamage = new RegExp(
  [
    /\bextra\b[^.]{0,60}\bdamage/,
    /\balso deal \d+d\d+/,
    /\bto (the |its |that spell’s )?damage\b/,
    /\bdamage (die|rolls)\b|\badd\b[^.]{0,60}\bdamage roll\b/,
    /when you hit[\s\S]{0,400}\btakes \d+d\d+/,
  ]
    .map((pattern) => pattern.source)
    .join('|'),
  'i',
);

const withoutDamageRow: Record<string, string[]> = {
  'raises the damage, which the row of the first version shows': [
    'feature:barbarian-improved-brutal-strike-17',
    'feature:cleric-improved-blessed-strikes',
    'feature:druid-improved-elemental-fury',
  ],
  'has its rows on the species': ['feature:goliath-giant-ancestry'],
  'changes the die of Hunter’s Mark, whose row shows it': ['feature:ranger-foe-slayer'],
  'adds the modifier to the row of the extra attack': ['feat:two-weapon-fighting'],
  'changes the dice of the weapon and adds no damage': ['feat:great-weapon-fighting'],
  'adds to the damage of spells, without a hit that triggers it': [
    'feature:draconic-sorcery-elemental-affinity',
    'feature:evoker-empowered-evocation',
    'feature:warlock-agonizing-blast',
    'spell:sorcerous-burst',
  ],
  'replaces the damage of an attack or is an attack of its own': [
    'feature:monk-martial-arts',
    'feature:warlock-pact-of-the-blade',
    'spell:alter-self',
    'spell:shillelagh',
  ],
  'is cast with an action and only then raises the damage': [
    'spell:bestow-curse',
    'spell:conjure-minor-elementals',
    'spell:enlarge-reduce',
  ],
  'lowers damage': ['spell:ray-of-enfeeblement'],
  'names a damage type, which no hit adds to': ['feature:dragonborn-damage-resistance'],
};

describe('the entries of the SRD whose hits deal extra damage', () => {
  const found = [...candidateEntries, ...spells].filter((entry) => extraDamage.test(englishOf(entry)));
  const hasDamage = ({ id, rolls = [] }: SrdEntry) => {
    const actions = table[id]?.actions ?? [];
    const hasOwnRoll = id.startsWith('dnd-2024:spell:') && rolls.some(({ type }) => type === 'damage');
    return actions.some((action) => action.damage) || (actions.length > 0 && hasOwnRoll);
  };
  const reasoned = Object.values(withoutDamageRow).flat();

  it('have a row with damage or are an exception with a reason', () => {
    const missing = found.filter((entry) => !hasDamage(entry) && !reasoned.includes(short(entry.id)));

    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('are exceptions only when the search finds them without such a row', () => {
    const without = new Set(found.filter((entry) => !hasDamage(entry)).map((entry) => short(entry.id)));

    expect(reasoned.filter((id) => !without.has(id))).toEqual([]);
  });
});

describe('the uses of the table', () => {
  const abilities: Record<string, string> = { Charisma: 'chaModifier', Wisdom: 'wisModifier' };

  it('have the maximum that the wording names', () => {
    const wrong = rowsOfCharacterOptions.flatMap(([id, { uses = [] }]) => {
      const text = englishOf(entries.get(id)!);
      const ability = /number of times equal to your (\w+) modifier \(minimum of once\)/.exec(text)?.[1];
      const expected: Maximum[] = [
        ...(ability ? [{ kind: 'value', value: abilities[ability]!, min: 1 } as const] : []),
        ...(/number of times equal to your Proficiency Bonus/.test(text)
          ? [{ kind: 'value', value: 'proficiencyBonus' } as const]
          : []),
        ...(/total number of Hit Points equal to five times your Paladin level/.test(text)
          ? [{ kind: 'value', value: 'level', times: 5 } as const]
          : []),
        ...(/use this feature twice, and/.test(text) ? [{ kind: 'fixed', amount: 2 } as const] : []),
      ];
      return expected
        .filter((max) => !uses.some((candidate) => JSON.stringify(candidate.max) === JSON.stringify(max)))
        .map(() => id);
    });

    expect(wrong).toEqual([]);
  });

  it('come back at the rest that the wording names', () => {
    const wrong = rowsOfCharacterOptions
      .filter(([, { uses }]) => uses)
      .flatMap(([id, { uses = [] }]) => {
        const rests = englishOf(entries.get(id)!)
          .split(/\n(?=\*\*\*)/)
          .flatMap((part) =>
            [
              ...part.matchAll(
                /(?:until you|when you|must|you) (?:roll Initiative or )?finish (?:a )?(Short or Long|Long) Rest/g,
              ),
            ].map((match) => (match[1] === 'Long' ? 'long-rest' : 'short-rest')),
          );
        const expected = [...new Set(rests)].sort().join();
        const actual = [...new Set(uses.map(({ recharge }) => recharge))].sort().join();
        return expected === actual ? [] : [`${short(id)}: ${expected} | ${actual}`];
      });

    expect(wrong).toEqual([]);
  });

  it('exist wherever a feature is usable again only after a rest', () => {
    const limited = /(again|so|way)( in this way)?( again)? until you|must finish a Long Rest/;
    const missing = rowsOfCharacterOptions
      .filter(([id]) => limited.test(englishOf(entries.get(id)!)))
      .filter(([id, { uses }]) => !uses?.length && grantedResources(entries.get(id)).length === 0);

    expect(missing.map(([id]) => id)).toEqual([]);
  });
});
