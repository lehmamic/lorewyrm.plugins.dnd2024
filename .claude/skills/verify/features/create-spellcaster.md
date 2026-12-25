# Create a spellcaster

A player builds a character that casts spells. The step `Spells` offers the spells of the class and those of feats, and the sheet shows slots, save DC and spell attack.

## Sub-features

- `caster-step` shows the step `Spells` only for a character with spells to choose.
- `caster-offers` offers cantrips and level 1 spells of the own class only.
- `caster-values` calculates save DC, spell attack and slots.
- `caster-replace` forgets the choices of a class that is replaced.

## How to get to it (user POV)

- `My characters`, `Create character`, a class with spells, then the step `Spells`.
- A feat with spells, such as the one of the background `Acolyte`, opens the step for every class.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Replace a class.** The choices of the fighter are gone after the change to the cleric.

```steps
create
goto class
select "Fighter"
choose "Fighting Style" "Defense"
select "Cleric"
choose "Divine Order" "Protector"
clean
goto background
select "Acolyte"
assign "Ability Scores" wis=2 cha=1
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=14 dex=10 con=13 int=8 wis=15 cha=12
goto skills
choose "Skills" "Medicine" "Persuasion"
choose "Languages besides Common" "Dwarvish" "Elvish"
clean
goto equipment
choose "class:cleric#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
clean
```

- **Spells.** Wizard spells and higher levels are not offered. The feat of the acolyte brings its own choices.

```steps
goto spells
withholds "Prepared Spells" "Magic Missile" "Aid"
withholds "class:cleric#cantrips-1" "Fire Bolt" "Bless"
choose "class:cleric#cantrips-1" "Sacred Flame" "Light" "Guidance"
choose "Prepared Spells" "Bless" "Cure Wounds" "Guiding Bolt"
issue count-mismatch "Prepared Spells"
choose "Prepared Spells" "Bless" "Cure Wounds" "Guiding Bolt" "Shield of Faith"
choose "feat:magic-initiate-cleric#cantrips" "Mending" "Thaumaturgy"
choose "Level 1 Spell" "Sanctuary"
choose "Spellcasting Ability" "Wisdom"
clean
finish
```

- **Sheet.** Wisdom 17 gives +3: save DC 8 + 2 + 3, attack 2 + 3. Two slots of level 1. Hit points are 8 + 1 + 1 for the dwarf. Armor class 15 is a chain shirt 13 + 0 and a shield 2.

```steps
value values.spellSaveDc 13
value values.spellAttack 5
value resources.spellSlots.level1.max 2
value resources.hitPoints.max 10
value values.armorClass 15
see "Sacred Flame" "Shield of Faith" "Sanctuary" /Guiding Bolt: 1d20\+5, 4d6/
gone "Fighting Style" "Second Wind"
shot sheet
```

- **A feat opens the step.** A fighter has no spells to choose until the background brings a feat with spells.

```steps
create
goto class
select "Fighter"
hidden spells
goto background
select "Acolyte"
goto spells
offers "Cantrips" "Sacred Flame"
withholds "Cantrips" "Fire Bolt"
```

## Gotchas

- Two choices are called `Cantrips` once a feat brings spells too. Name them by key.
- The driver removes the choices of a replaced class from the character. The journey proves that they are gone from the sheet.
- `Prepared Spells` counts only the spells of the class. The spell of the feat comes on top.
- Not driven: the spellbook of the wizard, the pact slots of the warlock, preparing other spells later.
