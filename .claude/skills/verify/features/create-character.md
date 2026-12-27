# Create a character

A player builds a character step by step from the free rules. Each step shows cards and choices, names what is still open, and the sheet shows the calculated values.

## Sub-features

- `create-cards` shows what a class brings before it is chosen.
- `create-open-points` names a choice that is missing.
- `create-no-duplicates` does not offer what the character already has.
- `create-packs` puts the parts of an equipment pack into the inventory instead of the pack.
- `create-values` calculates hit points and armor class from the choices.
- `create-scores` accepts standard array, point buy and rolled scores, and refuses wrong ones.
- `create-german` shows labels and messages in German.

## How to get to it (user POV)

- `My characters`, then `Create character`, in a campaign `Characters`.
- `Create character sheet` on an NPC.
- `Change choices` on a finished character opens the same steps again, without `Details`.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Class.** The card describes the fighter. Taking it opens two choices.

```steps
create
goto class
describe "Fighter"
answer "Hit Die: D10" "Second Wind"
issue missing-class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword"
issue count-mismatch
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
clean
```

- **Background and species.** An open choice is reported, also in German.

```steps
goto background
select "Soldier"
issue missing "Ability Scores: make your choice."
locale de
issue missing "Attributswerte: Triff deine Wahl."
locale en
assign "Ability Scores" str=2 con=1
clean
goto species
select "Dwarf"
clean
```

- **Ability scores.** Every way is refused when the numbers do not fit. The standard array stays.

```steps
goto abilities
choose "Method" "Point buy"
assign "Point buy" str=15 dex=15 con=15 int=9 wis=8 cha=8
issue points-mismatch
assign "Point buy" str=15 dex=15 con=15 int=8 wis=8 cha=8
clean
choose "Method" "Roll"
dice "Rolled scores" 16 12 11 10 9 7
assign "Rolled scores" str=18 dex=12 con=11 int=10 wis=9 cha=7
issue scores-unassigned
assign "Rolled scores" str=16 dex=12 con=11 int=10 wis=9 cha=7
clean
choose "Method" "Standard array"
assign "Standard array" str=15 dex=15 con=14 int=8 wis=12 cha=10
issue scores-unassigned
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
clean
```

- **Skills.** The soldier already has Athletics and Intimidation, so the fighter is not offered them.

```steps
goto skills
withholds "Skills" "Athletics" "Intimidation"
offers "Skills" "Perception" "Survival"
choose "Skills" "Perception" "Survival"
choose "Gaming Set" "Dice"
choose "Languages" "Dwarvish" "Giant"
clean
```

- **Equipment and sheet.** Armor class 17 is chain mail 16 + 1 for `Defense`. Hit points 13 are 10 + 2 for Constitution 15 + 1 for the dwarf. Strength is 15 + 2.

```steps
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
clean
finish
value values.str 17
value values.armorClass 17
value resources.hitPoints.max 13
see "Hit Points 13/13" "Armor Class 17" "Chain Mail ×1 (equipped)" "Second Wind"
see "Backpack ×1" "Caltrops ×1" "Crowbar ×1" "Oil ×2" "Rations ×10" "Rope ×1" "Tinderbox ×1" "Torch ×10" "Waterskin ×1"
gone "Dungeoneer’s Pack"
shot sheet
locale de
see "Trefferpunkte 13/13" "Rüstungsklasse 17"
surface sheet class abilities skills
```

## Gotchas

- The step `equipment` has two choices called `Equipment`, one from the class and one from the background. Name them by key.
- A character without a class has no stats. `value`, `see` and `shot` fail before `select`.
- `spells` is hidden while there are no spells to choose, so `goto spells` fails for this fighter.
- After another `Method` the numbers of the former one are gone, in the driver as in the app.
- Not driven: `Change choices`, and the text fields of the step `details`.
