# Read the rules as a book

A player reads the free rules chapter by chapter, in English or German, and follows links to spells, monsters, items and other sections.

## Sub-features

- `book-contents` lists the chapters and their sections in the language of the reader.
- `book-section` shows the text of a section.
- `book-entries` shows the entries of the compendium inside the chapters.
- `book-properties` explains every weapon property, as entries of the compendium.
- `book-links` lead to an entry or to another section.

## How to get to it (user POV)

- The shelf, then `SRD 5.2.1`, then a chapter.
- A link in the text opens the entry or the section.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Contents.** The reader finds the same section in both languages.

```steps
contents
answer "Playing the Game" "Damage and Healing" "Classes" "Animals"
locale de
contents
answer "Schaden und Heilung" "Tiere"
lacks "Damage and Healing"
locale en
```

- **Text and links.** A spell in the text leads to the spell, a title after "see" to its section.

```steps
read playing-the-game/damage-and-healing
answer "Hit Points" "Critical Hits" "Damage Types"
passage "If you have half your Hit Points or fewer, you’re Bloodied"
follow "Fireball"
answer "Fireball" "8d6 Fire damage"
follow "Equipment"
answer "Coins"
```

- **An entry inside a chapter.** The dire wolf stands among the animals with its stat block, in both languages.

```steps
read animals/animals
answer "## Dire Wolf"
passage "**HP** 22 (3d10 + 6)"
follow "Prone"
answer "Prone"
locale de
read animals/animals
answer "## Schreckenswolf"
passage /TP\*\* 22\s\(3W10\+6\)/
locale en
```

- **Weapon properties.** Each is an entry, and the chapter on equipment shows its text under its heading.

```steps
read equipment/weapons
passage "you can make one extra attack as a Bonus Action"
passage "beyond normal range, you have Disadvantage"
passage "A Reach weapon adds 5 feet to your reach"
passage "A Two-Handed weapon requires two hands"
passage "only if you have ammunition to fire from it"
passage "your choice of your Strength or Dexterity modifier"
passage "Disadvantage on attack rolls with a Heavy weapon"
passage "only one piece of ammunition from a Loading weapon"
passage "you can throw the weapon to make a ranged attack"
passage "A Versatile weapon can be used with one or two hands"
locale de
read equipment/weapons
passage "Bei Waffen mit der Eigenschaft Weitreichend"
passage /Zweihändig müssen mit\s+zwei Händen geführt werden/
locale en
```

## Gotchas

- `follow` opens the section that a link leads to. Use `read` to go back.
- Section ids are the same in both languages, titles are not.
- German text has non-breaking spaces, for example between hit points and dice. Match them with `\s` in a regular expression.
- The driver shows the text as Markdown. How the app renders it is not driven.
- Not driven: every other section. `npm run check:srd` compares the whole book with both PDFs, and `npm run build` stops at a link that leads nowhere.
