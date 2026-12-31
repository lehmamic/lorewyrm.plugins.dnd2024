import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { packEntries } from './test/pack';

type Locale = 'en' | 'de';

const pair = /\*\*([^*\n]{1,40}?):?\*\*[ \t]*([^*\s][^*\n]*)/g;

// Why: this is how the app finds the facts at the head of a text, which it shows on the page and in the popover.
function factsOf({ description }: Entry, locale: Locale): [label: string, value: string][] {
  const [head] = description![locale]!.split(/\n\s*\n/);
  const isFacts = head!.split('\n').every((line) => line.replaceAll(pair, '').trim() === '');
  return isFacts ? [...head!.matchAll(pair)].map(([, label, value]) => [label!, value!.trim()]) : [];
}

const expected: Record<string, Record<Locale, string[]>> = {
  weapon: {
    en: ['Category', 'Damage', 'Properties', 'Mastery', 'Weight', 'Price'],
    de: ['Kategorie', 'Schaden', 'Eigenschaften', 'Beherrschung', 'Gewicht', 'Preis'],
  },
  armor: {
    en: ['Category', 'Armor Class', 'Strength', 'Stealth', 'Weight', 'Price'],
    de: ['Kategorie', 'Rüstungsklasse', 'Stärke', 'Heimlichkeit', 'Gewicht', 'Preis'],
  },
  item: { en: ['Weight', 'Price'], de: ['Gewicht', 'Preis'] },
  tool: { en: ['Ability', 'Weight', 'Price'], de: ['Attribut', 'Gewicht', 'Preis'] },
  'magic-item': { en: ['Type', 'Rarity', 'Attunement'], de: ['Art', 'Seltenheit', 'Einstimmung'] },
};

const variantLabels: Record<'weapon' | 'armor' | 'ammunition', Record<Locale, string[]>> = {
  weapon: {
    en: ['Damage', 'Attack Rolls', 'Category', 'Properties', 'Mastery', 'Weight', 'Price'],
    de: ['Schaden', 'Angriffswürfe', 'Kategorie', 'Eigenschaften', 'Beherrschung', 'Gewicht', 'Preis'],
  },
  armor: {
    en: ['Armor Class', 'Category', 'Strength', 'Stealth', 'Weight', 'Price'],
    de: ['Rüstungsklasse', 'Kategorie', 'Stärke', 'Heimlichkeit', 'Gewicht', 'Preis'],
  },
  ammunition: {
    en: ['Attack and Damage Rolls', 'Weight', 'Price'],
    de: ['Angriffs- und Schadenswürfe', 'Gewicht', 'Preis'],
  },
};

function magicItemLabels({ data }: Entry, locale: Locale): string[] {
  const labels = expected['magic-item']![locale];
  const kind = (['weapon', 'armor', 'ammunition'] as const).find(
    (name) => data![`base${name[0]!.toUpperCase()}${name.slice(1)}`],
  );
  if (kind) {
    const [bonusLabel, , priceLabel] = variantLabels.ammunition[locale];
    const onlyWithBonus = kind === 'ammunition' ? [bonusLabel, priceLabel] : [variantLabels.weapon[locale][1]];
    return [...labels, ...variantLabels[kind][locale].filter((label) => data!.bonus || !onlyWithBonus.includes(label))];
  }
  return data!.weight ? [...labels, expected.item![locale][0]!] : labels;
}

function itemLabels({ data }: Entry, locale: Locale): string[] {
  if (data!.poisonType) return poisonLabels[locale];
  if (!data!.baseWeapon) return expected.item![locale];
  return variantLabels.weapon[locale].filter((label) => label !== variantLabels.weapon[locale][1]);
}

const poisonLabels: Record<Locale, string[]> = {
  en: ['Type', ...expected.item!.en],
  de: ['Art', ...expected.item!.de],
};

const find = (id: string) => packEntries.find((entry) => entry.id === `dnd-2024:${id}`)!;
const cases = Object.keys(expected).flatMap((type) => (['en', 'de'] as const).map((locale) => ({ type, locale })));

describe('the head of the texts of the SRD items', () => {
  it.each(cases)('has all facts of every $type in $locale', ({ type, locale }) => {
    const entries = packEntries.filter((entry) => entry.type === type);
    const wrong = entries.filter((entry) => {
      const labels = factsOf(entry, locale).map(([label]) => label);
      const wanted =
        type === 'magic-item'
          ? magicItemLabels(entry, locale)
          : type === 'item'
            ? itemLabels(entry, locale)
            : expected[type]![locale];
      return JSON.stringify(labels) !== JSON.stringify(wanted);
    });

    expect(entries.length).toBeGreaterThan(0);
    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it.each([
    ['weapon:dagger', 'en', ['Simple Melee weapon', '1d4 Piercing', 'Finesse, Light, Thrown (20/60 ft.)', 'Nick', '1 lb.', '2 GP']],
    ['armor:plate', 'de', ['Schwere Rüstung', '18', 'Stä. 15', 'Nachteil', '65 Pfund', '1.500 GM']],
    ['item:arrow', 'en', ['1 lb. per 20', '1 GP per 20']],
    ['item:wyvern-poison', 'en', ['Injury Poison', '—', '1,200 GP']],
    ['item:essence-of-ether', 'de', ['Inhalationsgift', '—', '300 GM']],
    ['tool:thieves-tools', 'de', ['Geschicklichkeit', '1 Pfund', '25 GM']],
    [
      'magic-item:dagger-1',
      'en',
      ['Weapon (Dagger)', 'Uncommon', 'No', '1d4 + 1 Piercing', '+1', 'Simple Melee weapon', 'Finesse, Light, Thrown (20/60 ft.)', 'Nick', '1 lb.', '402 GP'],
    ],
    [
      'magic-item:plate-3',
      'de',
      ['Rüstung (Ritterrüstung)', 'Legendär', 'Nein', '21', 'Schwere Rüstung', 'Stä. 15', 'Nachteil', '65 Pfund', '201.500 GM'],
    ],
    ['magic-item:arrow-2', 'en', ['Weapon (Arrow)', 'Rare', 'No', '+2', '1 lb. per 20', '2,000 GP per 10']],
    ['magic-item:holy-avenger', 'en', ['Weapon (Any Simple or Martial)', 'Legendary', 'Yes, by a Paladin']],
  ] as const)('of %s in %s', (id, locale, values) => {
    expect(factsOf(find(id), locale).map(([, value]) => value)).toEqual(values);
  });
});

describe('the magic weapons of the SRD', () => {
  const linksOf = ({ description }: Entry, locale: Locale) =>
    [...description![locale]!.matchAll(/^\| \[(?!1[dW])[^\]]+\]\(entry:([^)]+)\)/gm)].map(([, id]) => id!).sort();
  const weapons = packEntries.filter(({ type }) => type === 'weapon').map(({ id }) => id);

  it('list the weapons to choose from, except the one that stands for all', () => {
    const magicWeapons = packEntries.filter(({ data }) => data?.category === 'weapon' && data.subtype);
    const isFree = ({ data }: Entry) => /^Any (Melee|Simple)| or /.test(data!.subtype as string);
    const without = magicWeapons.filter((entry) => linksOf(entry, 'en').length === 0 && isFree(entry));

    expect(without.map(({ id }) => id)).toEqual(['dnd-2024:magic-item:weapon-1-2-or-3']);
  });

  it('list the same existing weapons in both languages', () => {
    expect(linksOf(find('magic-item:holy-avenger'), 'en')).toEqual([...weapons].sort());
    expect(linksOf(find('magic-item:flame-tongue'), 'en')).toHaveLength(28);
    for (const entry of packEntries.filter(({ type }) => type === 'magic-item')) {
      expect(linksOf(entry, 'de'), entry.id).toEqual(linksOf(entry, 'en'));
      expect(weapons, entry.id).toEqual(expect.arrayContaining(linksOf(entry, 'en')));
    }
  });
});

describe('the weights of the SRD items', () => {
  it('of a pack are the sum of its contents', () => {
    const packs = packEntries.filter(({ contents }) => contents?.length);
    const weightOf = (id: string) => (packEntries.find((entry) => entry.id === id)!.data?.weight as number) ?? 0;

    expect(packs.length).toBeGreaterThan(0);
    for (const { id, contents } of packs) {
      expect(contents!.reduce((total, { entry, quantity }) => total + weightOf(entry) * quantity, 0), id).toBe(
        weightOf(id),
      );
    }
  });
});
