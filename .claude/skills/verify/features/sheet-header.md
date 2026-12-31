# The head of the sheet

A player sees at the top of every tab who the character is, its experience, the rests, the most important values, what protects and hinders the character, and the hit points.

## Sub-features

- `header-arrangement` places character with experience, rests, values, defenses with conditions, and hit points at each width.
- `header-zero` shows the death saving throws in place of the hit points at 0. A button switches between the two at any time.
- `header-conditions` shows the conditions below the defenses.
- `header-no-defenses` leaves the defenses out of a character without a resistance, an immunity, or Advantage on saving throws.
- `header-overview` shows six cards: armor class, initiative, the proficiency bonus with its sign, speed, passive Perception, and Heroic Inspiration as a switch.
- `header-armor` shows the armor hints with the values only when they apply.

## How to get to it (user POV)

- Sheet of a character, on every tab.
- Damage, conditions and rests are set in the head while playing.

## Driving it with verify.mjs

Preconditions: launched. Heroic Inspiration is the sixth card of the values. The pictures show it, the text of the sheet has only its value.

- **With a resistance, at full.** The dwarf has Resistance to Poison. Hit points 13 are 10 + 2 for Constitution 15 + 1 for the dwarf. Armor class 17 is chain mail 16 + 1 for `Defense`.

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
value values.armorClass 17
value resources.hitPoints.max 13
see "## Defenses" "Poison" "Hit Points 13/13"
gone "## Armor"
shot full features
```

- **At 0 hit points with conditions.** 13 damage is all hit points.

```steps
play hitPoints=13 deathSaves.successes=1 prone exhaustion=2
see "Hit Points 0/13"
shot down features
```

- **Without defenses.** The orc has neither a resistance nor an immunity nor Advantage on saving throws. Hit points 12 are 10 + 2 for Constitution 14. Strength is 12 + 2, enough for chain mail.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Orc"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=13 int=8 wis=14 cha=10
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
value values.str 14
value resources.hitPoints.max 12
play prone
see "Hit Points 12/12"
gone "## Defenses" "Resistances" "## Armor"
shot no-resistance features
```

- **Armor hints.** Plate armor asks for Strength 15.

```steps
add "Plate Armor"
unequip "Chain Mail"
equip "Plate Armor"
see "## Armor"
shot heavy-armor features
```

## Gotchas

- `play` replaces the used resources and the conditions. It needs a finished character.
- The sheet as text does not list conditions. Only the pictures show them.
- Immunities are in [Senses, proficiencies and defenses](senses-and-defenses.md).
- Not driven: the override of a value, the experience, the button between hit points and death saving throws, the toggle of Heroic Inspiration, the hit dice and the rests.
