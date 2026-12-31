import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type Choice,
  type ContentPack,
  type Entry,
  type EntryFilter,
  type Grant,
  matchesFilter,
  openChoices,
} from '@lorewyrm/plugin-api';

import { type ActiveCharacter, activeCharacter } from './character';
import { isFreeLanguageChoice } from './choice-steps';
import { isHidden, offeredChoices } from './choices';
import { describeOptions } from './describe-options';
import { speciesOptionText } from './species-options';
import { testHost } from './test/characters';
import { chosenProblems } from './test/chosen-check';
import { pack, packEntries } from './test/pack';
import { ofType, playEverySubclass } from './test/play-every-subclass';
import { options } from './workflow';

const sample = join(import.meta.dirname, '../fixtures/content-packs/dnd-2024-classes');
const folder = process.env.LOREWYRM_CONTENT_PACK ?? sample;
const { entries, manifest } = JSON.parse(readFileSync(join(folder, 'pack.json'), 'utf8')) as ContentPack;
const all = [...new Map([...packEntries, ...entries].map((entry) => [entry.id, entry])).values()];

const fromContentPack = new Set(entries.map(({ id }) => id));

const optionTypes = ['class', 'subclass', 'background', 'species', 'feat', 'spell', 'armor', 'weapon', 'tool', 'item'];

type PickChoice = Extract<Choice, { type: 'pick' }>;
type Explanation = { id: string; text: string | undefined };

function filtersOf(value: unknown): EntryFilter[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const { from } = value as { from?: EntryFilter };
  return [...(from ? [from] : []), ...Object.values(value).flatMap(filtersOf)];
}

function grantedIds(value: unknown): string[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const { type, entry } = value as { type?: string; entry?: string };
  return [...(type === 'entry' && entry ? [entry] : []), ...Object.values(value).flatMap(grantedIds)];
}

describe('every class of a content pack', () => {
  playEverySubclass(entries);
});

describe('every action of a content pack', () => {
  it('names the choices it depends on', () => {
    expect(chosenProblems(entries, all)).toEqual([]);
  });
});

describe('every option of a content pack', () => {
  const steps = pack.workflows!.flatMap(({ steps }) => steps.flatMap(({ entries: filter }) => filter ?? []));
  const sheets = filtersOf(pack.sheet);
  const inventory = [{ types: pack.loot?.entryTypes ?? [] }];
  const filters = [...steps, ...sheets, ...inventory, ...all.flatMap(filtersOf)];
  const granted = new Set(all.flatMap(grantedIds));

  it.each(optionTypes)('offers every %s in a step or a choice', (type) => {
    const missing = ofType(entries, type).filter(
      (entry: Entry) => !granted.has(entry.id) && !filters.some((filter) => matchesFilter(entry, filter)),
    );

    expect(missing.map(({ id }) => id)).toEqual([]);
  });
});

function picksOf(value: unknown): PickChoice[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const isPick = (value as { type?: string }).type === 'pick';
  return [...(isPick ? [value as PickChoice] : []), ...Object.values(value).flatMap(picksOf)];
}

function strictHost(locale: string, extra: readonly Entry[] = []) {
  const host = testHost({ extra: [...entries, ...extra], locale });
  return {
    ...host,
    localize: (text: Parameters<typeof host.localize>[0]) => (typeof text === 'string' ? text : (text?.[locale] ?? '')),
  };
}

function languagesOf({ id }: Entry): string[] {
  return fromContentPack.has(id) ? (manifest.languages ?? ['en']) : ['en', 'de'];
}

function subtitles(offered: readonly Entry[], locale: string): Explanation[] {
  const host = strictHost(locale);
  const described = describeOptions({ entries: offered.map(({ id }) => id) }, host);
  const summaryOf = ({ type, summary }: Entry) => (type === 'skill' && summary ? host.localize(summary) : undefined);
  return offered.map((entry) => ({ id: entry.id, text: described[entry.id]?.subtitle ?? summaryOf(entry) }));
}

function optionExplanations(species: Entry, locale: string): Explanation[] {
  const host = strictHost(locale);
  return picksOf([species.choices, species.progression]).flatMap((choice) => {
    const where = `${species.id}#${choice.id}`;
    const { from } = choice;
    if (from) {
      const offered = all.filter((entry) => matchesFilter(entry, from));
      const found = subtitles(offered, locale).map(({ id, text }) => ({ id: `${where}/${id}`, text }));
      return found.length > 0 ? found : [{ id: where, text: undefined }];
    }
    return (choice.options ?? []).map((option) => {
      const own = option.description && host.localize(option.description);
      const text = own || speciesOptionText({ species, choice, option }, host);
      return { id: `${where}/${option.id}`, text: text === host.localize(option.label!) ? undefined : text };
    });
  });
}

const explanations = [
  ...ofType(all, 'species').flatMap((species) =>
    languagesOf(species).map((locale) => ({ locale, found: optionExplanations(species, locale) })),
  ),
  ...ofType(all, 'language').flatMap((language) =>
    languagesOf(language).map((locale) => ({ locale, found: subtitles([language], locale) })),
  ),
].flatMap(({ locale, found }) => found.map((explanation) => ({ ...explanation, locale })));

describe('the explanations of species options and languages', () => {
  it('leave no option of a species and no language without a text', () => {
    const missing = explanations.filter(({ text }) => !text).map(({ id, locale }) => `${locale} ${id}`);

    expect(explanations.length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('are plain sentences without marks, line breaks, ids, or keys', () => {
    const unwanted =
      /[*_#|\n]|\.\.|\]\(|dnd-2024:|(resistance|senses|speed)\.|\b(bludgeoning|lightning|necrotic|piercing|psychic|radiant|slashing)\b/;
    const marked = explanations.filter(({ text }) => unwanted.test(text ?? ''));

    expect(marked).toEqual([]);
  });
});

const names = (en: string, de: string) => ({ en, de });
const bringers = {
  background: names('Invented Background', 'Erfundener Hintergrund'),
  species: names('Invented Species', 'Erfundene Spezies'),
  class: names('Invented Class', 'Erfundene Klasse'),
};
const kinds = {
  en: { background: 'Background', species: 'Species', class: 'Class' },
  de: { background: 'Hintergrund', species: 'Spezies', class: 'Klasse' },
};

type Bringer = keyof typeof bringers;

function bringerOf(type: Bringer, feat: Entry): Entry {
  const id = `dnd-2024:${type}:invented`;
  const name = bringers[type];
  const trained: Grant = { type: 'entry', entry: 'dnd-2024:proficiency:simple-weapons', as: 'proficiency' };
  if (type === 'background') {
    return { id, type, name, grants: [trained, { type: 'entry', entry: feat.id }] };
  }
  const pick: Choice = { id: 'brought', type: 'pick', count: 1, from: { types: ['feat'], ids: [feat.id] } };
  const data = type === 'class' ? { data: { hitDie: 8, savingThrows: ['str', 'dex'] } } : {};
  return { id, type, name, grants: [trained], choices: [pick], ...data };
}

function characterWith(feat: Entry, type: Bringer, bringer: Entry): CharacterDraft {
  return {
    systemId: 'dnd-2024',
    level: 20,
    values: { str: 13, dex: 14, con: 12, int: 10, wis: 15, cha: 8 },
    choices: type === 'background' ? {} : { [`${bringer.id}#brought`]: { entries: [feat.id] } },
    entries: [{ id: bringer.id }],
  };
}

function choiceIdsOf(feat: Entry, { character, linkedKeys, find }: ActiveCharacter): string[] {
  return openChoices({ ...character, entries: [{ id: feat.id }] }, find)
    .filter(({ key, choice }) => !linkedKeys.has(key) && !isFreeLanguageChoice(choice))
    .map(({ choice }) => choice.id);
}

function idsInSpells(choices: readonly Choice[]): string[] {
  return choices
    .filter((choice) => {
      const types = choice.type === 'pick' ? (choice.from?.types ?? []) : [];
      return types.includes('spell') || choice.id === 'spellcasting-ability';
    })
    .map(({ id }) => id);
}

const featsWithChoices = ofType(all, 'feat').filter((feat) => {
  const bringer = bringerOf('background', feat);
  const active = activeCharacter(characterWith(feat, 'background', bringer), strictHost('en', [bringer]));
  return choiceIdsOf(feat, active).length > 0;
});

describe('the choices of every feat', () => {
  const cases = featsWithChoices.flatMap((feat) =>
    (Object.keys(bringers) as Bringer[]).map((type) => [feat.id, type, feat] as const),
  );

  it.each(cases)('of %s stand at the feat that a %s brings, and say where it is from', (featId, type, feat) => {
    const bringer = bringerOf(type, feat);
    const pickKey = `${bringer.id}#brought`;
    const character = characterWith(feat, type, bringer);

    for (const locale of languagesOf(feat)) {
      const host = strictHost(locale, [bringer]);
      const active = activeCharacter(character, host);
      const offers = offeredChoices(active).filter(({ key }) => key.startsWith(`${featId}#`));
      const shown = options({ workflow: 'create', step: type, character }, host);
      const inSpells = options({ workflow: 'create', step: 'spells', character }, host);
      const keys = (shown.choices ?? []).map(({ key }) => key);
      const spellKeys = (inSpells.choices ?? []).map(({ key }) => key);
      const later = idsInSpells(offers.map(({ choice }) => choice));
      const open = offers.filter((offer) => !isHidden(offer, active, undefined) && offer.step !== 'equipment');
      const expected = open.filter(({ choice }) => !later.includes(choice.id)).map(({ key }) => key);
      const expectedInSpells = open.filter(({ choice }) => later.includes(choice.id)).map(({ key }) => key);

      const conditional = (feat.data as { choiceRules?: { onlyIf?: unknown }[] } | undefined)?.choiceRules;
      if (!conditional?.some(({ onlyIf }) => onlyIf)) {
        expect(offers.map(({ choice }) => choice.id).sort()).toEqual(choiceIdsOf(feat, active).sort());
      }
      expect(keys.filter((key) => key.startsWith(`${featId}#`))).toEqual(expected);
      expect(spellKeys.filter((key) => key.startsWith(`${featId}#`))).toEqual(expectedInSpells);
      if (type !== 'background') {
        expect(keys.slice(keys.indexOf(pickKey) + 1, keys.indexOf(pickKey) + 1 + expected.length)).toEqual(expected);
      }
      for (const key of [...expected, ...expectedInSpells]) {
        const description = { ...shown.states, ...inSpells.states }[key]?.description ?? '';
        const origin = `${kinds[locale === 'de' ? 'de' : 'en'][type]} ${host.localize(bringer.name)}`;

        expect(description).toContain(host.localize(feat.name));
        expect(description).toContain(origin);
        expect(description).not.toMatch(/[*_#|\n]|\]\(|dnd-2024:/);
        expect(description.length).toBeLessThanOrEqual(2000);
      }
    }
  });
});
