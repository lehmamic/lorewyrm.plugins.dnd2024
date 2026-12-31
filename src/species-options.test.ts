import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Choice, ChoiceOption, ContentPack, Entry } from '@lorewyrm/plugin-api';

import { describeOptions } from './describe-options';
import { speciesOptionText } from './species-options';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';

type PickChoice = Extract<Choice, { type: 'pick' }>;

const sample = JSON.parse(
  readFileSync(join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-classes/pack.json'), 'utf8'),
) as ContentPack;
const entries = [...packEntries, ...sample.entries];

function textOf(slug: string, choiceId: string, optionId: string, locale: string, extra: Entry[] = []) {
  const species = [...extra, ...entries].find(({ id }) => id === `dnd-2024:species:${slug}`)!;
  const choices = [...(species.choices ?? []), ...(species.progression?.steps.flatMap((step) => step.choices ?? []) ?? [])];
  const choice = choices.find(({ id }) => id === choiceId) as PickChoice;
  const option = choice.options!.find(({ id }) => id === optionId)!;
  return speciesOptionText({ species, choice, option }, testHost({ extra: [...sample.entries, ...extra], locale }));
}

describe('the text of a species option', () => {
  it.each([
    ['black', 'Acid', 'Säureschaden'],
    ['blue', 'Lightning', 'Blitzschaden'],
    ['brass', 'Fire', 'Feuerschaden'],
    ['bronze', 'Lightning', 'Blitzschaden'],
    ['copper', 'Acid', 'Säureschaden'],
    ['gold', 'Fire', 'Feuerschaden'],
    ['green', 'Poison', 'Giftschaden'],
    ['red', 'Fire', 'Feuerschaden'],
    ['silver', 'Cold', 'Kälteschaden'],
    ['white', 'Cold', 'Kälteschaden'],
  ])('names the damage type of the %s dragon', (dragon, en, de) => {
    expect(textOf('dragonborn', 'draconic-ancestry', dragon, 'en')).toBe(
      `Resistance to ${en} damage. Your Breath Weapon deals ${en} damage.`,
    );
    expect(textOf('dragonborn', 'draconic-ancestry', dragon, 'de')).toBe(
      `Resistenz gegen ${de}. Deine Odemwaffe verursacht ${de}.`,
    );
  });

  it.each([
    [
      'elf',
      'lineage',
      'drow',
      'Level 1: Darkvision 120 ft., Dancing Lights (cantrip). Level 3: Faerie Fire (spell). Level 5: Darkness (spell).',
      'Stufe 1: Dunkelsicht 120 Fuß, Tanzende Lichter (Zaubertrick). Stufe 3: Feenfeuer (Zauber). Stufe 5: Dunkelheit (Zauber).',
    ],
    [
      'tiefling',
      'legacy',
      'chthonic',
      'Level 1: Resistance to Necrotic damage, Chill Touch (cantrip). Level 3: False Life (spell). Level 5: Ray of Enfeeblement (spell).',
      'Stufe 1: Resistenz gegen nekrotischen Schaden, Kalte Hand (Zaubertrick). Stufe 3: Falsches Leben (Zauber). Stufe 5: Schwächestrahl (Zauber).',
    ],
    [
      'gnome',
      'lineage',
      'forest-gnome',
      'Level 1: You know the Minor Illusion cantrip. You also always have the Speak with Animals spell prepared. You can cast it without a spell slot a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest. You can also use any spell slots you have to cast the spell.',
      'Stufe 1: Du kennst den Zaubertrick Einfache Illusion. Außerdem hast du den Zauber Mit Tieren sprechen stets vorbereitet. Die Anzahl der Male, die du den Zauber ohne Zauberplatz wirken kannst, entspricht deinem Übungsbonus. Du erhältst alle verbrauchten Anwendungen nach einer langen Rast zurück. Du kannst den Zauber auch mit einem verfügbaren Zauberplatz wirken.',
    ],
    [
      'goliath',
      'giant-ancestry',
      'frosts-chill',
      'When you hit a target with an attack roll and deal damage to it, you can also deal 1d6 Cold damage to that target and reduce its Speed by 10 feet until the start of your next turn.',
      'Wenn du ein Ziel mit einem Angriffswurf triffst und ihm Schaden zufügst, kannst du ihm zusätzlich 1W6 Kälteschaden zufügen und seine Bewegungsrate bis zum Beginn deines nächsten Zugs um drei Meter verringern.',
    ],
    [
      'human',
      'size',
      'small',
      'You control a space of 5 by 5 feet and can grapple creatures of up to Medium size.',
      'Du nimmst einen Bereich von 5 × 5 Fuß ein und kannst Kreaturen bis zur Größe Mittelgroß packen.',
    ],
    [
      'gnome',
      'spellcasting-ability',
      'wis',
      'Wisdom is your spellcasting ability for the spells of this species.',
      'Weisheit ist dein Attribut zum Wirken der Zauber dieser Spezies.',
    ],
  ])('explains %s %s %s', (slug, choice, option, en, de) => {
    expect(textOf(slug, choice, option, 'en')).toBe(en);
    expect(textOf(slug, choice, option, 'de')).toBe(de);
  });
});

describe('the options of the species of the SRD', () => {
  const srdSpecies = packEntries.filter(({ type }) => type === 'species');

  it.each(['en', 'de'])('have a text of their own or one from the plugin in %s', (locale) => {
    const host = testHost({ locale });
    const texts = srdSpecies.flatMap((species) =>
      [...(species.choices ?? []), ...(species.progression?.steps.flatMap((step) => step.choices ?? []) ?? [])].flatMap(
        (choice) =>
          choice.type === 'pick'
            ? (choice.options ?? []).map((option) => ({
                id: `${species.id}#${choice.id}.${option.id}`,
                text: option.description?.[locale] ?? speciesOptionText({ species, choice, option }, host),
              }))
            : [],
      ),
    );

    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter(({ text }) => !text)).toEqual([]);
  });
});

describe('the text of an option of a content pack', () => {
  it('derives breath weapon and linked spells from the data', () => {
    expect(textOf('tidekin', 'current', 'cold', 'en')).toBe(
      'Resistance to Cold damage. Your Breath Weapon deals Cold damage.',
    );
    expect(textOf('tidekin', 'gift', 'spark', 'de')).toBe(
      'Stufe 1: Gischtfunke (Zaubertrick). Stufe 3: Riff-Wand 1 (Zauber).',
    );
  });

  it('takes the paragraph with the name of the option as heading', () => {
    expect(textOf('tidekin', 'gift', 'shell-sense', 'en')).toBe('You hear the tide turn.');
    expect(textOf('tidekin', 'gift', 'shell-sense', 'de')).toBe('Du hörst die Flut wechseln.');
  });

  it('leaves the own description of an option to the app', () => {
    expect(textOf('tidekin', 'gift', 'pearl', 'en')).toBeUndefined();
  });

  const invented = (option: ChoiceOption, description?: string): Entry => ({
    id: 'dnd-2024:species:glass-test',
    type: 'species',
    name: { en: 'Glass Test' },
    ...(description ? { description: { en: description } } : {}),
    choices: [{ id: 'facet', type: 'pick', count: 1, options: [option] }],
  });

  it('cuts a long paragraph at a word within the limit of the API', () => {
    const species = invented({ id: 'long', label: { en: 'Long' } }, `**Long.** ${'glass '.repeat(400)}`);

    const text = textOf('glass-test', 'facet', 'long', 'en', [species])!;

    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toMatch(/ glass…$/);
  });

  it.each([
    ['en', 'Darkvision 90 ft.'],
    ['de', 'Dunkelsicht 90 Fuß.'],
  ])('ends a distance with one full stop in %s', (locale, text) => {
    const species = invented({
      id: 'deep',
      label: { en: 'Deep' },
      grants: [{ type: 'value', target: 'senses.darkvision', amount: 90, mode: 'set' }],
    });

    expect(textOf('glass-test', 'facet', 'deep', locale, [species])).toBe(text);
  });

  it.each([
    ['speed.walk', undefined, 'Speed +5 ft.', 'Bewegungsrate +5 Fuß.'],
    ['senses.darkvision', 'add', 'Darkvision +5 ft.', 'Dunkelsicht +5 Fuß.'],
    ['senses.devilsSight', 'set', 'Devil’s Sight 5 ft.', 'Teufelssicht 5 Fuß.'],
    ['speed.fly', 'min', 'Fly Speed 5 ft.', 'Flugbewegungsrate 5 Fuß.'],
    ['speed.walk', 'max', undefined, undefined],
  ] as const)('reads %s with the mode %s', (target, mode, en, de) => {
    const species = invented({
      id: 'swift',
      label: { en: 'Swift' },
      grants: [{ type: 'value', target, amount: 5, ...(mode ? { mode } : {}) }],
    });

    expect(textOf('glass-test', 'facet', 'swift', 'en', [species])).toBe(en);
    expect(textOf('glass-test', 'facet', 'swift', 'de', [species])).toBe(de);
  });

  it.each([
    ['a bold heading', '**Dull.** You are opaque.'],
    ['a caption', '**Facets**'],
    ['a table', '| Facet | Hue |\n|---|---|\n| Clear | None |'],
    ['a section heading', '## Glass in the World'],
  ])('takes all paragraphs of a trait up to %s', (_, next) => {
    const species = invented(
      { id: 'clear', label: { en: 'Clear' } },
      `**Clear.** Light passes you.\n\n**Bright** light does too.\n\n${next}\n\nNot part of the trait.`,
    );

    expect(textOf('glass-test', 'facet', 'clear', 'en', [species])).toBe('Light passes you. Bright light does too.');
  });

  it.each(['Clear (Thin).', 'Clear (Thin) (Rare).'])('finds a label that ends in brackets under %s', (heading) => {
    const species = invented({ id: 'thin', label: { en: 'Clear (Thin)' } }, `**${heading}** You bend.`);

    expect(textOf('glass-test', 'facet', 'thin', 'en', [species])).toBe('You bend.');
  });

  it.each([
    ['en', 'Level 1: Detect Magic (spell). After a Long Rest, you can replace Detect Magic with another Wizard spell.'],
    [
      'de',
      'Stufe 1: Magie entdecken (Zauber). Nach einer langen Rast kannst du Magie entdecken durch einen anderen Zauber der Klasse Magier ersetzen.',
    ],
  ])('calls a replaced spell of a higher level a spell in %s', (locale, text) => {
    const replace = 'dnd-2024:spell:detect-magic';
    const species: Entry = {
      ...invented({ id: 'seer', label: { en: 'Seer' }, grants: [{ type: 'entry', entry: replace, as: 'prepared' }] }),
      data: {
        choiceRules: [{ choice: 'facet', option: 'seer', replace, change: 'long-rest', from: { tags: ['wizard'] } }],
      },
    };

    expect(textOf('glass-test', 'facet', 'seer', locale, [species])).toBe(text);
  });

  it.each([
    ['en', 'immunity.fire', 'Immunity to Fire damage.'],
    ['de', 'immunity.fire', 'Immunität gegen Feuerschaden.'],
    ['en', 'conditionImmunity.charmed', 'Immunity to the Charmed condition.'],
    ['de', 'conditionImmunity.charmed', 'Immunität gegen den Zustand Bezaubert.'],
  ])('says in %s what %s gives', (locale, target, text) => {
    const species = invented({
      id: 'warded',
      label: { en: 'Warded' },
      grants: [{ type: 'value', target, amount: 1, mode: 'set' }],
    });

    expect(textOf('glass-test', 'facet', 'warded', locale, [species])).toBe(text);
  });

  it('has no text for a grant it does not know', () => {
    const species = invented({
      id: 'odd',
      label: { en: 'Odd' },
      grants: [
        { type: 'value', target: 'resistance.glass', amount: 1, mode: 'set' },
        { type: 'value', target: 'hitPoints.max', amount: 1 },
        { type: 'entry', entry: 'dnd-2024:spell:unknown', as: 'cantrip' },
      ],
    });

    expect(textOf('glass-test', 'facet', 'odd', 'en', [species])).toBeUndefined();
  });
});

describe('the text of a language', () => {
  it('says who speaks it', () => {
    const id = 'dnd-2024:language:goblin';
    const subtitleOf = (locale: string) => describeOptions({ entries: [id] }, testHost({ locale }))[id]?.subtitle;

    expect(subtitleOf('en')).toBe('Spoken by goblins, hobgoblins, bugbears, and worgs.');
    expect(subtitleOf('de')).toBe('Wird von Goblins, Hobgoblins, Grottenschraten und Worgs gesprochen.');
  });
});

describe('the option of the High Elf', () => {
  it('says which cantrip the elf starts with and when it may replace it', () => {
    const elf = packEntries.find(({ id }) => id === 'dnd-2024:species:elf')!;
    const lineage = elf.choices!.find(({ id }) => id === 'lineage') as PickChoice;
    const { description } = lineage.options!.find(({ id }) => id === 'high-elf')!;

    expect(description).toEqual({
      en: expect.stringMatching(/at first Prestidigitation\. After a Long Rest, you can replace it/),
      de: expect.stringMatching(/zu Beginn Taschenspielerei\. Nach einer langen Rast/),
    });
  });
});
