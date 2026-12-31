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
- `create-alignment` asks a new character for its alignment.
- `create-suggestion` hands out the scores and the bonus as the class suggests, and the cantrip that the High Elf starts with.

## How to get to it (user POV)

- `My characters`, then `Create character`, in a campaign `Characters`.
- `Create character sheet` on an NPC.
- `Change choices` on a finished character opens the same steps again. `Details` asks only for the alignment there.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Class.** The card describes the fighter. Taking it opens its choices, among them the skills.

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
issue missing "Skills: make your choice."
choose "Skills" "Perception" "Survival"
clean
```

- **Background and species.** The background asks for its tool and the species for the languages. An open choice is reported.

```steps
goto background
select "Soldier"
issue missing "Gaming Set: make your choice."
choose "Gaming Set" "Dice"
clean
goto species
select "Dwarf"
issue missing "Languages: make your choice."
choose "Languages" "Dwarvish" "Giant"
clean
goto class
withholds "Skills" "Athletics" "Intimidation"
offers "Skills" "Perception" "Survival"
clean
```

- **Ability scores.** Every way is refused when the numbers do not fit. The bonus of the background stands in this step, also reported in German.

```steps
goto abilities
choose "Method" "Point buy"
assign "Point buy" str=15 dex=15 con=15 int=9 wis=8 cha=8
issue points-mismatch
assign "Point buy" str=15 dex=15 con=15 int=8 wis=8 cha=8
choose "Method" "Roll"
dice "Rolled scores" 16 12 11 10 9 7
assign "Rolled scores" str=18 dex=12 con=11 int=10 wis=9 cha=7
issue scores-unassigned
assign "Rolled scores" str=16 dex=12 con=11 int=10 wis=9 cha=7
choose "Method" "Standard array"
assign "Standard array" str=15 dex=15 con=14 int=8 wis=12 cha=10
issue scores-unassigned
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
locale de
issue missing "Attributswerte: Triff deine Wahl."
locale en
assign "Ability Scores" str=2 con=1
clean
```

- **Alignment.** A new character needs one.

```steps
goto details
issue missing "Alignment: make your choice."
choose "Alignment" "Lawful Good"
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
see "Hit Points 13/13" "Armor Class 17" "Chain Mail ×1 (equipped)" "Second Wind" "Lawful Good"
see "Backpack ×1" "Caltrops ×1" "Crowbar ×1" "Oil ×2" "Rations ×10" "Rope ×1" "Tinderbox ×1" "Torch ×10" "Waterskin ×1"
gone "Dungeoneer’s Pack"
shot sheet
locale de
see "Trefferpunkte 13/13" "Rüstungsklasse 17"
surface sheet class species abilities details
```

- **The suggestion of the class.** A Wizard with the background Sage. The table puts the standard array at Int 15, Wis 14, Con 13, Dex 12, Cha 10, Str 8, and the bonus of +2 and +1 on the
two of Constitution, Intelligence, and Wisdom that it puts highest.

```steps
locale en
create
goto class
select "Wizard"
goto background
select "Sage"
goto abilities
choose "Method" "Standard array"
suggest "Standard array" "Ability Scores"
clean
value values.int 17
value values.wis 15
value values.con 13
surface suggestion abilities
```

- **The suggestion of a species.** The High Elf starts with Prestidigitation, and the app suggests it.

```steps
create
goto class
select "Fighter"
goto species
select "Elf"
choose "Lineage" "High Elf"
goto spells
suggest "High Elf Cantrip"
answer "prestidigitation"
```

## Gotchas

- The step `equipment` has two choices called `Equipment`, one from the class and one from the background. Name them by key.
- A character without a class has no stats. `value`, `see` and `shot` fail before `select`.
- `spells` is hidden while there are no spells to choose, so `goto spells` fails for this fighter.
- After another `Method` the numbers of the former one are gone, in the driver as in the app.
- Not driven: `Change choices`, and the text fields of the step `details`.
