# Bonuses from another value

A player sees bonuses that depend on another value of the character already counted: on skills, on the damage of cantrips, and as climb and swim speeds.

## Sub-features

- `bonus-skills` adds the Wisdom modifier of a Magician, at least +1, to Arcana and Nature.
- `bonus-cantrip` adds the Wisdom modifier of Potent Spellcasting to the damage of a Druid cantrip.
- `bonus-agonizing` offers Agonizing Blast to a Warlock with a cantrip that deals damage and adds the Charisma modifier to it.
- `bonus-reliable-talent` names at the proficient skills of a Rogue from level 7 that a d20 below 10 counts as 10.
- `bonus-archery` adds the +2 of Archery to the attack of a ranged weapon, not of a melee weapon.
- `bonus-speeds` shows climb and swim speeds that follow the Speed, from a feature or from a magic item that is put on and attuned.

## How to get to it (user POV)

- Sheet, the skills, the tab `Actions` for the damage of a cantrip, and the section `Other Speeds` for the climb and swim speeds.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A Druid as Magician with the background Sage.** Intelligence 13 + 1 is 14, Wisdom 14 + 1 is 15, both give +2.
Arcana is 2 + 2 for proficiency + 2 = 6, Nature 2 + 0 + 2 = 4.

```steps
create
goto class
select "Druid"
choose "Primal Order" "Magician"
goto background
select "Sage"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=12 con=15 int=13 wis=14 cha=10
assign "Ability Scores" con=1 int=1 wis=1
goto class
choose "Skills" "Animal Handling" "Survival"
goto species
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:druid#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto spells
choose "class:druid#cantrips-1" "Druidcraft" "Produce Flame"
choose "Magician Cantrip" "Guidance"
choose "Prepared Spells" "Cure Wounds" "Entangle" "Faerie Fire" "Thunderwave"
goto background
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mage Hand"
choose "feat:magic-initiate-wizard#level-1-spell" "Magic Missile"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
value values.skill.arcana 6
value values.skill.nature 4
value values.skill.religion 2
see "Arcana" "Nature"
gone "Climb Speed" "Swim Speed"
shot magician features
```

- **A magic item with speeds.** The gloves give a climb and a swim speed equal to the Speed of 30 while they are on and attuned.

```steps
add "Gloves of Swimming and Climbing"
gone "Climb Speed" "Swim Speed"
equip "Gloves of Swimming and Climbing"
attune "Gloves of Swimming and Climbing"
value values.speed.climb 30
value values.speed.swim 30
see "Climb Speed 30 ft." "Swim Speed 30 ft."
```

- **A Druid of level 7 with Potent Spellcasting.** Wisdom 15 + 2 is 17, which gives +3: Produce Flame does 2d8 + 3 from level 5.
Fire Bolt is no Druid cantrip and stays 2d10.

```steps
create 7
goto class
select "Druid"
goto background
select "Sage"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=12 con=14 int=13 wis=15 cha=10
assign "Ability Scores" wis=2 con=1
goto class
choose "Primal Order" "Magician"
choose "Druid Subclass" "Circle of the Land"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" int=1 con=1
choose "druid-wild-shape#known-forms" "Badger" "Cat" "Deer" "Frog"
locked "druid-wild-shape#known-forms-4" "Eagle" "At your level, you can’t pick a creature with a Fly Speed."
choose "druid-wild-shape#known-forms-4" "Crab" "Rat"
choose "Elemental Fury" "Potent Spellcasting"
choose "Land" "Temperate Land"
goto class
choose "Skills" "Animal Handling" "Survival"
goto species
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:druid#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto spells
choose "class:druid#cantrips-1" "Druidcraft" "Produce Flame"
choose "class:druid#cantrips-4" "Resistance"
choose "Magician Cantrip" "Guidance"
choose "class:druid#prepared-spells-1" "Cure Wounds" "Entangle" "Faerie Fire" "Thunderwave"
choose "class:druid#prepared-spells-2" "Healing Word"
choose "class:druid#prepared-spells-3" "Barkskin"
choose "class:druid#prepared-spells-4" "Longstrider"
choose "class:druid#prepared-spells-5" "Daylight" "Dispel Magic"
choose "class:druid#prepared-spells-6" "Jump"
choose "class:druid#prepared-spells-7" "Blight"
goto background
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Fire Bolt" "Mage Hand"
choose "feat:magic-initiate-wizard#level-1-spell" "Magic Missile"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
value values.wisModifier 3
see /Produce Flame: 1d20\+6, 2d8\+3 fire/ /Fire Bolt: 1d20\+[0-9]+, 2d10 fire/
shot potent-spellcasting actions
```

- **A Warlock of level 2 with Agonizing Blast.** Charisma 15 + 2 is 17, which gives +3: Eldritch Blast does 1d10 + 3. Sacred Flame of the feat stays 1d8.
Without a cantrip that deals damage, the invocation is locked with its reason. Mage Hand deals none and cannot be improved.

```steps
create 2
goto class
select "Warlock"
goto background
select "Acolyte"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=13 con=14 int=10 wis=12 cha=15
assign "Ability Scores" cha=2 wis=1
goto class
locked "class:warlock#eldritch-invocations-2" "Agonizing Blast" "From level 2. Prerequisite: a Warlock Cantrip That Deals Damage. Choose it in the step “Spells” first, then come back to this choice."
locked "class:warlock#eldritch-invocations-2" "Eldritch Spear" "From level 2. Prerequisite: a Warlock Cantrip That Deals Damage. Choose it in the step “Spells” first, then come back to this choice."
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Mage Hand"
choose "class:warlock#prepared-spells-1" "Charm Person" "Hex"
choose "class:warlock#prepared-spells-2" "Bane"
goto class
choose "class:warlock#eldritch-invocations-1" "Armor of Shadows"
unlocked "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Eldritch Spear"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Eldritch Spear"
goto spells
offers "warlock-agonizing-blast#cantrip" "Eldritch Blast"
locked "warlock-agonizing-blast#cantrip" "Mage Hand" "This cantrip deals no damage."
choose "warlock-agonizing-blast#cantrip" "Eldritch Blast"
choose "warlock-eldritch-spear#cantrip" "Eldritch Blast"
goto class
choose "class:warlock#skills" "Arcana" "Deception"
goto species
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto background
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Light"
choose "feat:magic-initiate-cleric#level-1-spell" "Sanctuary"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Wisdom"
goto details
choose "Alignment" "Neutral"
finish
value values.chaModifier 3
see /Eldritch Blast: 1d20\+5, 1d10\+3 force/ /Sacred Flame: .*1d8 radiant/
shot agonizing-blast actions
```

- **A Ranger of level 6.** Roving gives 30 + 10 = 40 and the same speed to climb and swim. In chain mail, which is heavy and asks for Strength 13, the Speed is 30 - 10 = 20 with Strength 8, and both follow.

```steps
create 6
goto class
select "Ranger"
goto background
select "Soldier"
goto species
select "Human"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=15 con=14 int=10 wis=13 cha=12
value values.speed.walk 40
value values.speed.climb 40
value values.speed.swim 40
see "## Other Speeds" "Climb Speed 40 ft." "Swim Speed 40 ft."
assign "Ability Scores" dex=2 con=1
shot roving _start features
add "Chain Mail"
equip "Chain Mail"
value values.speed.walk 20
value values.speed.climb 20
value values.speed.swim 20
locale de
see "Kletterbewegungsrate" "Schwimmbewegungsrate"
locale en
```

- **A halfling fighter with Archery.** Longbow: Dexterity 15 gives +2, proficiency 2, Archery 2, so +6 and 1d8 + 2.
Flail: Strength 14 gives +2 and proficiency 2, so +4. Javelin is thrown, but a melee weapon, so it also has +4.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Archery"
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
add "Longbow"
equip "Longbow"
equip "Flail"
see /Longbow: 1d20\+6, 1d8\+2 piercing/ /Flail: 1d20\+4, 1d8\+2 bludgeoning/
shot archery actions
```

- **A Magician with a low Wisdom.** The bonus is at least +1. Wisdom 8 + 1 is 9 and would give -1. Intelligence 13 + 1 is 14 and gives +2.
Arcana is 2 + 2 for proficiency + 1 = 5, Nature 2 + 0 + 1 = 3.

```steps
create
goto class
select "Druid"
choose "Primal Order" "Magician"
goto background
select "Sage"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=14 dex=12 con=15 int=13 wis=8 cha=10
assign "Ability Scores" con=1 int=1 wis=1
value values.wis 9
value values.skill.arcana 5
value values.skill.nature 3
```

- **A Rogue of level 7 with Reliable Talent.** Dexterity 15 + 2 is 17, which gives +3, and the proficiency bonus is 3: Stealth with Expertise is +9, Athletics from the Soldier with Strength 12 is +4. Both name the smallest d20. Arcana, Sleight of Hand and the saving throw do not.

```steps
create 7
goto class
select "Rogue"
goto background
select "Soldier"
goto species
select "Halfling"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=13 int=8 wis=14 cha=10
assign "Ability Scores" dex=2 con=1
goto class
choose "class:rogue#skills" "Acrobatics" "Perception" "Stealth" "Deception"
choose "Rogue Subclass" "Thief"
choose "class:rogue#feat-4" "Alert"
choose "feature:rogue-expertise#expertise" "Stealth" "Perception"
choose "feature:rogue-expertise#expertise-6" "Acrobatics" "Deception"
choose "feature:rogue-weapon-mastery#weapon-mastery" "Dagger" "Shortbow"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Giant" "Dwarvish"
choose "feature:rogue-thieves-cant#language" "Elvish"
goto equipment
choose "class:rogue#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
see /Stealth: 1d20\+9, A d20 roll below 10 counts as 10: ≥10 \(Reliable Talent\)\n/ /Athletics: 1d20\+4, A d20 roll below 10 counts as 10: ≥10 \(Reliable Talent\)\n/
see /Arcana: 1d20-1\n/ /Sleight of Hand: 1d20\+3\n/ /Dexterity Save: 1d20\+6\n/
```

## Gotchas

- Agonizing Blast and Eldritch Spear are offered only after a fitting cantrip is chosen in the step of the spells.
- Not driven: Potent Spellcasting of a Cleric, Thaumaturge, Jack of All Trades, Aura of Protection, Thief, and Gift of the Depths. `src/value-rules.test.ts` covers them.
