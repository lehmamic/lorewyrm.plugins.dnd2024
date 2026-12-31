# Conditions

A player sets a condition while playing, and the sheet shows what it does: lower values and speeds, Advantage or Disadvantage on the own rolls with the condition as the reason, and saving throws that fail. When the condition goes, the values are back.

## Sub-features

- `conditions-exhaustion` lowers D20 Tests and speeds by the level.
- `conditions-speed` sets the speeds to 0.
- `conditions-marks` puts Advantage or Disadvantage on the rolls and names the condition, and what brings it.
- `conditions-failure` shows a saving throw that fails without dice.
- `conditions-passive` lowers a passive value with Disadvantage on its check.
- `conditions-immunity` leaves a condition without effect.
- `conditions-removed` gives the values back.
- `conditions-by-hand` lets a value set by hand win.

## How to get to it (user POV)

- Sheet, the section `Conditions` in the head, on every tab.
- Sheet, the values in the head and the rolls of the abilities, skills and attacks.

## Driving it with verify.mjs

Preconditions: launched.

- **A halfling fighter without a condition.** Strength 12 + 2 = 14 (+2), Dexterity 15 (+2), Constitution 13 + 1 = 14 (+2), Wisdom 14 (+2). Initiative is +2, the Strength save 2 + 2 = 4, Athletics 2 + 2 = 4, the Greatsword 2 + 2 = 4, passive Perception 10 + 2 + 2 = 14.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Halfling"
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
equip "Greatsword"
value values.initiative 2
value values.speed.walk 30
value values.passive.perception 14
see "Initiative: 1d20+2" "Strength Save: 1d20+4" "Greatsword: 1d20+4"
```

- **Exhaustion 2.** Every D20 Test is 2 x 2 = 4 lower and the speed 2 x 5 = 10 feet. Initiative 2 - 4 = -2, Strength save 4 - 4 = 0, Athletics 4 - 4 = 0, Greatsword 4 - 4 = 0. Armor Class 16 + 1 = 17 and passive Perception stay.

```steps
play exhaustion=2
value values.initiative -2
value values.save.str 0
value values.skill.athletics 0
value values.speed.walk 20
value values.armorClass 17
value values.passive.perception 14
see "Initiative: 1d20-2" /Strength Save: 1d20\n/ "Greatsword: 1d20,"
shot exhaustion _start actions
```

- **Poisoned.** Disadvantage on attack rolls and ability checks, not on saving throws. Passive Perception 14 - 5 = 9.

```steps
play poisoned
value values.passive.perception 9
value values.initiative 2
see "Initiative: 2d20kl1+2, Disadvantage: Poisoned" "Greatsword: 2d20kl1+4" "Strength Save: 1d20+4"
shot poisoned _start actions
```

- **Unconscious.** It brings Prone and Incapacitated and sets the speed to 0. Strength and Dexterity saves fail.

```steps
play unconscious
value values.speed.walk 0
see "Strength Save: —, Automatic failure: Unconscious" "Dexterity Save: —, Automatic failure: Unconscious" "Constitution Save: 1d20+4"
see "Initiative: 2d20kl1+2, Disadvantage: Incapacitated (Unconscious)" "Disadvantage: Prone (Unconscious)"
shot unconscious _start actions
locale de
see "Misslingt automatisch: Bewusstlos" "Nachteil: Liegend (Bewusstlos)"
locale en
```

- **Invisible and Poisoned cancel each other** on Initiative and attacks. An ability check keeps the Disadvantage.

```steps
play invisible
see "Initiative: 2d20kh1+2, Advantage: Invisible" "Greatsword: 2d20kh1+4"
play invisible poisoned
see "Initiative: 1d20+2" "Greatsword: 1d20+4" "Disadvantage: Poisoned"
gone "Initiative: 2d20"
```

- **Petrified keeps Poisoned away** and resists every damage type.

```steps
play petrified poisoned
value values.conditionImmunity.poisoned 1
value values.resistance.fire 1
value values.passive.perception 14
see "Resistance to Fire" "Immunity to Poisoned" "Initiative: 2d20kl1+2, Disadvantage: Incapacitated (Petrified)"
gone "Disadvantage: Poisoned"
shot petrified _start
```

- **Removed.** Everything is back.

```steps
play
value values.initiative 2
value values.speed.walk 30
value values.passive.perception 14
see "Initiative: 1d20+2" "Strength Save: 1d20+4" "Greatsword: 1d20+4"
gone "Automatic failure" "Resistance to Fire" "Disadvantage: Prone"
```

- **A value set by hand wins** over Grappled and Exhaustion. The Strength save has no value set by hand: 4 - 2 = 2.

```steps
override speed.walk 25
override initiative 6
play grappled exhaustion=1
value values.speed.walk 25
value values.initiative 6
value values.save.str 2
see "Initiative: 1d20+6"
shot by-hand _start
override speed.walk off
override initiative off
value values.speed.walk 0
value values.initiative 0
```

## Gotchas

- Exhaustion goes up to level 6, and a Long Rest of the app lowers it by 1. The driver has no rest, so this is not driven.
- `play` replaces the used resources and the conditions, `play` alone removes them all. It needs a finished character.
- The sheet as text does not list conditions. Only the pictures show them.
- A roll that fails automatically stands as `—` in the driver. In the app it has no button.
- Not driven: immunity to a condition from a species or an item, a condition of a content pack, and resolving a roll. `src/conditions.test.ts` covers them.
