# Create a character in the app

A player builds a character in the steps of the app, levels it up and changes a choice after a rest. Each journey ends with `surface`, which plays the
same in the workflow surface of the app, takes pictures and checks that the app and the script host end with the same character.

## Sub-features

- `app-create` picks cards, options, numbers and dice in the steps of the app, up to the sheet.
- `app-locked` shows an option as locked with its reason.
- `app-level-up` takes the next level from the button of the sheet.
- `app-change` changes a choice after a rest in its dialog.

## How to get to it (user POV)

- `My characters`, `Create character`.
- `Level up` on the sheet.
- `Long rest` or `Short rest` on the sheet, then `Change` and the name of what may change.

## Driving it with verify.mjs

Preconditions: launched, Chrome or Chromium for the surface.

- **A dwarf druid as Magician with the background Sage.** Standard array. Wisdom is 15 + 2, Constitution 13 + 1. Hit points are 8 + 2 + 1 for the
  dwarf. Armor class is leather 11 + 2 for Dexterity 14 + 2 for the shield. Save DC is 8 + 2 + 3, attack 2 + 3. Arcana and Nature are 1 for
  Intelligence 12 + 2 + 3 for Wisdom as Magician.

```steps
create
goto class
select "Druid"
choose "Primal Order" "Magician"
goto background
select "Sage"
goto background
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mage Hand"
choose "feat:magic-initiate-wizard#level-1-spell" "Shield"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=15 cha=10
assign "Ability Scores" wis=2 con=1
goto class
choose "Skills" "Nature" "Perception"
goto species
locked "Languages" "Abyssal"
choose "Languages" "Elvish" "Giant"
goto equipment
choose "class:druid#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto spells
locked "Prepared Spells" "Speak with Animals" "You already have this spell"
choose "class:druid#cantrips-1" "Guidance" "Shillelagh"
choose "Magician Cantrip" "Produce Flame"
choose "Prepared Spells" "Cure Wounds" "Entangle" "Faerie Fire" "Goodberry"
clean
goto details
choose "Alignment" "Neutral"
finish
value values.wis 17
value values.con 14
value values.armorClass 15
value values.spellSaveDc 13
value values.spellAttack 5
value values.skill.arcana 6
value values.skill.nature 6
value resources.hitPoints.max 11
value resources.spellSlots.level1.max 2
see "Shillelagh" "Produce Flame" "Goodberry" "Shield"
pencils
answer "Cantrips (druid-cantrips) under Spellcasting: Guidance, Shillelagh, Produce Flame [level-up 1 new]"
```

- **Level 2 and a long rest.** 11 + 5 + 2 + 1 hit points and a third slot of level 1. After the rest a prepared spell is swapped, after the next rest another one. The one of level 2 stays.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Known Forms" "Cat" "Frog" "Riding Horse" "Wolf"
goto spells
choose "Prepared Spells" "Thunderwave"
finish
value resources.hitPoints.max 19
value resources.spellSlots.level1.max 3
change "class:druid#prepared-spells-1" "Cure Wounds" "Healing Word" "Faerie Fire" "Goodberry"
see "Healing Word" "Thunderwave"
gone "Entangle"
change "class:druid#prepared-spells-1" "Cure Wounds" "Healing Word" "Faerie Fire" "Entangle"
gone "Goodberry"
surface druid class spells change
```

- **A warlock with Pact of the Tome.** Point buy: 0 + 7 + 7 + 2 + 2 + 9 = 27 points, and Strength 15 would cost 36. Charisma is 15 + 2 and Wisdom 10 + 1.
  Save DC is 8 + 2 + 3, attack 2 + 3, Deception 3 + 2. Hit points are 8 + 2, armor class is leather 11 + 2. The book is conjured anew after a short rest,
  with another cantrip.

```steps
create
goto class
select "Warlock"
choose "Eldritch Invocations" "Pact of the Tome"
goto background
select "Acolyte"
goto background
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Thaumaturgy"
choose "feat:magic-initiate-cleric#level-1-spell" "Bless"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Charisma"
goto species
select "Orc"
goto abilities
choose "Method" "Point buy"
assign "Point buy" str=15 dex=14 con=14 int=10 wis=10 cha=15
issue points-mismatch
assign "Point buy" str=8 dex=14 con=14 int=10 wis=10 cha=15
assign "Ability Scores" cha=2 wis=1
clean
goto class
withholds "Skills" "Religion"
choose "Skills" "Arcana" "Deception"
goto species
locked "Languages" "Infernal"
choose "Languages" "Elvish" "Goblin"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Prestidigitation"
choose "Prepared Spells" "Hex" "Charm Person"
locked "feature:warlock-pact-of-the-tome#tome-cantrips" "Eldritch Blast" "You already know this cantrip."
locked "feature:warlock-pact-of-the-tome#tome-cantrips" "Prestidigitation" "You already know this cantrip."
refuses "feature:warlock-pact-of-the-tome#tome-cantrips" "Eldritch Blast"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Mage Hand" "Druidcraft"
choose "Rituals" "Detect Magic" "Find Familiar"
clean
goto details
choose "Alignment" "Neutral"
finish
value values.cha 17
value values.wis 11
value values.armorClass 13
value values.spellSaveDc 13
value values.spellAttack 5
value values.skill.deception 5
value resources.hitPoints.max 10
value resources.pactSlots.max 1
see "Hex" "Druidcraft" "Find Familiar"
change "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Mage Hand" "Light"
see "Light"
gone "Druidcraft"
surface warlock class spells change
```

- **A halfling rogue with a rare language.** Rolled scores. Dexterity is 16 + 2, Constitution 14 + 1. Hit points are 8 + 2, armor class is 11 + 4.
  Stealth is 4 + 2 × 2 with Expertise, Perception 1 + 2 × 2. Thieves' Cant gives one language of any table, so one rare language is open and the second
  one is locked.

```steps
create
goto class
select "Rogue"
choose "Weapon Mastery" "Dagger" "Shortbow"
goto background
select "Criminal"
goto species
select "Halfling"
goto abilities
choose "Method" "Roll"
dice "Rolled scores" 16 14 13 12 10 8
assign "Rolled scores" str=8 dex=16 con=14 int=12 wis=13 cha=10
assign "Ability Scores" dex=2 con=1
clean
goto class
withholds "Skills" "Stealth" "Sleight of Hand"
choose "Skills" "Acrobatics" "Deception" "Investigation" "Perception"
choose "Expertise" "Stealth" "Perception"
goto species
choose "Languages" "Dwarvish" "Giant"
choose "feature:rogue-thieves-cant#language" "Abyssal"
locked "Languages" "Infernal"
clean
goto equipment
choose "class:rogue#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
value values.dex 18
value values.con 15
value values.armorClass 15
value values.skill.stealth 8
value values.skill.perception 5
value resources.hitPoints.max 10
see "Abyssal" "Dwarvish" "Giant"
surface rogue abilities species
```

- **With a book, only on your machine.** `journey` cannot play this, because the repository holds no book. When a change touches subclasses, backgrounds, tools
  or how a content pack is read, drive one character with a subclass and a background with a tool of choice, both of the book. Take the names from
  the output of `goto`, change one choice after a rest, and look at the pictures. In the report write "a subclass of the book", never its name.

```sh
$V do book 'pack "/path/to/the/book"' create 'goto class' 'select "…"' 'goto background' 'select "…"' 'choose "…" "<tool>"' …
$V do book finish level-up … level-up 'goto features' 'choose "… Subclass" "…"' finish 'change "…" "…"' 'surface book background features change'
```

## Gotchas

- `surface` creates at level 1 with the default rule options, see the skill.
- A choice with the same name twice on a step is told apart by its owner, `from "Fighter"` in the flow.
- The pictures of `change` show the dialog at the height of a window. A long list goes on below its edge, so read the picks in the flow or on the sheet.
- The journey here does not drive a subclass, a feat at a level-up and `Change choices`. [Level up](level-up.md) and [Choices of feats](feat-choices.md) play the first
  two in the surface.
