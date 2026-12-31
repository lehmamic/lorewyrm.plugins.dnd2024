# Senses, proficiencies and defenses

A player reads below the abilities how far the special senses reach, and in the head which damage and conditions do nothing or little to the character. A click on such a value opens its rule. The proficiencies stand in groups, and advantage that always applies is already on the roll.

## Sub-features

- `senses-ranges` shows each special sense with its range, without a list of passive values.
- `senses-devils-sight` shows Devil’s Sight of the invocation with its range.
- `senses-none` has no section `Senses` for a character without special senses.
- `senses-rule` names the rule that a value opens.
- `defenses-kinds` shows resistances and immunities to conditions, each under its name.
- `defenses-choice` follows a pick: the ancestry or legacy decides the resistance, the lineage the range of Darkvision.
- `defenses-level` shows an immunity from its level on, not earlier.
- `proficiencies-groups` lists armor, weapons, tools and languages, without the saving throws and without an empty group.
- `common-once` lists Common first and once, also for a character that picked it in an earlier version.
- `advantage-permanent` rolls two dice and names the feature that gives them.
- `advantage-saves` names the saving throws with advantage that no roll shows, in the section `Defenses`.

## How to get to it (user POV)

- Sheet, the section `Senses` below the abilities and the section `Proficiencies`: beside every tab on a wide screen, in the tab `Attributes` on a narrow one.
- Sheet, the section `Defenses` in the head.
- Sheet, the rolls of the abilities and the card of the initiative.

## Driving it with verify.mjs

Preconditions: launched. The rendered sheet names the rule of a value in brackets, such as `Darkvision 60 ft. [rule: Darkvision]`.

- **A dwarf paladin at level 6 and 7.** Aura of Devotion makes immune to Charmed from level 7. Passive Insight is 10 + 1 for Wisdom 12 + 3 for proficiency = 14, Passive Investigation 10 - 1 for Intelligence 8 = 9, Passive Perception 10 + 1 = 11.

```steps
create 6
goto class
select "Paladin"
choose "Weapon Mastery" "Longsword" "Javelin"
choose "Paladin Subclass" "Oath of Devotion"
choose "Feat" "Alert"
choose "Fighting Style" "Fighting Style Feat"
choose "feature:paladin-fighting-style#fighting-style-feat" "Defense"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=10 con=13 int=8 wis=12 cha=14
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Insight" "Persuasion"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:paladin#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto spells
choose "class:paladin#prepared-spells-1" "Bless" "Cure Wounds"
choose "class:paladin#prepared-spells-2" "Command"
choose "class:paladin#prepared-spells-3" "Heroism"
choose "class:paladin#prepared-spells-4" "Searing Smite"
choose "class:paladin#prepared-spells-5" "Magic Weapon"
goto details
choose "Alignment" "Neutral"
finish
value values.passive.insight 14
value values.passive.investigation 9
value values.passive.perception 11
see /## Senses\nDarkvision 120 ft\. \[rule: Darkvision\]\n\n/
see /## Defenses\nResistances: Resistance to Poison \[rule: Resistance\]\nAdvantage on Saving Throws: against Poisoned\n\n/
gone "Immunity to Charmed" "Passive Investigation" "Passive Insight" "## Other Speeds"
see /## Proficiencies\nArmor: [^\n]+\nWeapons: [^\n]+\nTools: Dice\nLanguages: Common, Dwarvish, Giant\n\n/
gone /(Armor|Weapons|Tools): [^\n]*Sav/
level-up
goto spells
choose "class:paladin#prepared-spells-7" "Warding Bond"
goto hit-points
choose "Hit Points" "Average (6)"
finish
value values.conditionImmunity.charmed 1
see /## Defenses\nResistances: Resistance to Poison \[rule: Resistance\]\nCondition Immunities: Immunity to Charmed \[rule: Charmed\]\nAdvantage on Saving Throws: against Poisoned\n\n/
```

- **Several senses, defenses and conditions.** A dwarf paladin of level 19. Aura of Courage adds the immunity to Frightened at 10, the Boon of Truesight gives Truesight 60 ft. at 19. Passive Insight is 10 + 1 for Wisdom 12 + 6 for proficiency = 17, and 12 while Poisoned gives disadvantage on ability checks.

```steps
create 19
goto class
select "Paladin"
choose "Weapon Mastery" "Longsword" "Javelin"
choose "Paladin Subclass" "Oath of Devotion"
choose "class:paladin#feat-4" "Alert"
choose "class:paladin#feat-8" "Great Weapon Fighting"
choose "class:paladin#feat-12" "Archery"
choose "class:paladin#feat-16" "Two-Weapon Fighting"
choose "class:paladin#feat-19" "Epic Boon"
choose "class:paladin#feat-19-epic-boon" "Boon of Truesight"
assign "Ability Score Increase" cha=1
choose "Fighting Style" "Fighting Style Feat"
choose "feature:paladin-fighting-style#fighting-style-feat" "Defense"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=10 con=13 int=8 wis=12 cha=14
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Insight" "Persuasion"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:paladin#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto spells
choose "class:paladin#prepared-spells-1" "Bless" "Cure Wounds"
choose "class:paladin#prepared-spells-2" "Command"
choose "class:paladin#prepared-spells-3" "Heroism"
choose "class:paladin#prepared-spells-4" "Searing Smite"
choose "class:paladin#prepared-spells-5" "Magic Weapon"
choose "class:paladin#prepared-spells-7" "Warding Bond"
choose "class:paladin#prepared-spells-9" "Daylight" "Revivify"
choose "class:paladin#prepared-spells-11" "Magic Circle"
choose "class:paladin#prepared-spells-13" "Banishment"
choose "class:paladin#prepared-spells-15" "Death Ward"
choose "class:paladin#prepared-spells-17" "Geas" "Raise Dead"
choose "class:paladin#prepared-spells-19" "Greater Restoration"
goto details
choose "Alignment" "Neutral"
finish
play prone poisoned
value values.senses.darkvision 120
value values.senses.truesight 60
value values.passive.insight 12
see "Darkvision 120 ft. [rule: Darkvision]" "Truesight 60 ft. [rule: Truesight]"
see "Resistances: Resistance to Poison" "Immunity to Charmed [rule: Charmed]" "Immunity to Frightened [rule: Frightened]"
gone "Damage Immunities"
shot several _start features
locale de
see "Dunkelsicht 120 Fuß" "Wahrer Blick 60 Fuß" "Resistenzen: Resistenz gegen Gift" "Zustandsimmunitäten: " "Immunität gegen Bezaubert" "Immunität gegen Verängstigt" "Sprachen: Gemeinsprache, "
locale en
```

- **Nothing special, then Danger Sense.** A halfling barbarian has no special sense, no resistance and no immunity, but advantage on saves against Frightened, and Rage gives none, because it only lasts for a time. Dexterity 15 gives +2 to the save, without proficiency. Passive Insight is 10 + 2 for Wisdom 14 = 12, Passive Investigation 10 - 1 for Intelligence 8 = 9. Danger Sense rolls two dice from level 2. Plate armor without training gives disadvantage at the same time, so it is one die again.

```steps
create
goto class
select "Barbarian"
choose "Weapon Mastery" "Greataxe" "Handaxe"
goto background
select "Soldier"
goto species
select "Halfling"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=13 int=8 wis=14 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "class:barbarian#skills" "Animal Handling" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Giant" "Halfling"
goto equipment
choose "class:barbarian#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
see /Dexterity Save: 1d20\+2\n/ /Initiative 2 \[rule: Initiative\]\n  Initiative: 1d20\+2\n/ /Dexterity 15 \[rule: Ability Score and Modifier\]\n  Dexterity: 1d20\+2\n/
gone "Darkvision" "## Senses" "Passive Insight" "Resistances" "## Other Speeds"
see "Advantage on Saving Throws: against Frightened"
shot nothing-special _start features
level-up
goto hit-points
choose "Hit Points" "Average (7)"
finish
see /Dexterity Save: 2d20kh1\+2, Advantage: Danger Sense\n/
gone "Resistances"
shot danger-sense _start features
add "Plate Armor"
equip "Plate Armor"
see /Dexterity Save: 1d20\+2\n/
```

- **A gnome wizard at level 1.** Gnomish Cunning gives advantage on Intelligence, Wisdom and Charisma saves. Without ability scores every score is 8, so Intelligence and Wisdom are -1 + 2 for proficiency and Charisma is -1. A wizard has no training with armor, so that group is missing.

```steps
create
goto class
select "Wizard"
goto species
select "Gnome"
see "Intelligence Save: 2d20kh1+1, Advantage: Gnomish Cunning" "Wisdom Save: 2d20kh1+1, Advantage: Gnomish Cunning" "Charisma Save: 2d20kh1-1, Advantage: Gnomish Cunning"
see /Strength Save: 1d20-1\n/ /Dexterity Save: 1d20-1\n/ /Constitution Save: 1d20-1\n/
see "Darkvision 60 ft." /## Proficiencies\nWeapons: Simple Weapons\nLanguages: Common\n/
gone "Armor: " "Tools: "
```

- **Common once.** This rogue of 1.4.0 had picked Common.

```steps
load migrations/fixtures/1.4.0/rogue-level-4.json
see /Languages: Common(, (?!Common\b)[^,\n]+)*\n/
```

- **Values that follow a pick.** A Black dragon gives Acid, the Abyssal legacy Poison. A Drow sees 120 ft. instead of the 60 ft. of an elf.

```steps
create
goto class
select "Wizard"
goto species
select "Dragonborn"
choose "Draconic Ancestry" "Black"
value values.senses.darkvision 60
see "Resistances: Resistance to Acid [rule: Resistance]"
select "Tiefling"
choose "Fiendish Legacy" "Abyssal"
see "Resistances: Resistance to Poison [rule: Resistance]"
gone "Resistance to Acid"
select "Elf"
value values.senses.darkvision 60
choose "Lineage" "Drow"
value values.senses.darkvision 120
see "Darkvision 120 ft. [rule: Darkvision]" "Advantage on Saving Throws: against Charmed"
gone "Resistances"
```

- **A dwarf champion at level 18.** Dwarven Resilience gives advantage against Poisoned, Survivor on Death Saving Throws.
Strength is 15 + 2 of the Soldier + 2 of the Ability Score Improvement + 1 of Grappler = 20.
Every attack with a weapon and the Unarmed Strike name the critical hit on 18–20 of Superior Critical.

```steps
create 18
goto class
select "Fighter"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=14 con=13 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "class:fighter#skills" "Perception" "Survival"
choose "class:fighter#weapon-mastery-1" "Longbow" "Longsword" "Greatsword"
choose "class:fighter#weapon-mastery-4" "Flail"
choose "class:fighter#weapon-mastery-10" "Javelin"
choose "class:fighter#weapon-mastery-16" "Maul"
choose "Fighter Subclass" "Champion"
choose "feature:fighter-fighting-style#fighting-style" "Archery"
choose "class:fighter#feat-4" "Ability Score Improvement"
assign "feat:ability-score-improvement#abilities" str=2
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto class
choose "feature:champion-additional-fighting-style#fighting-style" "Defense"
choose "class:fighter#feat-6" "Alert"
choose "class:fighter#feat-8" "Great Weapon Fighting"
choose "class:fighter#feat-12" "Two-Weapon Fighting"
choose "class:fighter#feat-14" "Skilled"
choose "class:fighter#feat-16" "Grappler"
choose "Skills or Tools" "Acrobatics" "History" "Insight"
assign "Ability Score Increase" str=1
goto details
choose "Alignment" "Neutral"
finish
value values.str 20
see "Advantage on Saving Throws: against Poisoned; Death Saving Throws"
see /- Greatsword: [^\n]*18–20 \(Superior Critical\)[^\n]*\* Great Weapon Fighting: / /- Unarmed Strike: [^\n]*18–20 \(Superior Critical\)/
gone "19–20"
shot champion _start features
```

- **A human warlock with Devil's Sight.** A human has no Darkvision, so the invocation alone makes the section.

```steps
create 2
goto class
select "Warlock"
goto background
select "Sage"
goto species
select "Human"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" con=1 int=2
goto class
choose "class:warlock#skills" "Deception" "Intimidation"
choose "class:warlock#eldritch-invocations-1" "Devil’s Sight"
choose "class:warlock#eldritch-invocations-2" "Armor of Shadows" "Fiendish Vigor"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto species
choose "species:human#size" "Medium"
choose "species:human#skillful" "Perception"
choose "species:human#versatile" "Alert"
choose "Languages" "Elvish" "Giant"
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Prestidigitation"
choose "class:warlock#prepared-spells-1" "Hex" "Charm Person"
choose "class:warlock#prepared-spells-2" "Hellish Rebuke"
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mage Hand"
choose "feat:magic-initiate-wizard#level-1-spell" "Magic Missile"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
value values.senses.devilsSight 120
see /## Senses\nDevil’s Sight 120 ft\. \[rule: Devil’s Sight\]\n/
```

## Gotchas

- The sheet as text prints the label of a field only for groups. In the app, `Other Speeds` is a name for screen readers. The passive values are still derived, and `value` checks them.
- The brackets with the rule are of the driver. In the app the name of the value is the link. The app also shows ranges in meters in German, the driver in feet.
- Not driven: immunity to damage, because no class, species or feat of the SRD gives one, sources that add to a range, Feral Instinct, Remarkable Athlete, Aura of Courage and Nature's Ward one level before, and advantage on a passive value. `src/defenses.test.ts`, `src/senses.test.ts` and `src/value-rules.test.ts` cover them.
