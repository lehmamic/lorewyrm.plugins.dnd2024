# Levels in several classes

At each level-up, a player says which class gains the level: the one they have, or a new one that their scores allow. What a class gives follows the level in this class, and the rest follows the level of the character.

## Sub-features

- `class-levels-step` goes on with the only class without a pick, asks when there are several, and suggests the last one.
- `class-levels-cards` groups the classes into own and new ones, and says which one is preselected.
- `class-levels-locks` locks a new class with the reason when a score of the new class or of one that the character has is below 13.
- `class-levels-switch` drops what was chosen for a class when the open level-up goes to another one, also a roll of another die.
- `class-levels-change` shows the choices of all classes in `Change choices`, each with the name of its class, and keeps the first class.
- `class-levels-scores` reports in `Change choices` when the scores no longer allow the classes.
- `class-levels-features` gives the features, choices, and uses of each class only up to its own level.
- `class-levels-swaps` lets a level replace earlier picks only of its own class.
- `class-levels-hit-points` adds the die of the class of each level, and the full die only at level 1 of the character.
- `class-levels-hit-dice` counts dice of the same kind together and lists the other kinds beside them.
- `class-levels-proficiencies` gives saving throws only of the first class, and of a later one only what it lists for this case.
- `class-levels-sheet` names each class with its level, in the head and at its group of features.

## How to get to it (user POV)

- `Level up` on the sheet of a finished character, step `Class`.
- `Change choices` on the sheet, step `Class`.
- The sheet of a finished character, in the head and in the tab `Features & Traits`.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 fighter with Strength 15, Constitution, Wisdom, and Charisma 14, and Intelligence 8.

- **A fighter of level 1.** Hit points 13 are 10 + 2 for Constitution + 1 for the dwarf.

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
choose "Method" "Point buy"
assign "Point buy" str=13 dex=11 con=13 int=8 wis=14 cha=14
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
value resources.hitDice.max 1
```

- **Level 2 as a Cleric.** 13 + 5 of a d8 + 2 + 1. The saving throws stay those of the fighter: Wisdom 14 gives only +2, Strength 15 gives 2 + 2.

```steps
level-up
goto class
answer "Fighter is preselected and rises to level 2." "Your classes: Fighter" /New classes: [^\n]*Cleric/
clean
locked "Class" "Wizard" "Wizard: Needs Intelligence 13 or higher."
unlocked "Class" "Fighter" "Cleric" "Paladin"
choose "Class" "Cleric"
goto hit-points
offers "Hit Points" "Average (5)" "Roll (1d8)"
choose "Hit Points" "Average (5)"
goto features
gains "Divine Order"
choose "Divine Order (Cleric)" "Protector"
goto spells
choose "Cantrips (Cleric)" "Guidance" "Light" "Sacred Flame"
choose "Prepared Spells (Cleric)" "Bless" "Cure Wounds" "Guiding Bolt" "Shield of Faith"
finish
value resources.hitPoints.max 21
value values.save.wis 2
value values.save.str 4
value resources.hitDice.d10.max 1
value resources.hitDice.d8.max 1
see "Fighter 1 / Cleric 1" "Hit Dice (d10) 1/1" "Hit Dice (d8) 1/1"
gone "Action Surge" "Channel Divinity"
features
answer "### Class: Fighter (Level 1)" "### Class: Cleric (Level 1)"
```

- **Level 3 as a Fighter again.** With two classes the step asks which one rises and suggests the last one. 21 + 6 + 2 + 1. Action Surge is a feature of level 2 of the fighter, Channel Divinity one of the cleric.

```steps
level-up
goto class
issue missing "Class: choose which class gains the level."
suggest "Class"
clean
choose "Class" "Fighter"
goto hit-points
choose "Hit Points" "Average (6)"
goto features
gains "Action Surge"
finish
value resources.hitPoints.max 30
value resources.hitDice.d10.max 2
see "Fighter 2 / Cleric 1" "Action Surge"
gone "Channel Divinity"
shot several-classes features
```

- **The first class stays, and the choices of all classes are open.** No other card, with the reason. Both classes have choices of the same name.

```steps
change-choices
goto class
only-card "Fighter" "You can no longer change your first class, because you chose a class for a later level."
offers "Skills (Fighter)" "Perception"
offers "Divine Order (Cleric)" "Thaumaturge"
goto spells
offers "Prepared Spells (Cleric)" "Bless"
finish
```

- **The scores have to allow the classes.** The Cleric needs Wisdom 13. With 12, the step `Abilities` reports it.

```steps
change-choices
goto abilities
assign "Point buy" str=13 dex=11 con=14 int=8 wis=12 cha=14
issue prerequisite-unmet
assign "Point buy" str=13 dex=11 con=13 int=8 wis=13 cha=14
clean
assign "Point buy" str=13 dex=11 con=13 int=8 wis=14 cha=14
clean
finish
```

- **A level-up that goes to another class.** The Weapon Mastery of the Barbarian and the roll of a d12 are gone after the switch. The d10 is
  the die of the first class.

```steps
level-up
goto class
unlocked "Class" "Barbarian" "Paladin"
choose "Class" "Barbarian"
goto hit-points
choose "Hit Points" "Roll (1d12)"
dice "Hit die" 9
goto features
choose "Weapon Mastery (Barbarian)" "Javelin" "Longsword"
clean
goto class
choose "Class" "Paladin"
goto hit-points
issue missing
goto features
issue missing
```

- **Level 4 as a Paladin.** 30 + 6 + 2 + 1. Its d10 joins those of the fighter. A Paladin of level 1 has 5 points for Lay On Hands.

```steps
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Paladin)" "Javelin" "Longsword"
goto spells
choose "Prepared Spells (Paladin)" "Heroism" "Searing Smite"
finish
value resources.hitPoints.max 39
value resources.hitDice.d10.max 3
value resources.layOnHands.max 5
see "Fighter 2 / Cleric 1 / Paladin 1" "Hit Dice (d10) 3/3" "Hit Dice (d8) 1/1"
shot three-classes features
surface three-classes class
```

- **Another class after picks of the only one.** The class step has no pick yet, so the picks are of the Sorcerer. They are gone after the switch.

```steps
create
goto class
select "Sorcerer"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=12 con=14 int=13 wis=10 cha=15
assign "Ability Scores" con=2 dex=1
goto class
choose "Skills" "Deception" "Insight"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Elvish" "Giant"
goto spells
choose "Cantrips" "Fire Bolt" "Mending" "Message" "Mage Hand"
choose "Prepared Spells" "Shield" "Sleep"
goto equipment
choose "class:sorcerer#equipment" "50 GP"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Metamagic" "Distant Spell" "Subtle Spell"
goto spells
choose "class:sorcerer#prepared-spells-2" "Jump" "Fog Cloud"
goto class
choose "Class" "Wizard"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
goto spells
choose "Cantrips (Wizard)" "Light" "Ray of Frost" "Shocking Grasp"
choose "Spellbook (Wizard)" "Alarm" "Identify" "Magic Missile" "Mage Armor" "Grease" "Find Familiar"
goto spells
choose "class:wizard#prepared-spells-1" "Alarm" "Identify" "Magic Missile" "Mage Armor"
finish
gone "Metamagic" "Jump" "Fog Cloud"
value resources.hitPoints.max 18
```

- **A feature that finds nothing to improve.** Scholar needs a proficiency in one of six skills, and a further class does not give one. The level goes on
  without it.

```steps
level-up
goto class
choose "Class" "Wizard"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
locked "Scholar (Wizard)" "Arcana"
clean
goto spells
choose "class:wizard#spellbook-2" "Thunderwave" "Feather Fall"
choose "class:wizard#prepared-spells-2" "Grease"
finish
value resources.hitPoints.max 26
value resources.spellSlots.level2.max 2
see "Sorcerer 1 / Wizard 2"
surface nothing-to-improve class features
```

- **Earlier picks of the own class only.** A level of the Sorcerer can replace a cantrip and a spell of the Sorcerer, a level of the Wizard none of them.
  The level-up stays open.

```steps
level-up
goto class
choose "Class" "Wizard"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
goto spells
lacks "(Sorcerer) (earlier pick"
goto class
choose "Class" "Sorcerer"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
goto spells
answer "Cantrips (Sorcerer) (earlier pick, level 1)" "Prepared Spells (Sorcerer) (earlier pick, level 1)"
```

## Gotchas

- Slots, save DC and spell lists of several classes are in [Spells of several classes](several-casters.md).
- The level of a class is not stored. It is counted from the picks `level-up@<n>#class`, and a level without a pick belongs to the first class.
- The unit tests in `src/class-levels.test.ts` cover more pairs, invocations, Armor Class, Extra Attack, and Channel Divinity of two classes.
