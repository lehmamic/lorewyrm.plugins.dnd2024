# Random tables

A game master rolls a table of the rules in the compendium, from the book reader or for an encounter.

## Sub-features

- `tables-rows` shows the die of a table and what each total gives, also entries of the pack.
- `tables-owner` leads from an item or a spell to its tables and back.
- `tables-book` leads from the die in the head of a table in the book to its entry.

## How to get to it (user POV)

- The compendium, then a random table, then Roll. In the book reader, a table whose text links its entry offers Roll.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Rows and totals.** A Gray Bag of Tricks has eight creatures. The Robe of Useful Items gives 4 Potions of Healing on 60 to 68.

```steps
rows "Gray Bag of Tricks: Creature"
answer "1d8" "1: Weasel [dnd-2024:monster:weasel]" "8: Giant Elk"
rolled "Robe of Useful Items: Patch" 68
answer "60–68: 4 × Potion of Healing"
rolled "Trinkets" 100
answer "100: A metal urn"
```

- **The item and the spell.**

```steps
relations "Teleportation Outcome: Very familiar"
answer "Category: Effect" "Spell: Teleport"
relations "Bag of Tricks"
answer "Random Tables (3): "
```

- **The die in the book, in German.**

```steps
locale de
read character-creation/trinkets
follow "1W100"
answer "Requisiten"
rolled "Gesinnung intelligenter magischer Gegenstände" 97
answer "97–100: Chaotisch böse"
locale en
```

## Gotchas

- The driver reads the rows with the plugin API. The Roll button of the app and the loot that it fills are not driven.
- `follow` opens a link only when its text leads to one place in the section.
