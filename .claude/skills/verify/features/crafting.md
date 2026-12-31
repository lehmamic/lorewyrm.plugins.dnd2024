# Craft items

A player asks for an entry of the compendium what it takes to craft it, and sees what the character meets and what is missing.

## Sub-features

- `crafting-plain` has half the price, one day per 10 GP, and proficiency with a tool that is at hand.
- `crafting-bundles` makes ammunition in the number that the table sells.
- `crafting-healing` brews a Potion of Healing with the Herbalism Kit.
- `crafting-scrolls` scribes a Spell Scroll with Arcana or Calligrapher’s Supplies, and a prepared spell of its level.
- `crafting-magic` goes by rarity, with Arcana, the tool of the category, and the spells that the item casts. Without a fixed kind of armor or weapon it names every tool that can fit.
- `crafting-base` adds the price of the nonmagical item, and halves the terms of consumables.
- `crafting-incorporated` adds the price of the tool or weapon that an item is, such as a horn or a staff.
- `crafting-restricted` asks first whether the character is one of those who can craft an item with `craftedBy`. No journey drives it, see Gotchas.
- `crafting-none` has no recipe where the SRD has no terms.
- `crafting-german` names all of it in German.

## How to get to it (user POV)

- The sheet of a finished character, crafting in the inventory. The app asks for the item.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Mundane items.** Plate Armor sells for 1,500 GP: 1,500 / 2 = 750 GP and 1,500 / 10 = 150 days. A Heavy Crossbow sells for 50 GP: 25 GP and 5 days. A
  helper halves 150 days to 75, and 5 days end on day 3.

```steps
load migrations/fixtures/1.50.0/fighter-level-1.json
craft "Plate Armor" "Heavy Crossbow"
answer "Plate Armor: 750 GP, 150 days, gives 1" "[missing: Proficiency with Smith’s Tools]" "[missing: Smith’s Tools in the inventory]" "at most 1, then 75 days"
answer "Heavy Crossbow: 25 GP, 5 days, gives 1" "[missing: Proficiency with Woodcarver’s Tools]" "at most 1, then 3 days"
add "Smith’s Tools"
craft "Plate Armor"
answer "[missing: Proficiency with Smith’s Tools]" "[met: Smith’s Tools in the inventory]"
craft "magic-item:flame-tongue" "magic-item:spell-scroll-level-2"
answer "Leatherworker’s Tools, Smith’s Tools, or Woodcarver’s Tools, depending on the kind of item" "Proficiency in Arcana or with Calligrapher’s Supplies"
```

- **Proficiency.** A Human picks Smith’s Tools with the feat Skilled. The tool itself is still missing.

```steps
create
goto class
select "Monk"
goto species
select "Human"
goto species
choose "Versatile" "Skilled"
goto species
choose "Skills or Tools" "Smith’s Tools" "Herbalism Kit" "Lute"
craft "Plate Armor"
answer "[met: Proficiency with Smith’s Tools]" "[missing: Smith’s Tools in the inventory]"
```

- **Bundles, the Potion of Healing and a tool that is not listed.** 20 Arrows sell for 1 GP, so 5 SP. 10 Firearm Bullets sell for 3 GP, so 15 SP. No tool lists
  Holy Water.

```steps
load migrations/fixtures/1.50.0/fighter-level-1.json
craft "item:arrow" "item:bullet" "item:potion-of-healing" "item:holy-water"
answer "Arrow: 5 SP, 1 days, gives 20" "Bullet: 15 SP, 1 days, gives 10" "20 pieces (Sling) cost 2 CP"
answer "Potion of Healing: 25 GP, 1 days, gives 1" "[missing: Proficiency with Herbalism Kit]" "a tool that the GM determines"
```

- **Scrolls.** The Wizard has Arcana, Clairvoyance prepared, and Darkvision only in the spellbook. Darkness comes from the species.

```steps
load migrations/fixtures/1.50.0/wizard-level-5.json
craft "magic-item:spell-scroll-level-2" "magic-item:spell-scroll-level-3" "magic-item:spell-scroll-level-4" "magic-item:spell-scroll-level-9"
answer "100 GP, 3 days" "[met: A prepared level 2 spell: Darkness]" "150 GP, 5 days" "[met: A prepared level 3 spell: Clairvoyance]"
answer "1000 GP, 10 days" "[missing: A prepared level 4 spell]" "50000 GP, 120 days" "[missing: A prepared level 9 spell]"
```

- **Magic items.** Rare is 2,000 GP and 50 days, very rare 20,000 GP and 125 days. +1 Plate Armor adds the 1,500 GP of the armor. A Staff of Fire
  is also a Quarterstaff: 20,000 GP + 2 SP = 200,002 SP. A Potion of Climbing is a common consumable: 50 / 2 = 25 GP and 5 / 2 = 2 days, rounded down. Ten +1 Arrows are uncommon and consumed: 200 / 2 = 100 GP plus 5 SP for ten arrows.

```steps
craft "magic-item:plate-1" "magic-item:staff-of-fire" "magic-item:potion-of-climbing" "magic-item:arrow-1"
answer "3500 GP, 50 days" "[met: Proficiency in Arcana]" "you pay 2,000 GP here" "200002 SP, 125 days" "The cost includes 2 SP for Quarterstaff"
answer "[met: Burning Hands prepared]" "[missing: Fireball prepared]" "[missing: Wall of Fire prepared]" "25 GP, 2 days" "1005 SP, 5 days, gives 10"
```

- **The item itself.** A Candle of Invocation is very rare and consumed: 20,000 / 2 = 10,000 GP and 125 / 2 = 62 days, plus 1 CP for the Candle. The Herbalism Kit
  makes candles. A Horn of Blasting adds 3 GP for the Horn to 2,000 GP, a Staff of Striking 2 SP for the Quarterstaff to 20,000 GP.

```steps
craft "magic-item:candle-of-invocation" "magic-item:horn-of-blasting" "magic-item:staff-of-striking"
answer "1000001 CP, 62 days" "Herbalism Kit" "Gate prepared" "2003 GP, 50 days" "200002 SP, 125 days"
```

- **No recipe.** The Spellbook has no price in the SRD, the Dragon Orb is an Artifact, and the collective entry has no rarity of its own.

```steps
craft "item:spellbook" "magic-item:orb-of-dragonkind" "magic-item:weapon-1-2-or-3"
answer "Spellbook: nobody can craft it" "Dragon Orb: nobody can craft it" "Weapon, +1, +2, or +3: nobody can craft it"
```

- **German.**

```steps
locale de
craft "magic-item:wand-of-fireballs"
answer "Übung in Arkane Kunde" "Übung im Umgang mit Holzschnitzwerkzeug" "Feuerball vorbereitet" "Der SL"
locale en
```

## Gotchas

- The driver prints what the plugin answers. Paying, counting the days and putting the item into the inventory are the part of the app. For pictures, open
  `npx lorewyrm plugin preview . --character <file> --no-open` with Playwright.
- No SRD item has `craftedBy`. `src/crafting.test.ts` covers it with an invented item. To drive it, use a content pack with an invented item outside the
  repository and the step `pack`.
- The words around the numbers, such as "days", are those of the driver and stay English.
