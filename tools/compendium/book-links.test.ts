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

function linked(locale: BookLocale, markdown: string, entryId?: string, section = 'getting-started') {
  return linker(locale).link(markdown, { section, ...(entryId ? { entry: entryId } : {}) }).markdown;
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

  it('leaves labels, unknown names, and lists with an unknown name', () => {
    const text = '***Mist Hop.*** *Glimmer.* *Ward:* *Glimmer, or else* **Glimmer**';
    expect(linked('en', text)).toBe(text);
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
    const result = linker(locale, locale === 'en' ? { names: { Sticks: 'test:weapon:stick' } } : {}).link(from, {
      section: 'getting-started',
    });
    expect(result.markdown).toBe(to);
  });
});

describe('see references', () => {
  it.each([
    [
      'en',
      '*See also* “The Basics” (“Wading About”).',
      '*See also* “The Basics” (“[Wading About](section:wading-about)”).',
    ],
    ['en', 'See “Tricks” for more.', 'See “[Tricks](section:trick-list)” for more.'],
    ['en', '(see “Muddy Ground” later)', '(see “[Muddy Ground](section:wading-about)” later)'],
    [
      'en',
      'See “Wading” in “Rules Glossary.”',
      'See “[Wading](entry:test:rule:wading)” in “[Rules Glossary](section:terms).”',
    ],
    [
      'de',
      '*Siehe auch* „Die Grundlagen“ („Herumwaten“).',
      '*Siehe auch* „Die Grundlagen“ („[Herumwaten](section:wading-about)“).',
    ],
    ['de', 'Siehe „Kniffe“.', 'Siehe „[Kniffe](section:trick-list)“.'],
  ] as const)('links the quoted titles (%s: %s)', (locale, from, to) => {
    expect(linked(locale, from)).toBe(to);
  });

  it('prefers a rule inside the glossary', () => {
    expect(linked('en', 'See “Wading.”', 'test:rule:dizzy', 'terms')).toBe('See “[Wading](entry:test:rule:wading).”');
  });

  it('takes the chapter over a rule of the same name where the aliases say so', () => {
    const context = { section: 'terms' };
    expect(linker('de').link('Siehe „Kniffe“.', context).markdown).toBe('Siehe „[Kniffe](entry:test:rule:trick)“.');
    const chosen = linker('de', { chapters: { Kniffe: 'the chapter is meant' } });
    expect(chosen.link('Siehe „Kniffe“.', context).markdown).toBe('Siehe „[Kniffe](section:trick-list)“.');
    expect(chosen.unusedAliases()).toEqual([]);
  });

  it('collects what it cannot resolve, unless it stays plain on purpose', () => {
    const plain = linker('en', { plain: { 'Known Shapes': '"below"' } });
    const result = plain.link('See “Nowhere” and “Known Shapes” below.', { section: 'getting-started' });
    expect(result.unresolved).toEqual(['Nowhere']);
    expect(result.markdown).toBe('See “Nowhere” and “Known Shapes” below.');
    expect(plain.unusedAliases()).toEqual([]);
  });

  it('ignores a quote that is no reference', () => {
    const result = linker('en').link('A thing you can see says “Tricks”.', { section: 'getting-started' });
    expect(result).toEqual({ markdown: 'A thing you can see says “Tricks”.', links: [], unresolved: [] });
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
    expect(inflected.link('Die *Seltsamen Lampe*', { section: 'getting-started' }).markdown).toBe(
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
