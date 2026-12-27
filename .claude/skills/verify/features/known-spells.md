# Known spells

The step `Spells`, and the spell choice of a feat, first show the spells the character already has, with where each comes from and the level of those that come later. A granted spell on the class list is shown there, locked.

## Sub-features

- `known-list` lists granted spells and earlier picks with their origin, once, above the first spell choice.
- `known-later` names the level of a spell that comes later.
- `known-locked` shows a granted spell on the class list as locked and refuses it.
- `known-allowed` keeps a spell open where another source may teach it again.
- `known-gains` shows the granted spells of a character without a spell choice.

## How to get to it (user POV)

- `My characters`, `Create character`, a species or class that gives spells, then the step `Spells` and the review.
- `Level up` on the sheet: `Features` lists a new spell, `Spells` lists what the character has.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A Tiefling Sorcerer.** The abyssal legacy gives Poison Spray now, Ray of Sickness at level 3 and Hold Person at level 5. Thaumaturgy comes with every Tiefling.

```steps
create
goto class
select "Sorcerer"
goto background
select "Soldier"
assign "Ability Scores" con=2 dex=1
goto species
select "Tiefling"
goto spells
answer "known: Thaumaturgy (Species Tiefling)"
lacks "known: Poison Spray" "from level"
goto species
choose "Size" "Medium"
choose "Fiendish Legacy" "Abyssal"
choose "species:tiefling#spellcasting-ability" "Charisma"
goto spells
answer "known: Poison Spray (Species Tiefling)" "known: Thaumaturgy (Species Tiefling)" "known: Ray of Sickness (Species Tiefling, from level 3)" "known: Hold Person (Species Tiefling, from level 5)"
answer "count: 4" "count: 2"
locked "Cantrips" "Poison Spray" "You already have this spell: Species Tiefling."
unlocked "Prepared Spells" "Magic Missile"
refuses "Cantrips" "Poison Spray"
send "Cantrips" "Poison Spray" "Light" "Mage Hand" "Prestidigitation"
issue not-allowed
choose "Cantrips" "Fire Bolt" "Light" "Mage Hand" "Prestidigitation"
choose "Prepared Spells" "Magic Missile" "Shield"
clean
locale de
goto spells
answer "known: Gift versprühen (Spezies Tiefling)" "known: Strahl der Übelkeit (Spezies Tiefling, ab Stufe 3)" "Du hast diesen Zauber schon: Spezies Tiefling."
locale en
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=13 con=14 int=10 wis=12 cha=15
goto skills
choose "Skills" "Arcana" "Persuasion"
choose "Gaming Set" "Dice"
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:sorcerer#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
finish
```

- **Level up to 3.** Earlier picks are known with the class, and Ray of Sickness has no level any more.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Metamagic" "Careful Spell" "Distant Spell"
goto spells
answer "known: Fire Bolt (Class Sorcerer)" "known: Magic Missile (Class Sorcerer)" "known: Poison Spray (Species Tiefling)"
choose "Prepared Spells" "Sleep" "Burning Hands"
clean
finish
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
gains "Ray of Sickness"
choose "Sorcerer Subclass" "Draconic Sorcery"
goto spells
answer "known: Ray of Sickness (Species Tiefling)" "known: Hold Person (Species Tiefling, from level 5)" "known: Chromatic Orb (Subclass Draconic Sorcery)" "known: Sleep (Class Sorcerer)"
choose "Prepared Spells" "Misty Step" "Scorching Ray"
clean
finish
see "Ray of Sickness" "Poison Spray"
shot level-3 spells
surface tiefling spells features
```

- **A feat may teach the same cantrip.** The Sage brings Magic Initiate (Wizard) for the same Tiefling.

```steps
create
goto class
select "Fighter"
goto background
select "Sage"
goto species
select "Tiefling"
choose "Fiendish Legacy" "Abyssal"
goto background
answer "known: Poison Spray (Species Tiefling)"
unlocked "feat:magic-initiate-wizard#cantrips" "Poison Spray"
choose "feat:magic-initiate-wizard#cantrips" "Poison Spray" "Light"
```

- **Without a spell choice.** A Tiefling Fighter still sees its cantrips, also as a Fighter at level 3. A Dwarf has no step.

```steps
create
goto class
select "Fighter"
goto species
select "Dwarf"
hidden spells
select "Tiefling"
choose "Fiendish Legacy" "Abyssal"
goto spells
gains "Poison Spray" "Thaumaturgy"
create 3
goto class
select "Fighter"
goto species
select "Tiefling"
choose "Fiendish Legacy" "Abyssal"
goto spells
gains "Poison Spray" "Ray of Sickness"
```

## Gotchas

- The review of the app reads the same known list and gains. The driver has no review page.
- The level-up of a Fighter is covered by `src/known-spells.test.ts`.
- Not driven: levels above 3, a Wizard with the spellbook, and `change-choices`.
