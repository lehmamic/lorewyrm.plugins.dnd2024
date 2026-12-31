# Create a spellcaster

A player builds a character that casts spells. The step `Spells` offers the spells of the class, of a feat and of a species, and the sheet shows slots, save DC and spell attack.

## Sub-features

- `caster-step` shows the step `Spells` only for a character with spells or a spellcasting ability to choose.
- `caster-feat` offers the spells of a feat in the step `Spells`, whichever step brings the feat.
- `caster-species` offers the cantrip of a species in the step `Spells`, also to a class without spells.
- `caster-offers` offers for the picks of the class only cantrips and spells of that class, up to the highest spell level that it has.
- `caster-values` calculates save DC, spell attack and slots.
- `caster-order` says at a locked option in which step to choose first what it needs, and opens it afterwards.
- `caster-replace` forgets the choices of a class that is replaced.

## How to get to it (user POV)

- `My characters`, `Create character`, a class with spells, then the step `Spells`.
- A feat with spells, such as the one of the background `Acolyte`, brings its choices into the step `Spells` too.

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
issue missing "Skills"
goto background
select "Acolyte"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=14 dex=10 con=13 int=8 wis=15 cha=12
assign "Ability Scores" wis=2 cha=1
goto class
choose "Skills" "Medicine" "Persuasion"
goto species
choose "Languages" "Dwarvish" "Elvish"
clean
goto equipment
choose "class:cleric#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
clean
```

- **Spells.** Wizard spells and higher levels are not offered. The feat of the acolyte brings its own choices, which stand in this step too.

```steps
goto spells
withholds "Prepared Spells" "Magic Missile" "Aid"
withholds "class:cleric#cantrips-1" "Fire Bolt" "Bless"
choose "class:cleric#cantrips-1" "Sacred Flame" "Light" "Guidance"
choose "Prepared Spells" "Bless" "Cure Wounds" "Guiding Bolt"
issue count-mismatch "Prepared Spells"
choose "Prepared Spells" "Bless" "Cure Wounds" "Guiding Bolt" "Shield of Faith"
issue missing "Cantrips: make your choice."
choose "feat:magic-initiate-cleric#cantrips" "Mending" "Thaumaturgy"
choose "Level 1 Spell" "Sanctuary"
choose "Spellcasting Ability" "Wisdom"
clean
goto details
choose "Alignment" "Neutral"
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
shot sheet spells
surface cleric spells background
```

- **The spells of a feat.** A fighter has no step `Spells` until a feat brings spells.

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

- **The cantrip of a species.** A High Elf picks a cantrip of the wizard, so a fighter gets the step `Spells` for it.

```steps
create
goto class
select "Fighter"
hidden spells
goto species
select "Elf"
choose "Lineage" "High Elf"
goto spells
offers "species:elf#high-elf-cantrip" "Fire Bolt"
withholds "species:elf#high-elf-cantrip" "Sacred Flame"
issue missing
choose "species:elf#high-elf-cantrip" "Ray of Frost"
choose "species:elf#spellcasting-ability" "Intelligence"
clean
```

- **A warlock of level 5 in the order of the steps.** Agonizing Blast needs a cantrip from the step `Spells`, which comes after `Class`, so it is locked first and
  says what to do. Skilled and Agonizing Blast are picked twice, each time with choices of their own.

```steps
create 5
goto class
select "Warlock"
locked "class:warlock#eldritch-invocations-2" "Agonizing Blast" "From level 2. Prerequisite: a Warlock Cantrip That Deals Damage. Choose it in the step “Spells” first, then come back to this choice."
locale de
goto class
answer "locked: Zurückdrängender Strahl – Ab Stufe 2. Voraussetzung:" "Wähle zuerst im Schritt „Zauber“ und komm dann zu dieser Wahl zurück."
locale en
choose "class:warlock#skills" "Arcana" "Deception"
choose "class:warlock#eldritch-invocations-1" "Pact of the Tome"
choose "Warlock Subclass" "Fiend Patron"
goto background
select "Criminal"
goto species
select "Human"
choose "Size" "Medium"
choose "Skillful" "Perception"
choose "Languages" "Elvish" "Dwarvish"
goto species
choose "Versatile" "Skilled"
goto species
answer "known: Alert (Background Criminal)"
choose "Skills or Tools" "Athletics" "Survival" "Flute"
goto class
answer "known: Skilled (Species Human)" "known: Alert (Background Criminal)"
choose "class:warlock#feat-4" "Skilled"
goto class
withholds "class:warlock#feat-4" "Alert"
goto species
answer "You have the feat Skilled from Class Warlock and Species Human." "Choose 6 skills or tools, in any combination."
issue count-mismatch "Skills or Tools"
choose "feat:skilled#skills-or-tools" "Athletics" "Survival" "Flute" "Nature" "Religion" "Lute"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" dex=1 con=2
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Chill Touch"
choose "class:warlock#cantrips-4" "Mage Hand"
goto spells
goto class
unlocked "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Repelling Blast"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Eldritch Mind"
goto class
answer "known: Agonizing Blast (Class Warlock)"
choose "class:warlock#eldritch-invocations-5" "Agonizing Blast" "Repelling Blast"
goto spells
locked "feature:warlock-agonizing-blast#cantrip" "Mage Hand" "This cantrip deals no damage."
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast" "Chill Touch"
choose "feature:warlock-repelling-blast#cantrip" "Eldritch Blast"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Light" "Mending"
choose "feature:warlock-pact-of-the-tome#tome-rituals" "Alarm" "Identify"
choose "class:warlock#prepared-spells-1" "Hex" "Charm Person"
choose "class:warlock#prepared-spells-2" "Bane"
choose "class:warlock#prepared-spells-3" "Invisibility"
choose "class:warlock#prepared-spells-4" "Misty Step"
choose "class:warlock#prepared-spells-5" "Fly"
goto class
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
```

## Gotchas

- The class and a feat both have a choice called `Cantrips`, both in the step `Spells`.
- The driver removes the choices of a replaced class from the character. The journey proves that they are gone from the sheet.
- `Prepared Spells` counts only the spells of the class. The spell of the feat comes on top.
- Not driven: the spellbook of the wizard, the pact slots of the warlock, preparing other spells later.
