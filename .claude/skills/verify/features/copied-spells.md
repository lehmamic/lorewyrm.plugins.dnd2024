# Copied spells

A player writes a found Wizard spell into the spellbook of a finished wizard, without the game master. The spell is then like any other spell of the book: it can be prepared, and a level-up does not ask for it again.

## Sub-features

- `copied-write` lets the player add every Wizard spell of level 1 or higher, no cantrip.
- `copied-prepare` offers the spell at the prepared spells of a spell level that the wizard can prepare.
- `copied-level-up` locks the spell at the new spellbook picks and keeps it in the book.
- `copied-erase` removes the spell, and a pick that used it is reported.
- `copied-no-book` changes nothing for a character without a spellbook.

## How to get to it (user POV)

- On the sheet of a finished character, the player adds the entry "Spell in the spellbook" and removes their own.
- The game master can do the same.
- `Change choices` after a rest, step `Spells`, to prepare the spell.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A wizard of level 5 writes Fireball and prepares it after a long rest.** The player cannot add a cantrip or a language.

```steps
load migrations/fixtures/1.65.0/wizard-level-5.json
cannot-write "Fire Bolt"
cannot-write "Celestial"
gone "Fireball"
write "Fireball"
see "Fireball"
change-choices
goto spells
offers "class:wizard#prepared-spells-5" "Fireball"
locked "class:wizard#spellbook-5" "Fireball" "You already have this spell: Class Wizard."
choose "class:wizard#prepared-spells-5" "Fireball" "Clairvoyance"
clean
finish
see "Fireball"
shot fireball spells
```

- **Level 6.** Both new picks are asked, and Fireball is none of them.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto spells
answer "count: 2"
locked "class:wizard#spellbook-6" "Fireball" "You already have this spell: Class Wizard."
refuses "class:wizard#spellbook-6" "Fireball" "Counterspell"
choose "class:wizard#spellbook-6" "Fly" "Counterspell"
choose "class:wizard#prepared-spells-6" "Fly"
clean
finish
see "Fireball" "Fly" "Counterspell"
```

- **Erased while it is prepared.** The step names the pick, and another spell repairs it.

```steps
erase "Fireball"
change-choices
goto spells
issue not-allowed
choose "class:wizard#prepared-spells-5" "Charm Person" "Clairvoyance"
clean
finish
gone "Fireball"
```

- **A fighter has no spellbook.** The entry gives no spell to prepare, and a spell of the game master stays with the game master.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Perception" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
value resources.hitPoints.max 13
write "Fireball"
value resources.hitPoints.max 13
change-choices
hidden spells
finish
give "Fly"
```

## Gotchas

- `erase` removes only what `write` added. `take` is the game master and removes both.
- Not driven: the buttons of the app that add and remove an entry, and the permission of the server for the player.
