import type { Entry } from '@lorewyrm/plugin-api';
import { describe, expect, it } from 'vitest';

import { createLinker, parseAliases, sectionTargets } from './book-links.ts';
import type { Aliases, SectionTarget } from './book-links.ts';
import type { BookLocale } from './book-source.ts';

function entry(type: string, slug: string, en: string, de: string, tags: string[] = []): Entry {
  return { id: `test:${type}:${slug}`, type, name: { en, de }, tags, data: {} };
}

const entries = [
  entry('spell', 'glimmer', 'Glimmer', 'Schimmer'),
  entry('spell', 'mist-hop', 'Mist Hop', 'Nebelsprung'),
  entry('spell', 'ward', 'Ward', 'Hort'),
  entry('armor', 'ward', 'Ward', 'Hort'),
  entry('magic-item', 'odd-lamp', 'Odd Lamp', 'Seltsame Lampe'),
  entry('magic-item', 'glimmer', 'Glimmer', 'Schimmer'),
  entry('monster', 'bog-toad', 'Bog Toad', 'Moorkröte'),
  entry('weapon', 'stick', 'Stick', 'Stock'),
  entry('item', 'sack-of-pegs', 'Sack of Pegs', 'Sack mit Pflöcken'),
  entry('item', 'pan-and-lid', 'Pan and Lid', 'Topf und Deckel'),
  entry('vehicle', 'raft', 'Raft', 'Floß'),
  entry('environmental-effect', 'soft-mud', 'Soft Mud', 'Weicher Schlamm'),
  entry('rule', 'dizzy', 'Dizzy', 'Schwindlig', ['condition']),
  entry('rule', 'soggy', 'Soggy', 'Durchnässt', ['condition']),
  entry('rule', 'wading', 'Wading', 'Waten'),
  entry('rule', 'trick', 'Trick', 'Kniffe'),
];

const titles = {
  en: {
    chapters: ['The Basics', 'Tricks', 'Rules Glossary'],
    sections: ['Getting Started', 'Wading About', 'Trick List', 'Terms'],
  },
  de: {
    chapters: ['Die Grundlagen', 'Kniffe', 'Regelglossar'],
    sections: ['Erste Schritte', 'Herumwaten', 'Liste der Kniffe', 'Begriffe'],
  },
};

function targets(locale: BookLocale): SectionTarget[] {
  const { chapters, sections } = titles[locale];
  const inside = locale === 'en' ? 'Muddy Ground' : 'Matschiger Boden';
  return [
    ['getting-started', 'basics', chapters[0]!, sections[0]!, []],
    ['wading-about', 'basics', chapters[0]!, sections[1]!, [inside]],
    ['trick-list', 'tricks', chapters[1]!, sections[2]!, []],
    ['terms', 'rules-glossary', chapters[2]!, sections[3]!, ['Dizzy', 'Wading']],
  ].map(([id, chapter, chapterTitle, title, headings]) => ({
    id: id as string,
    chapter: chapter as string,
    chapterTitle: chapterTitle as string,
    title: title as string,
    headings: headings as string[],
  }));
}

const none = { names: {}, plain: {}, chapters: {} };

function linker(locale: BookLocale, aliases: Partial<Aliases[BookLocale]> = {}) {
  const both = { en: none, de: none, [locale]: { ...none, ...aliases } };
  return createLinker({ locale, entries, sections: targets(locale), aliases: both });
}

const context = (section = 'getting-started') => ({
  chapter: targets('en').find(({ id }) => id === section)!.chapter,
  section,
});

function linked(locale: BookLocale, markdown: string, entryId?: string, section?: string) {
  return linker(locale).link(markdown, { ...context(section), ...(entryId ? { entry: entryId } : {}) }).markdown;
}

describe('italic spans', () => {
  it.each([
    ['en', 'Cast *Glimmer* now.', 'Cast *[Glimmer](entry:test:spell:glimmer)* now.'],
    ['de', 'Wirke *Schimmer* jetzt.', 'Wirke *[Schimmer](entry:test:spell:glimmer)* jetzt.'],
    ['en', 'An *Odd Lamp* glows.', 'An *[Odd Lamp](entry:test:magic-item:odd-lamp)* glows.'],
    ['de', 'Eine *Seltsame\u00a0Lampe*.', 'Eine *[Seltsame\u00a0Lampe](entry:test:magic-item:odd-lamp)*.'],
  ] as const)('links a spell before a magic item (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it('links each name of a list and keeps what follows outside', () => {
    expect(linked('en', '**At Will:** *Glimmer, Mist Hop*, *Ward* (level 2 version)')).toBe(
      '**At Will:** *[Glimmer](entry:test:spell:glimmer), [Mist Hop](entry:test:spell:mist-hop)*, ' +
        '*[Ward](entry:test:spell:ward)* (level 2 version)',
    );
  });

  it('links a name that ends the sentence inside the italics, but no label', () => {
    expect(linked('en', 'It ends with *Mist Hop.* Then rest.')).toBe(
      'It ends with *[Mist Hop.](entry:test:spell:mist-hop)* Then rest.',
    );
    for (const label of ['*Mist Hop.* It ends.', '- *Mist Hop.* It ends.', 'It ends. *Mist Hop:* Then rest.']) {
      expect(linked('en', label)).toBe(label);
    }
  });

  it('leaves labels, unknown names, and lists with an unknown name', () => {
    const text = '***Mist Hop.*** *Glimmer.* *Ward:* *Glimmer, or else* **Glimmer**';
    expect(linked('en', text)).toBe(text);
  });
});

describe('spells named without italics', () => {
  it.each([
    ['en', 'You cast Mist Hop now.', 'You cast [Mist Hop](entry:test:spell:mist-hop) now.'],
    ['en', 'As with the Ward spell.', 'As with the [Ward](entry:test:spell:ward) spell.'],
    ['de', 'Durch den Zauber Nebelsprung.', 'Durch den Zauber [Nebelsprung](entry:test:spell:mist-hop).'],
    ['de', 'Du kannst Hort auf dich selbst wirken.', 'Du kannst [Hort](entry:test:spell:ward) auf dich selbst wirken.'],
    ['en', 'The Ward holds, and the Ward spell slot.', 'The Ward holds, and the Ward spell slot.'],
  ] as const)('links a name only where a spell is announced (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it.each([
    ['en', 'You know the Mist Hop cantrip.', 'You know the [Mist Hop](entry:test:spell:mist-hop) cantrip.'],
    ['de', 'Du kennst den Zaubertrick Hort.', 'Du kennst den Zaubertrick [Hort](entry:test:spell:ward).'],
    [
      'en',
      'It ends with the Glimmer and Ward spells.',
      'It ends with the [Glimmer](entry:test:spell:glimmer) and [Ward](entry:test:spell:ward) spells.',
    ],
    [
      'de',
      'Durch die Zauber Schimmer, Nebelsprung und Hort.',
      'Durch die Zauber [Schimmer](entry:test:spell:glimmer), [Nebelsprung](entry:test:spell:mist-hop) und [Hort](entry:test:spell:ward).',
    ],
    [
      'en',
      'Roll 1d4 for the spell: on a 1–3, Glimmer (dim); on a 4, Ward.',
      'Roll 1d4 for the spell: on a 1–3, [Glimmer](entry:test:spell:glimmer) (dim); on a 4, [Ward](entry:test:spell:ward).',
    ],
    [
      'de',
      'Würfle 1W4 für den Zauber. 1–3: Schimmer (matt), 4: Hort.',
      'Würfle 1W4 für den Zauber. 1–3: [Schimmer](entry:test:spell:glimmer) (matt), 4: [Hort](entry:test:spell:ward).',
    ],
  ] as const)('links a cantrip and each name of an announced list (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it.each([
    ['en', 'The Ward spells of old, and Glimmer and Ward hold.'],
    ['en', 'Roll 1d4 for the weather: on a 1, Glimmer; on a 2, Mist Hop.'],
    ['de', 'Ein Zaubertrick des Schimmer, Hort und Nebelsprung.'],
    ['de', 'Würfle 1W4 für das Wetter. 1: Schimmer, 2: Nebelsprung.'],
  ] as const)('leaves a name that no spell announces (%s: %s)', (locale, text) => {
    expect(linked(locale, text)).toBe(text);
  });

  it.each([
    [
      'en',
      '**At Will:** *Glimmer* (dim, or bright), Mist Hop',
      '**At Will:** *[Glimmer](entry:test:spell:glimmer)* (dim, or bright), [Mist Hop](entry:test:spell:mist-hop)',
    ],
    ['en', '**2/Day Each:** Ward', '**2/Day Each:** [Ward](entry:test:spell:ward)'],
    [
      'de',
      '**Beliebig oft:** *Schimmer*, Nebelsprung',
      '**Beliebig oft:** *[Schimmer](entry:test:spell:glimmer)*, [Nebelsprung](entry:test:spell:mist-hop)',
    ],
    ['de', '**Je 1-mal täglich:** Hort', '**Je 1-mal täglich:** [Hort](entry:test:spell:ward)'],
    ['de', '**Beliebig oft:** Der Hort hält, Nebelsprung hilft', '**Beliebig oft:** Der Hort hält, Nebelsprung hilft'],
    ['de', '**Selten:** Hort', '**Selten:** Hort'],
  ] as const)('links the whole items of a spell line in a stat block (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });
});

describe('bold monster names', () => {
  it.each([
    ['en', 'Use the **Bog Toad** stat block.', 'Use the **[Bog Toad](entry:test:monster:bog-toad)** stat block.'],
    ['de', 'Nutze **Moorkröte**.', 'Nutze **[Moorkröte](entry:test:monster:bog-toad)**.'],
  ] as const)('links the monster (%s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it('leaves a stat block label alone', () => {
    expect(linked('en', '**Senses** Darkvision\n\n***Bog Toad.*** text')).toBe(
      '**Senses** Darkvision\n\n***Bog Toad.*** text',
    );
  });
});

describe('conditions', () => {
  it('links the name in English running text', () => {
    expect(linked('en', 'You are Dizzy and Soggy.')).toBe(
      'You are [Dizzy](entry:test:rule:dizzy) and [Soggy](entry:test:rule:soggy).',
    );
  });

  it('leaves a longer proper name and a lower case word', () => {
    expect(linked('en', 'The Dizzy Hopper is dizzy.')).toBe('The Dizzy Hopper is dizzy.');
  });

  it.each([
    ['Du hast den Zustand Schwindlig.', 'Du hast den Zustand [Schwindlig](entry:test:rule:dizzy).'],
    [
      'Es endet: Schwindlig oder Durchnässt.',
      'Es endet: [Schwindlig](entry:test:rule:dizzy) oder [Durchnässt](entry:test:rule:soggy).',
    ],
    ['- Schwindlig', '- [Schwindlig](entry:test:rule:dizzy)'],
    ['**Immunitäten** Gift; Schwindlig', '**Immunitäten** Gift; [Schwindlig](entry:test:rule:dizzy)'],
    ['Schwindlig wankt er davon.', 'Schwindlig wankt er davon.'],
  ])('links a German condition only as a condition: %s', (from, to) => {
    expect(linked('de', from)).toBe(to);
  });
});

describe('table cells', () => {
  it('links spell names in spell columns, and in no other table', () => {
    const table = '| Level | Prepared Spells |\n|---|---|\n| 3 | Glimmer, Mist Hop |';
    expect(linked('en', table)).toBe(
      '| Level | Prepared Spells |\n|---|---|\n| 3 | [Glimmer](entry:test:spell:glimmer), [Mist Hop](entry:test:spell:mist-hop) |',
    );
    const other = '| Sign | Meaning |\n|---|---|\n| Ward | Glimmer |';
    expect(linked('en', other)).toBe(other);
  });

  it('links the name column of a table with weights by item type', () => {
    expect(linked('de', '| Name | Gewicht |\n|---|---|\n| Hort | Stock |')).toBe(
      '| Name | Gewicht |\n|---|---|\n| [Hort](entry:test:armor:ward) | Stock |',
    );
  });
});

describe('other name columns', () => {
  it.each([
    ['| d8 | Creature |\n|---|---|\n| 1 | Bog Toad |', '| 1 | [Bog Toad](entry:test:monster:bog-toad) |'],
    ['| Item | Carrying Capacity |\n|---|---|\n| Bog Toad | 5 |', '| [Bog Toad](entry:test:monster:bog-toad) | 5 |'],
    [
      '| Type | Storage |\n|---|---|\n| Stick | Sack of Pegs |',
      '| Stick | [Sack of Pegs](entry:test:item:sack-of-pegs) |',
    ],
    [
      '| Trait | |\n|---|---|\n| Tool Proficiencies | Stick |',
      '| Tool Proficiencies | [Stick](entry:test:weapon:stick) |',
    ],
  ])('links the names (%s)', (table, row) => {
    expect(linked('en', table).split('\n')[2]).toBe(row);
  });

  it('links a focus only by the name that its table caption qualifies', () => {
    const table = '**Odd Focuses**\n\n| Focus | Weight |\n|---|---|\n| Stick | 1 |\n| Peg | 2 |';
    const focus = linker('en', { names: { 'Odd Focuses: Peg': 'test:item:sack-of-pegs' } });
    expect(focus.link(table, context()).markdown).toBe(
      '**Odd Focuses**\n\n| Focus | Weight |\n|---|---|\n| Stick | 1 |\n| [Peg](entry:test:item:sack-of-pegs) | 2 |',
    );
  });

  it('links the ships of a table without weights', () => {
    expect(linked('en', '| Ship | Speed |\n|---|---|\n| Raft | Raft |')).toBe(
      '| Ship | Speed |\n|---|---|\n| [Raft](entry:test:vehicle:raft) | Raft |',
    );
  });

  it('leaves the italic caption of a category row', () => {
    const table = '| Armor | Weight |\n|---|---|\n| *Ward (to don)* | |';
    expect(linked('en', table)).toBe(table);
  });

  it('links the items that a line excepts', () => {
    expect(linked('en', '**Craft:** Any weapon (except Stick and Ward)')).toBe(
      '**Craft:** Any weapon (except [Stick](entry:test:weapon:stick) and [Ward](entry:test:armor:ward))',
    );
  });

  it('links an item in italics', () => {
    expect(linked('en', 'Drink a *Sack of Pegs*.')).toBe('Drink a *[Sack of Pegs](entry:test:item:sack-of-pegs)*.');
  });
});

describe('equipment lines', () => {
  it.each([
    [
      'en',
      '**Gear** Sticks (3), Ward',
      '**Gear** [Sticks](entry:test:weapon:stick) (3), [Ward](entry:test:armor:ward)',
    ],
    [
      'en',
      '**Equipment:** *Choose A or B:* (A) 2 Stick, Pan and Lid, and 4 GP; or (B) Sack of Pegs',
      '**Equipment:** *Choose A or B:* (A) 2 [Stick](entry:test:weapon:stick), [Pan and Lid](entry:test:item:pan-and-lid), and 4 GP; or (B) [Sack of Pegs](entry:test:item:sack-of-pegs)',
    ],
    [
      'de',
      '| Anfangsausrüstung | (A) zwei Stock und 4 GM oder (B) Hort |',
      '| Anfangsausrüstung | (A) zwei [Stock](entry:test:weapon:stick) und 4 GM oder (B) [Hort](entry:test:armor:ward) |',
    ],
  ] as const)('links items (%s: %s)', (locale, from, to) => {
    const result = linker(locale, locale === 'en' ? { names: { Sticks: 'test:weapon:stick' } } : {}).link(
      from,
      context(),
    );
    expect(result.markdown).toBe(to);
  });
});

describe('sections with the same id', () => {
  it('tells them apart by their chapter', () => {
    const introduction = (chapter: string, chapterTitle: string): SectionTarget => ({
      id: 'introduction',
      chapter,
      chapterTitle,
      title: chapterTitle,
      headings: [],
    });
    const twice = createLinker({
      locale: 'en',
      entries,
      sections: [introduction('basics', 'The Basics'), introduction('tricks', 'Tricks')],
      aliases: { en: none, de: none },
    });
    const result = twice.link('See “Tricks” and “The Basics”.', { chapter: 'basics', section: 'introduction' });

    expect(result.markdown).toBe('See “[Tricks](section:tricks/introduction)” and “The Basics”.');
  });
});

describe('see references', () => {
  it.each([
    [
      'en',
      '*See also* “The Basics” (“Wading About”).',
      '*See also* “The Basics” (“[Wading About](section:basics/wading-about)”).',
    ],
    ['en', 'See “Tricks” for more.', 'See “[Tricks](section:tricks/trick-list)” for more.'],
    ['de', '(siehe „Weicher Schlamm“)', '(siehe „[Weicher Schlamm](entry:test:environmental-effect:soft-mud)“)'],
    ['en', '(see “Muddy Ground” later)', '(see “[Muddy Ground](section:basics/wading-about)” later)'],
    [
      'en',
      'See “Wading” in “Rules Glossary.”',
      'See “[Wading](entry:test:rule:wading)” in “[Rules Glossary](section:rules-glossary/terms).”',
    ],
    [
      'de',
      '*Siehe auch* „Die Grundlagen“ („Herumwaten“).',
      '*Siehe auch* „Die Grundlagen“ („[Herumwaten](section:basics/wading-about)“).',
    ],
    ['de', 'Siehe „Kniffe“.', 'Siehe „[Kniffe](section:tricks/trick-list)“.'],
  ] as const)('links the quoted titles (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it.each([
    [
      'en',
      'Feet get wet, as described in “Wading About.”',
      'Feet get wet, as described in “[Wading About](section:basics/wading-about).”',
    ],
    ['en', 'See the “Wading About” section.', 'See the “[Wading About](section:basics/wading-about)” section.'],
    ['en', '“Tricks” has more.', '“[Tricks](section:tricks/trick-list)” has more.'],
    ['de', 'Mehr dazu unter „Herumwaten“.', 'Mehr dazu unter „[Herumwaten](section:basics/wading-about)“.'],
    ['de', '„Kniffe“ enthält mehr.', '„[Kniffe](section:tricks/trick-list)“ enthält mehr.'],
  ] as const)('links a title that is announced without "see" (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it.each([
    [
      'en',
      'See “Tricks” but not the “Tricks” entry.',
      'See “[Tricks](section:tricks/trick-list)” but not the “Tricks” entry.',
    ],
    ['en', 'In the “Tricks” section of their stat block.', 'In the “Tricks” section of their stat block.'],
    ['de', 'Außerhalb des Eintrags „Kniffe“.', 'Außerhalb des Eintrags „Kniffe“.'],
    ['de', 'Der Abschnitt „Kniffe“ des Wertekastens.', 'Der Abschnitt „Kniffe“ des Wertekastens.'],
  ] as const)('leaves the parts of a stat block (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it.each([
    ['en', 'Druid', 'see the Druid class’s section.', 'see the [Druid](section:classes/druid) class’s section.'],
    ['de', 'Druide', 'im Abschnitt zur Druidenklasse.', 'im Abschnitt zur [Druidenklasse](section:classes/druid).'],
  ] as const)('links the section of a class (%s)', (locale, title, from, to) => {
    const druid: SectionTarget = { id: 'druid', chapter: 'classes', chapterTitle: 'Classes', title, headings: [] };
    const classes = createLinker({
      locale,
      entries,
      sections: [...targets(locale), druid],
      aliases: { en: none, de: none },
    });
    expect(classes.link(from, context()).markdown).toBe(to);
  });

  it('leaves a quote without an announcement or a target', () => {
    const text =
      'She said “Wading About” and wrote it in the “Actions” section of the stat block, as described in “Mud.”';
    const result = linker('en').link(text, context());
    expect(result).toEqual({ markdown: text, links: [], unresolved: [] });
  });

  it('prefers a rule inside the glossary', () => {
    expect(linked('en', 'See “Wading.”', 'test:rule:dizzy', 'terms')).toBe('See “[Wading](entry:test:rule:wading).”');
  });

  it('takes the chapter over a rule of the same name where the aliases say so', () => {
    const terms = context('terms');
    expect(linker('de').link('Siehe „Kniffe“.', terms).markdown).toBe('Siehe „[Kniffe](entry:test:rule:trick)“.');
    const chosen = linker('de', { chapters: { Kniffe: 'the chapter is meant' } });
    expect(chosen.link('Siehe „Kniffe“.', terms).markdown).toBe('Siehe „[Kniffe](section:tricks/trick-list)“.');
    expect(chosen.unusedAliases()).toEqual([]);
  });

  it('takes the chapter over a rule of the same name, unless "see" or the glossary announces it', () => {
    const text = 'Unter „Kniffe“ steht mehr. *Siehe auch* „Kniffe“. Unter „Kniffe“ im „Regelglossar“ steht es kurz.';
    expect(linked('de', text, 'test:rule:dizzy', 'trick-list')).toBe(
      'Unter „Kniffe“ steht mehr. *Siehe auch* „[Kniffe](entry:test:rule:trick)“. ' +
        'Unter „[Kniffe](entry:test:rule:trick)“ im „[Regelglossar](section:rules-glossary/terms)“ steht es kurz.',
    );
    expect(linked('de', 'Unter „Kniffe“ steht mehr.', undefined, 'terms')).toBe(
      'Unter „[Kniffe](section:tricks/trick-list)“ steht mehr.',
    );
  });

  it('collects what it cannot resolve, unless it stays plain on purpose', () => {
    const plain = linker('en', { plain: { 'Known Shapes': '"below"' } });
    const result = plain.link('See “Nowhere” and “Known Shapes” below.', context());
    expect(result.unresolved).toEqual(['Nowhere']);
    expect(result.markdown).toBe('See “Nowhere” and “Known Shapes” below.');
    expect(plain.unusedAliases()).toEqual([]);
  });

  it('ignores a quote that is no reference', () => {
    const result = linker('en').link('A thing you can see says “Muddy Ground”.', context());
    expect(result).toEqual({ markdown: 'A thing you can see says “Muddy Ground”.', links: [], unresolved: [] });
  });
});

describe('what is never linked', () => {
  it('keeps headings and links that are there', () => {
    const text = '## Dizzy *Glimmer*\n\n[Dizzy *Glimmer*](section:terms) and https://example.org/Dizzy';
    expect(linked('en', text)).toBe(text);
  });

  it('links neither an entry nor a section to itself', () => {
    expect(linked('en', '*Glimmer* makes you Dizzy.', 'test:rule:dizzy')).toBe(
      '*[Glimmer](entry:test:spell:glimmer)* makes you Dizzy.',
    );
    expect(linked('en', 'See “Getting Started”.')).toBe('See “Getting Started”.');
  });
});

describe('aliases', () => {
  it('links an inflected form and reports the aliases that nothing used', () => {
    const inflected = linker('de', {
      names: { 'Seltsamen Lampe': 'test:magic-item:odd-lamp', Stöcke: 'test:weapon:stick' },
      plain: { Unten: 'below' },
    });
    expect(inflected.link('Die *Seltsamen Lampe*', context()).markdown).toBe(
      'Die *[Seltsamen Lampe](entry:test:magic-item:odd-lamp)*',
    );
    expect(inflected.unusedAliases()).toEqual(['Stöcke', 'Unten']);
  });

  it('refuses an alias for an unknown entry', () => {
    expect(() => linker('en', { names: { Things: 'test:item:thing' } })).toThrow('test:item:thing');
  });

  it.each([
    [{ en: none }, '"de" is missing'],
    [{ en: none, de: { ...none, names: { Stöcke: 'stick' } } }, 'de.names.Stöcke'],
    [{ en: none, de: { ...none, plain: { Unten: '' } } }, 'de.plain.Unten'],
  ])('refuses a file of the wrong shape', (input, message) => {
    expect(() => parseAliases(input)).toThrow(message);
  });
});

describe('sectionTargets', () => {
  it('reads titles and headings of one language from the book', () => {
    const book = {
      source: 'test',
      chapters: [
        {
          id: 'basics',
          title: { en: 'The Basics', de: 'Die Grundlagen' },
          sections: [
            {
              id: 'wading-about',
              title: { en: 'Wading About', de: 'Herumwaten' },
              text: { en: 'Text\n\n## Muddy [Ground](section:terms)', de: '### Matsch' },
            },
          ],
        },
      ],
    };
    expect(sectionTargets(book, 'en')).toEqual([
      {
        id: 'wading-about',
        chapter: 'basics',
        chapterTitle: 'The Basics',
        title: 'Wading About',
        headings: ['Muddy Ground'],
      },
    ]);
  });
});
