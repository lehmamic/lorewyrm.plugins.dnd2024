# Known spells

Each spell choice, also that of a feat, shows the spells the character already has and that this choice could offer, with where each comes from. A granted spell on the class list is shown there, locked.

## Sub-features

- `known-list` lists granted spells and earlier picks with their origin, once per list, at the choice that could offer them: cantrips at cantrips, spells of a level at prepared spells.
- `known-ability` names the spellcasting ability at the first choice of a spell list.
- `known-later` leaves out a spell until the level that gives it.
- `known-spellbook` lists the spellbook of a Wizard at new spells of the book, not at cantrips.
- `known-locked` shows a granted spell on the class list as locked and refuses it.
- `known-allowed` keeps a spell open where another source may teach it again.
- `known-gains` shows the granted spells of a character without a spell choice.

## How to get to it (user POV)

- `My characters`, `Create character`, a species or class that gives spells, then the step `Spells` and the review.
- `Level up` on the sheet: `Features` lists a new spell, `Spells` lists what the character has.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A Tiefling Sorcerer.** The abyssal legacy gives Poison Spray now, Ray of Sickness at level 3 and Hold Person at level 5. Thaumaturgy comes with every Tiefling, but is not on the list of the Sorcerer.

```steps
create
goto class
select "Sorcerer"
goto background
select "Soldier"
goto species
select "Tiefling"
goto spells
lacks "known: "
goto species
choose "Size" "Medium"
choose "Fiendish Legacy" "Abyssal"
goto spells
choose "species:tiefling#spellcasting-ability" "Charisma"
goto spells
answer "known: Poison Spray (Species Tiefling)"
lacks "known: Thaumaturgy" "known: Ray of Sickness" "known: Hold Person"
answer "count: 4" "count: 2"
answer "Charisma is your spellcasting ability for these spells."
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
answer "known: Gift versprühen (Spezies Tiefling)" "Du hast diesen Zauber schon: Spezies Tiefling."
locale en
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=13 con=14 int=10 wis=12 cha=15
assign "Ability Scores" con=2 dex=1
goto class
choose "Skills" "Arcana" "Persuasion"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:sorcerer#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
```

- **Level up to 3.** The new prepared spells know only the picks of level 1. The cantrips of level 1 are offered again for a swap, with Poison Spray still locked. Ray of Sickness is known from level 3.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Metamagic" "Careful Spell" "Distant Spell"
goto spells
answer "known: Magic Missile (Class Sorcerer)" "known: Shield (Class Sorcerer)"
lacks "known: Fire Bolt" "known: Ray of Sickness"
answer "Cantrips (earlier pick, level 1)" "Prepared Spells (earlier pick, level 1)" "you can replace one pick with a new one"
knows "class:sorcerer#prepared-spells-2" "Magic Missile (Class Sorcerer)" "Shield (Class Sorcerer)"
knows "class:sorcerer#cantrips-1" "Poison Spray (Species Tiefling)"
locked "class:sorcerer#cantrips-1" "Poison Spray" "You already have this spell: Species Tiefling."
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
answer "known: Ray of Sickness (Species Tiefling)" "known: Chromatic Orb (Subclass Draconic Sorcery)" "known: Sleep (Class Sorcerer)"
lacks "known: Hold Person"
knows "class:sorcerer#cantrips-1" "Poison Spray (Species Tiefling)"
locked "class:sorcerer#cantrips-1" "Poison Spray" "You already have this spell: Species Tiefling."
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
goto spells
answer "known: Poison Spray (Species Tiefling)"
unlocked "feat:magic-initiate-wizard#cantrips" "Poison Spray"
choose "feat:magic-initiate-wizard#cantrips" "Poison Spray" "Light"
```

- **A Druid and a Warlock.** The Druid always has Speak with Animals, a level 1 spell, so it is known at the prepared spells. The Warlock gets Contact Other Plane at level 9, so it is not known at level 1.

```steps
create
goto class
select "Druid"
goto spells
knows "Cantrips"
knows "Prepared Spells" "Speak with Animals (Class Druid)"
locked "Prepared Spells" "Speak with Animals" "You already have this spell: Class Druid."
create
goto class
select "Warlock"
goto spells
knows "Cantrips"
knows "Prepared Spells"
```

- **A Wizard with the Sage.** The spells of the book stand at the level 1 spell of Magic Initiate, not at its cantrips.

```steps
create
goto class
select "Wizard"
goto background
select "Sage"
goto spells
choose "class:wizard#cantrips-1" "Light" "Mage Hand" "Fire Bolt"
choose "Spellbook" "Shield" "Sleep" "Magic Missile" "Alarm" "Identify" "Mage Armor"
choose "Prepared Spells" "Shield" "Sleep" "Magic Missile" "Mage Armor"
goto background
goto spells
knows "feat:magic-initiate-wizard#cantrips" "Light (Class Wizard)" "Mage Hand (Class Wizard)" "Fire Bolt (Class Wizard)"
knows "feat:magic-initiate-wizard#level-1-spell" "Shield (Class Wizard)" "Sleep (Class Wizard)" "Magic Missile (Class Wizard)" "Alarm (Class Wizard)" "Identify (Class Wizard)" "Mage Armor (Class Wizard)"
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
knows "species:tiefling#spellcasting-ability" "Thaumaturgy (Species Tiefling)" "Poison Spray (Species Tiefling)"
create 3
goto class
select "Fighter"
goto species
select "Tiefling"
choose "Fiendish Legacy" "Abyssal"
goto spells
knows "species:tiefling#spellcasting-ability" "Thaumaturgy (Species Tiefling)" "Poison Spray (Species Tiefling)" "Ray of Sickness (Species Tiefling)"
```

## Gotchas

- The review of the app reads the same known list and gains. The driver has no review page.
- The level-up of a Fighter is covered by `src/known-spells.test.ts`.
- Not driven: levels above 3 and `change-choices`. `src/known-spells.test.ts` checks every class at every level in `create` and `level-up`.
