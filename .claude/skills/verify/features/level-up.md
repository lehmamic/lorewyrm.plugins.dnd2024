# Level up

A finished character gains a level: hit points by average or by die, the features of the level, and new choices such as a subclass or a feat.

## Sub-features

- `level-hit-points` adds the average or the number rolled.
- `level-gains` lists the new features.
- `level-subclass` offers the subclasses of the own class on level 3.
- `level-feat` raises ability scores on level 4, and hit points of all levels follow.
- `level-open-points` refuses to finish while a choice is missing.

## How to get to it (user POV)

- `Level up` on the sheet of a finished character.
- Command bar on the sheet: `Level up`.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 fighter with Constitution 15.

- **A fighter of level 1.**

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
assign "Ability Scores" str=2 con=1
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
goto skills
choose "Skills" "Perception" "Survival"
choose "Gaming Set" "Dice"
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
finish
value resources.hitPoints.max 13
```

- **Level 2, average.** 13 + 6 + 2 for Constitution + 1 for the dwarf.

```steps
level-up
goto hit-points
issue missing
choose "Hit Points" "Average (6)"
clean
goto features
gains "Action Surge"
finish
value resources.hitPoints.max 22
see "Action Surge"
```

- **Level 3, rolled, with a subclass.** 22 + 4 + 2 + 1. An 11 does not exist on a D10.

```steps
level-up
goto hit-points
choose "Hit Points" "Roll (1d10)"
dice "Hit die" 11
issue missing
dice "Hit die" 4
clean
goto features
offers "Fighter Subclass" "Champion"
withholds "Fighter Subclass" "Thief" "Evoker"
issue missing
choose "Fighter Subclass" "Champion"
clean
finish
value resources.hitPoints.max 29
see "Subclass: Champion" "Improved Critical"
```

- **Level 4, a feat.** An epic boon needs level 19. Constitution 15 becomes 16, so all four levels gain one more: 29 + 6 + 2 + 1 + 4.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
choose "Feat" "Boon of Fate"
issue prerequisite-unmet
choose "Feat" "Ability Score Improvement"
issue missing "Ability Scores"
assign "Ability Scores" con=1 dex=1
clean
finish
value values.con 16
value values.dex 14
value resources.hitPoints.max 42
see "Hit Points 42/42"
shot level-4 features
surface fighter hit-points features
```

## Gotchas

- The next `level-up` keeps the hit points of the former level under that level and asks again.
- `offers` also finds a feat whose prerequisites are not met. Only `issue prerequisite-unmet` shows that it is refused.
- Not driven: levels above 4, the end at level 20, and a new spell on level up. `src/every-class.test.ts` plays every subclass to level 20.
