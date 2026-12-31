# Spells of several classes

A character with several classes that cast spells has the slots of the table for several classes. Each class chooses and casts its own spells.

## Sub-features

- `several-casters-slots` adds up the levels of the classes with Spellcasting and takes the slots from the table. One such class keeps its own slots.
- `several-casters-pact` keeps Pact Magic beside these slots, and says that both cast the spells of all classes.
- `several-casters-choices` limits number, spell level, and spells that are already known to one class, and names it in the label.
- `several-casters-values` shows save DC and spell attack for each spellcasting ability, with the names of the classes.
- `several-casters-levels` names the level of each roll when there are pact slots beside other slots.
- `several-casters-shared` gives a spell of two classes one line for each class in the tab `Spells`, and one row for each class in the tab `Actions`.

## How to get to it (user POV)

- The step `Class` of a level-up gives a level to a second class, see [Levels in several classes](class-levels.md).
- The steps `Spells` of a level-up, and the tabs `Spells` and `Actions` of the finished character.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 ranger, the example of the SRD goes on from it.

- **A ranger of level 1.** Two slots of its own table. Wisdom 15 + 2 = 17 gives +3: DC 8 + 2 + 3 = 13. No class is named.

```steps
create
goto class
select "Ranger"
choose "Weapon Mastery" "Dagger" "Longbow"
choose "Skills" "Athletics" "Nature" "Stealth"
goto background
select "Acolyte"
goto species
select "Dwarf"
choose "Languages" "Elvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=12 int=10 wis=15 cha=13
assign "Ability Scores" wis=2 cha=1
goto spells
choose "class:ranger#prepared-spells-1" "Fog Cloud" "Cure Wounds"
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Light"
choose "feat:magic-initiate-cleric#level-1-spell" "Bless"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Intelligence"
goto equipment
choose "class:ranger#equipment" "150 GP"
choose "background:acolyte#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
value resources.spellSlots.level1.max 2
value values.spellSaveDc 13
spells
answer "Spellcasting Modifier: +3 (WIS) | Spell Attack: 5, rolls WIS 1d20+5 | Spell Save DC: 13"
see "Class: Ranger"
gone "Spellcasting: Charisma" "Several Classes"
```

- **Sorcerer up to level 3.** Fog Cloud is in both lists and can be picked again. Level 1 + half of 1, rounded up, is 2: three slots. At Ranger 1 and
  Sorcerer 3 it is 4: slots 4 and 3. The sorcerer picks spells of level 2.

```steps
level-up
goto class
choose "Class" "Sorcerer"
goto hit-points
choose "Hit Points" "Average (4)"
goto spells
offers "Prepared Spells (Sorcerer)" "Fog Cloud"
choose "Cantrips (Sorcerer)" "Fire Bolt" "Poison Spray" "Message" "Prestidigitation"
choose "Prepared Spells (Sorcerer)" "Fog Cloud" "Burning Hands"
finish
value resources.spellSlots.level1.max 3
level-up
goto class
choose "Class" "Sorcerer"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Metamagic (Sorcerer)" "Distant Spell" "Subtle Spell"
goto spells
withholds "class:sorcerer#prepared-spells-2" "Misty Step"
choose "class:sorcerer#prepared-spells-2" "Shield" "Magic Missile"
finish
value resources.spellSlots.level1.max 4
value resources.spellSlots.level2.max 2
level-up
goto class
choose "Class" "Sorcerer"
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Sorcerer Subclass" "Draconic Sorcery"
goto spells
choose "class:sorcerer#prepared-spells-3" "Scorching Ray" "Misty Step"
finish
value resources.spellSlots.level1.max 4
value resources.spellSlots.level2.max 3
```

- **Ranger up to level 4, the example of the SRD.** Slots 4, 3 and 2 for level 3 + 2 = 5. The ranger still picks only spells of level 1, although the
  character has slots of level 3. Wisdom 18 gives +4: attack 4 + 3 = 7, DC 15. Charisma 15 gives +2: attack 5, DC 13. The feat keeps Intelligence 10: DC 11.

```steps
level-up
goto class
choose "Class" "Ranger"
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Expertise (Ranger)" "Stealth"
choose "Fighting Style (Ranger)" "Fighting Style Feat"
choose "feature:ranger-fighting-style#fighting-style-feat" "Archery"
choose "feature:ranger-deft-explorer#languages" "Dwarvish" "Orc"
goto spells
withholds "class:ranger#prepared-spells-2" "Aid" "Shield"
choose "class:ranger#prepared-spells-2" "Goodberry"
finish
level-up
goto class
choose "Class" "Ranger"
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Ranger Subclass" "Hunter"
choose "Hunter’s Prey (Ranger)" "Colossus Slayer"
goto spells
withholds "class:ranger#prepared-spells-3" "Aid" "Pass without Trace"
choose "class:ranger#prepared-spells-3" "Longstrider"
finish
level-up
goto class
choose "Class" "Ranger"
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Feat (Ranger)" "Ability Score Improvement"
assign "Ability Scores" wis=1 cha=1
goto spells
withholds "class:ranger#prepared-spells-4" "Aid" "Pass without Trace"
choose "class:ranger#prepared-spells-4" "Jump"
finish
see "Ranger 4 / Sorcerer 3" "Spellcasting: Charisma"
value resources.spellSlots.level1.max 4
value resources.spellSlots.level2.max 3
value resources.spellSlots.level3.max 2
value values.spellSaveDc 15
value values.spellAttack 7
value values.spellSaveDc.cha 13
value values.spellAttack.cha 5
spells
answer /- Fog Cloud \|[^\n]*Ranger[^\n]*WIS[^\n]*Sorcerer[^\n]*CHA/
answer /- Cure Wounds \|[^\n]*2d8\+4 healing/ /- Fire Bolt \|[^\n]*1d20\+5/ /- Sacred Flame \|[^\n]*DC 11/
see "Class: Ranger" "Class: Sorcerer"
gone "Pact Magic" "Several Classes"
shot ranger-sorcerer spells actions
```

- **A Warlock joins.** One pact slot of level 1 that comes back after a Short Rest. The other slots do not change. The warlock picks Poison Spray again, which
  the sorcerer has. Both cast with Charisma, so the values name both classes, and the actions have a row for each.

```steps
level-up
goto class
choose "Class" "Warlock"
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Eldritch Invocations (Warlock)" "Armor of Shadows"
goto spells
offers "Cantrips (Warlock)" "Prestidigitation"
choose "Cantrips (Warlock)" "Eldritch Blast" "Poison Spray"
choose "Prepared Spells (Warlock)" "Hex" "Charm Person"
finish
value resources.pactSlots.max 1
value resources.spellSlots.level1.max 4
value resources.spellSlots.level2.max 3
value resources.spellSlots.level3.max 2
see "You can cast the spells of all your classes" "Class: Sorcerer, Warlock"
see "Poison Spray (Sorcerer)" "Poison Spray (Warlock)"
spells
answer /Burning Hands \|[^\n]*Level 1: 3d6 fire/
```

- **Warlock up to level 3.** The two pact slots have level 2, and the character has slots of level 1 to 3. Hellish Rebuke has a line for the lowest slot
  with 2d10 and one for a pact slot with 3d10. The Fiend Patron gives Burning Hands too, so it has both lines for each class. Cure Wounds of the ranger can take
  either slot: 2d8 + 4 and 4d8 + 4.

```steps
level-up
goto class
choose "Class" "Warlock"
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "class:warlock#eldritch-invocations-2" "Devil’s Sight" "Fiendish Vigor"
goto spells
choose "class:warlock#prepared-spells-2" "Hellish Rebuke"
finish
level-up
goto class
choose "Class" "Warlock"
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Warlock Subclass" "Fiend Patron"
goto spells
choose "class:warlock#prepared-spells-3" "Invisibility"
finish
value values.pactSlotLevel 2
spells
answer /Hellish Rebuke \(Level 1\): DC \d+ DEX, 2d10 fire; Hellish Rebuke \(Level 2\): DC \d+ DEX, 3d10 fire/
answer /Burning Hands \(Sorcerer, Level 1\): DC \d+ DEX, 3d6 fire; Burning Hands \(Sorcerer, Level 2\): DC \d+ DEX, 4d6 fire/
answer /Burning Hands \(Warlock, Level 1\)/ /Burning Hands \(Warlock, Level 2\)/ "Level 1: 2d8+4 healing; Level 2: 4d8+4 healing"
shot with-warlock spells actions
```

- **A Life cleric who becomes a ranger.** Disciple of Life counts for the spell of every class that is cast with a slot: Cure Wounds of the ranger is 2d8 + 3 for Wisdom + 3. Healing Word of Magic Initiate keeps Intelligence 10 and has a line without a slot.

```steps
create 3
goto class
select "Cleric"
goto background
select "Acolyte"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=12 int=10 wis=15 cha=13
assign "Ability Scores" wis=2 cha=1
goto class
choose "Skills" "History" "Medicine"
choose "Cleric Subclass" "Life Domain"
choose "Divine Order" "Thaumaturge"
goto species
choose "Languages" "Elvish" "Giant"
goto equipment
choose "class:cleric#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto spells
choose "class:cleric#cantrips-1" "Guidance" "Light" "Mending"
choose "Thaumaturge Cantrip" "Resistance"
choose "class:cleric#prepared-spells-1" "Bane" "Command" "Guiding Bolt" "Sanctuary"
choose "class:cleric#prepared-spells-2" "Shield of Faith"
choose "class:cleric#prepared-spells-3" "Prayer of Healing"
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Spare the Dying"
choose "feat:magic-initiate-cleric#level-1-spell" "Healing Word"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto class
choose "Class" "Ranger"
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Ranger)" "Dagger" "Longbow"
choose "Skills (Ranger)" "Stealth"
goto spells
choose "class:ranger#prepared-spells-1" "Fog Cloud" "Cure Wounds"
finish
spells
answer "Cure Wounds (Ranger): 2d8+6 healing; Cure Wounds (Cleric): 2d8+6 healing"
answer "Healing Word: 2d4 healing; Healing Word (Disciple of Life): 2d4+3 healing" "Prayer of Healing: 2d8+4 healing"
```

## Gotchas

- `spells` prints no headings and no labels of sections. Check with `see` and `gone` that one is there or not.
- Not driven: several classes of which only one has Spellcasting. `src/several-casters.test.ts` covers it.
- The app has one row for each entry, so a spell of two classes is one row with a line for each class, not two rows.
- A class of a content pack without `data.casterLevels` gives no slots beside another one, and the tab names it. `src/several-casters.test.ts` proves it, together with
  the subclasses that count for a third.
