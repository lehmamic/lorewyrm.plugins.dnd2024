# Weapon masteries and actions

A player finds everything the character can do in one list, reads what each chosen weapon mastery does, and picks other weapons after a Long Rest.

## Sub-features

- `actions-weapons` lists each equipped weapon with its range, its properties, its chosen mastery as a mark, a mark on a Spellcasting Focus, and the two-handed damage of a Versatile weapon.
- `actions-heavy` gives disadvantage with a Heavy weapon when Strength for a Melee weapon or Dexterity for a Ranged weapon is below 13, and names it.
- `actions-great-weapon` marks Great Weapon Fighting at every Two-Handed or Versatile Melee weapon.
- `actions-unarmed` lists one Unarmed Strike with attack, damage, the save against Grapple or Shove, and both as marks, also without a weapon.
- `actions-general` lists the actions of the rules under their group, marked as general.
- `actions-ranges` shows the range of spells, longer with Eldritch Spear and Potent Spellcasting.
- `actions-uses` shows the limited actions of class and species with their uses.
- `actions-chosen` names what the player chose in the actions that speak of it, such as the spell of Magic Initiate, with a mark that links to it. The use of Magic Initiate names the spell beneath its name, which only the pictures of `shot` show.
- `actions-damage` lists every feature and spell that adds damage to a hit, with the damage of the level as a roll and a short condition.
- `actions-with-weapon` shows the attack of Shillelagh, True Strike and a pact weapon with the weapon that is held, next to the row of the weapon.
- `actions-saves` shows the ability and the DC of every saving throw that a feature forces, and the effects of Cunning Strike and Open Hand Technique.
- `actions-casting` shows the free cast of a class at the row of the spell, not as a row of its own.
- `actions-extra-attack` shows the extra attack of the Light property at each weapon that can be the second one, as a bonus action or with Nick as an action.
- `mastery-list` lists every chosen weapon at its feature, also one that is not carried, and in no block of its own.
- `mastery-change` swaps the weapons of a finished character and refuses what the rules do not allow.
- `mastery-levels` tells the later mastery choices apart by their level.

## How to get to it (user POV)

- Sheet, tab `Actions`: the list of actions. Tab `Features & Traits`: the chosen weapons at the feature `Weapon Mastery`. The printed sheet explains their masteries.
- `Change choices` on the sheet, or the offer after a Long Rest.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 dwarf fighter with Strength 17. In the lines of the sheet, `Range` is the range of the action, `*` starts a mark, and `(general)` follows a general action.

- **The actions of level 1.** Attacks are 3 for Strength + 2 = +5. The Unarmed Strike does 1 + 3 = 4, its DC is 8 + 3 + 2 = 13. The Flail is carried with Sap, the Longbow is not carried and only listed. The Flail has no property and says what it is.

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
see "- Greatsword: 1d20+5, 2d6+3 slashing | Range 5 ft. | Heavy, Two-Handed | * Weapon Mastery: Graze: "
see "- Flail: 1d20+5, 1d8+3 bludgeoning | Range 5 ft. | Martial weapon | * Weapon Mastery: Sap: "
see "- Unarmed Strike: 1d20+5, 4 bludgeoning; DC 13 STR or DEX | Range 5 ft. | * Grapple: " "| * Shove: "
gone "- Grapple: " "- Shove: "
see "- Dash (general): " "- Dodge (general): " "- Utilize (general): " /### Reaction\n- Opportunity Attack \(general\): /
see /### Bonus Action[^#]*- Second Wind: 1d10\+1 healing \| Second Wind 2\/2 \|/ /### Bonus Action[^#]*- Stonecunning: Stonecunning 2\/2 \|/
features
answer "Weapon Mastery" "Greatsword" "Longbow"
gone "Weapon Masteries: " "Longbow (Slow)"
gone "bonus-action" "(Nick)"
shot level-1 actions features
```

- **One weapon swapped.** The Fighting Style changes only at a level-up, so not here. A dagger does 1d4 + 3. It has Nick and is light, so the extra attack of the Light property appears as a Bonus Action.

```steps
changeable
answer "Weapon Mastery (dnd-2024:class:fighter#weapon-mastery-1): Flail, Greatsword, Longbow"
answer "Fighting Style (dnd-2024:feature:fighter-fighting-style#fighting-style): Defense [level-up 1 new]"
lacks /Fighting Style[^\n]*-rest/
refuses-change "Weapon Mastery" "Flail" "Flail" "Greatsword"
refuses-change "Weapon Mastery" "Flail" "Greatsword"
refuses-change "Fighting Style" "Archery"
add "Dagger"
equip "Dagger"
see /- Dagger: 1d20\+5, 1d4\+3 piercing \| Range 5 ft\. or 20\/60 ft\. \| Finesse, Light, Thrown\n/
gone "* Weapon Mastery: Nick"
change "Weapon Mastery" "Dagger" "Greatsword" "Longbow"
see /- Dagger: 1d20\+5, 1d4\+3 piercing \| Range 5 ft\. or 20\/60 ft\. \| Finesse, Light, Thrown \| \* Weapon Mastery: Nick: /
see /### Bonus Action[^#]*Light/
gone "* Weapon Mastery: Sap: "
locale de
see "### Bonusaktion" "- Waffenloser Angriff: 1d20+5, 4 Wucht" "Range 5 Fuß oder 20/60 Fuß" "* Waffenbeherrschung: Einkerben: " "* Packen: "
shot swapped-german actions
locale en
```

- **All three swapped.** A fighter changes one weapon after a Long Rest, so it takes three. The server does not count, the app and `change` do.

```steps
refuses-change "Weapon Mastery" "Shortsword" "Warhammer" "Longbow"
answer "Only 1 can change at a long-rest, not Shortsword, Warhammer."
change "Weapon Mastery" "Shortsword" "Greatsword" "Longbow"
change "Weapon Mastery" "Shortsword" "Warhammer" "Longbow"
change "Weapon Mastery" "Shortsword" "Warhammer" "Maul"
changeable
answer "Shortsword, Warhammer, Maul"
```

- **Level 4, a second choice.** The second label names its level, and a weapon of the first choice is refused in the second. Second Wind has 3 uses from level 4.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (6)"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Fighter Subclass" "Champion"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" con=1 dex=1
finish
changeable
answer "Weapon Mastery (dnd-2024:class:fighter#weapon-mastery-1): Shortsword, Warhammer, Maul" "Weapon Mastery (Level 4) (dnd-2024:class:fighter#weapon-mastery-4): Longsword"
refuses-change "Weapon Mastery (Level 4)" "Maul"
change "Weapon Mastery (Level 4)" "Greataxe"
see /Second Wind 3\/3/
changeable
answer "Weapon Mastery (Level 4) (dnd-2024:class:fighter#weapon-mastery-4): Greataxe"
shot level-4 actions features
```

- **Two hands, a warlock and a druid, no weapon.** A longsword does 1d8 + 3, with two hands 1d10 + 3. Eldritch Spear adds 30 ft. per Warlock level to Eldritch Blast: 120 + 150 = 270. Potent Spellcasting adds 300 ft. to a Druid cantrip from level 15: 60 + 300 = 360.

```steps
add "Longsword"
equip "Longsword"
see /- Longsword: 1d20\+5, 1d8\+3 slashing, or Two-Handed: 1d10\+3 slashing, Critical Hit on 19–20: 19–20 \(Improved Critical\) \| Range 5 ft\. \| Versatile\n/
create 5
goto class
select "Warlock"
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Poison Spray"
goto class
choose "class:warlock#eldritch-invocations-2" "Eldritch Spear"
goto spells
choose "feature:warlock-eldritch-spear#cantrip" "Eldritch Blast"
see "Range 270 ft." "Range 30 ft." "- Unarmed Strike: "
shot warlock actions
create 15
goto class
select "Druid"
choose "Elemental Fury" "Potent Spellcasting"
goto spells
choose "class:druid#cantrips-1" "Starry Wisp" "Produce Flame"
see "Range 360 ft." "Range Self" "- Unarmed Strike: "
locale de
see "Range 360 Fuß" "Range Selbst"
locale en
```

- **Extra damage of a rogue and a barbarian.** Sneak Attack has one d6 per two Rogue levels, rounded up: 3d6 at level 5. At level 9, Rage Damage is +3, Frenzy rolls that many d6, and Brutal Strike 1d10.

```steps
create 5
goto class
select "Rogue"
see "- Sneak Attack: 3d6 | Once per turn: Finesse or Ranged weapon" /### Other[^#]*- Sneak Attack: /
create 9
goto class
select "Barbarian"
choose "Barbarian Subclass" "Path of the Berserker"
see /- Rage: 3 \| Each hit that deals damage with Strength while raging/ "- Frenzy: 3d6 | First Strength hit" "- Brutal Strike: 1d10 | Reckless Attack"
shot barbarian actions
locale de
see "- Raserei: 3d6 | Erster Stärketreffer"
locale en
```

- **Smites and marks.** A level 11 paladin has Radiant Strikes, 1d8. Divine Smite is 2d8, is a Bonus Action and takes the free cast of Paladin's Smite, so that the feature has no row of its own. Hunter's Mark is 1d6, at Ranger level 20 1d10.

```steps
create 11
goto class
select "Paladin"
see "- Radiant Strikes: 1d8 radiant | Always: each hit with a Melee weapon or Unarmed Strike" /### Bonus Action[^#]*- Divine Smite: 2d8 radiant \| Range Self \| Level 1: immediately after a melee or unarmed hit; \+1d8 vs\. Fiends and Undead \| Paladin’s Smite 1\/1 /
gone "- Paladin’s Smite: "
shot paladin actions
create
goto class
select "Ranger"
see /### Bonus Action[^#]*- Hunter’s Mark: 1d6 force \| Range 90 ft\. \| Level 1: each attack roll hit/ "Favored Enemy 2/2"
gone "- Favored Enemy: "
create 20
goto class
select "Ranger"
see "- Hunter’s Mark: 1d10 force | "
```

- **A weapon that is not sold.** The Weapon Mastery offers a weapon of a content pack also when the shop does not sell it.

```steps
pack fixtures/content-packs/dnd-2024-equipment
create
goto class
select "Fighter"
offers "Weapon Mastery" "Tide Glaive"
```

- **Two Light weapons.** Dexterity 17 gives +3, attacks are 3 + 2 = +5. The extra attack has no modifier in the damage: 1d6 and 1d4. With Nick, the dagger moves to the actions. With one Light weapon, only the general row is there.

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
assign "Standard array" str=13 dex=15 con=14 int=8 wis=12 cha=10
assign "Ability Scores" dex=2 con=1
goto class
choose "Skills" "Perception" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
add "Shortsword"
equip "Shortsword"
see /### Bonus Action[^#]*- Extra Attack \(Light\) \(general\)/
gone "Shortsword (Extra Attack)"
add "Dagger"
equip "Dagger"
see /### Bonus Action[^#]*- Shortsword \(Extra Attack\): 1d20\+5, 1d6 piercing \| Range 5 ft\. \| After an attack with a different Light weapon/ /### Bonus Action[^#]*- Dagger \(Extra Attack\): 1d20\+5, 1d4 piercing \|/
gone "Extra Attack (Light)"
change "Weapon Mastery" "Dagger" "Greatsword" "Longbow"
see /### Actions?[^#]*- Dagger \(Extra Attack\): 1d20\+5, 1d4 piercing \| Range 5 ft\. or 20\/60 ft\. \| Once per turn: after an attack with a different Light weapon/ /### Bonus Action[^#]*- Shortsword \(Extra Attack\)/
shot two-weapons actions
unequip "Dagger"
see "- Extra Attack (Light) (general): "
gone "Shortsword (Extra Attack)" "Dagger (Extra Attack)"
```

- **The fighting style and a pack that loosens the second weapon.** The invented origin feat Glass Hands allows a melee weapon that is not Light, but not a Two-Handed one. A human with Strength 13 (+1) and Dexterity 17 (+3) attacks with the longsword with 1 + 2 = +3. With Two-Weapon Fighting, the modifier is in the damage: 1d8 + 1, 1d6 + 3, and 1d4 + 3. After a longsword there is no extra attack with the shortsword, because the first weapon has to be Light.

```steps
pack fixtures/content-packs/dnd-2024-weapons
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Two-Weapon Fighting"
goto background
select "Soldier"
goto species
select "Human"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=13 dex=15 con=14 int=8 wis=12 cha=10
assign "Ability Scores" dex=2 con=1
goto class
choose "Skills" "Perception" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Size" "Medium"
choose "Skillful" "Stealth"
choose "Versatile" "Glass Hands"
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
add "Longsword"
equip "Longsword"
add "Greatsword"
equip "Greatsword"
gone "(Extra Attack)"
add "Shortsword"
equip "Shortsword"
see /### Bonus Action[^#]*- Longsword \(Extra Attack\): 1d20\+3, 1d8\+1 slashing \| Range 5 ft\. \| After an attack with a different Light weapon \| \* Two-Weapon Fighting/
gone "Greatsword (Extra Attack)" "Shortsword (Extra Attack)" "Extra Attack (Light)"
add "Dagger"
equip "Dagger"
see /- Shortsword \(Extra Attack\): 1d20\+5, 1d6\+3 piercing/ /- Dagger \(Extra Attack\): 1d20\+5, 1d4\+3 piercing/
shot two-weapon-fighting actions
```

- **Attacks with the held weapon.** A druid of level 5 with Wisdom 17 (+3) and Strength 8 (-1): Shillelagh attacks with 3 + 3 = +6 and does 1d10 + 3, and the row of the Quarterstaff keeps 1d20 - 1 + 3 = +2 and 1d6 - 1. Flame Blade does 3d6 + 3. A warlock of level 5 with Charisma 15 (+2) is not proficient with a Longsword (-1), but with the pact weapon: 2 + 3 = +5, 1d8 + 2. True Strike needs proficiency, so it has only the extra damage until the weapon is a simple one: 2 + 3 = +5, 1d4 + 2 for a dagger. A second weapon that fits has its own roll.

```steps
create 5
goto class
select "Druid"
goto background
select "Sage"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=13 con=14 int=12 wis=15 cha=10
assign "Ability Scores" wis=2 con=1
goto spells
choose "class:druid#cantrips-1" "Shillelagh" "Produce Flame"
choose "class:druid#prepared-spells-3" "Flame Blade"
gone "- Shillelagh: 1d20"
add "Quarterstaff"
equip "Quarterstaff"
see "- Shillelagh: 1d20+6, 1d10+3 bludgeoning or force | Range Self | " "- Flame Blade: 1d20+6, 3d6+3 fire"
see "- Quarterstaff: 1d20+2, 1d6-1 bludgeoning, or Two-Handed: 1d8-1 bludgeoning"
shot shillelagh actions
locale de
see "- Shillelagh: 1d20+6, 1d10+3 Wucht oder Energie"
locale en
create 5
goto class
select "Warlock"
goto background
select "Sage"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=13 con=14 int=12 wis=10 cha=15
goto spells
choose "class:warlock#cantrips-1" "True Strike" "Eldritch Blast"
goto class
choose "class:warlock#eldritch-invocations-1" "Pact of the Blade"
add "Longsword"
equip "Longsword"
see "- Longsword: 1d20-1, 1d8-1 slashing" "- True Strike: 1d6 radiant | "
see "- Pact of the Blade: 1d20+5, 1d8+2 slashing, necrotic, psychic or radiant, or Two-Handed: 1d10+2 slashing, necrotic, psychic or radiant | Range 5 ft. | Versatile | "
shot pact-weapon actions
add "Dagger"
equip "Dagger"
see /- True Strike: [^\n]*1d20\+5, 1d4\+2 piercing or radiant/
shot pact-weapons actions
```

- **Dice with a fixed amount.** Second Wind heals 1d10 plus the fighter level, 7 here.

```steps
create 7
goto class
select "Fighter"
see /- Second Wind: 1d10\+7 healing \|/
```

- **Dice of a saving throw.** The Breath Weapon of a dragonborn of level 5 is 2d10, with the type that the ancestry decides: fire for Red. With Constitution 13 (+1) its DC is 8 + 1 + 3 = 12. Without an ancestry it has no type. Storm's Thunder of a goliath is 1d8. A monk of level 5 with Dexterity 15 redirects 2d8 + 2 against DC 8 + 2 + 3 = 13 with Wisdom 14, and a cleric with Wisdom 15 sears Undead with 2d8.

```steps
create 5
goto class
select "Fighter"
goto species
select "Dragonborn"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=14 con=13 int=8 wis=12 cha=10
see /- Breath Weapon: DC 12 DEX, 2d10 \|/
goto species
choose "species:dragonborn#draconic-ancestry" "Red"
see /- Breath Weapon: DC 12 DEX, 2d10 fire \|/
goto species
select "Goliath"
choose "species:goliath#giant-ancestry" "Storm’s Thunder"
see /- Storm’s Thunder: 1d8 thunder \|/
create 5
goto class
select "Monk"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=13 int=10 wis=14 cha=8
see /- Deflect Attacks \(1 Focus Point\): DC 13 DEX, 2d8\+2 \|/
create 5
goto class
select "Cleric"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=10 con=13 int=8 wis=15 cha=14
see "- Sear Undead: 2d8 radiant | With Turn Undead, on a failed save"
```

- **Saving throws.** At level 5 the Proficiency Bonus is 3. A monk with Wisdom 14 (+2) stuns against DC 13 CON. A rogue with Dexterity 15 (+2) has DC 13 for the effects of Cunning Strike, and the row names Poison, Trip, and Withdraw as marks. A cleric with Wisdom 15 (+2) turns Undead and uses Divine Spark against the spell save DC 13. A druid of the Circle of the Land with Wisdom 15 has DC 13 for Land's Aid, whose damage of 2d6 and healing of 2d6 are two rolls. A monk of the Open Hand pushes and topples against DC 13. A berserker of level 14 has Proficiency Bonus 5 and with Strength 15 (+2) DC 15.

```steps
create 5
goto class
select "Monk"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=13 int=10 wis=14 cha=8
see /- Stunning Strike: DC 13 CON \|/
goto class
choose "Monk Subclass" "Warrior of the Open Hand"
see /- Open Hand Technique: DC 13 STR; DC 13 DEX \|[^\n]*\* Addle: [^\n]*\* Push: [^\n]*\* Topple: /
shot saves-monk actions
create 5
goto class
select "Rogue"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=15 con=14 int=13 wis=10 cha=8
see /- Cunning Strike: DC 13 CON; DC 13 DEX \|[^\n]*\* Poison \(1d6\): [^\n]*\* Trip \(1d6\): [^\n]*\* Withdraw \(1d6\): /
locale de
see /- Raffinierter Schlag: SG 13 KON; SG 13 GES \|[^\n]*\* Gift \(1W6\): /
locale en
create 5
goto class
select "Cleric"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=10 con=13 int=8 wis=15 cha=14
see /- Divine Spark: DC 13 CON, 1d8\+2 healing, necrotic or radiant \|/ /- Turn Undead: DC 13 WIS \|/
create 5
goto class
select "Druid"
choose "Druid Subclass" "Circle of the Land"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=10 con=13 int=8 wis=15 cha=14
see /- Land’s Aid: DC 13 CON, 2d6 necrotic; 2d6 healing \|[^\n]*\* Healing: /
shot saves-druid actions
create 14
goto class
select "Barbarian"
choose "Barbarian Subclass" "Path of the Berserker"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
see /- Intimidating Presence: DC 15 WIS \|/
```

- **Heavy weapons with low scores.** Strength 8 gives -1 and Dexterity 10 + 2 = 12 gives +1, both below 13: the Greatsword attacks with 2d20kl1 -1 + 2 = +1 and the Longbow with +1 + 2 = +3. The Flail is not Heavy. Great Weapon Fighting is at the Greatsword, not at the one-handed Flail or the Ranged Longbow.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Great Weapon Fighting"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=10 con=15 int=12 wis=13 cha=14
assign "Ability Scores" dex=2 con=1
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
see /- Greatsword: 2d20kl1\+1, 2d6-1 slashing, Disadvantage: Greatsword is Heavy: Strength below 13 \|[^\n]*\* Great Weapon Fighting: /
see /- Longbow: 2d20kl1\+3, 1d8\+1 piercing, Disadvantage: Longbow is Heavy: Dexterity below 13 \|/
see /- Flail: 1d20\+1, 1d8-1 bludgeoning \|/
gone /- (Flail|Longbow):[^\n]*\* Great Weapon Fighting/
```

- **The chosen spell of Magic Initiate.** The sage brings Magic Initiate (Wizard). Before the level 1 spell is picked, the action says that nothing is chosen. After it, the action names Shield and marks it, with one use per Long Rest.

```steps
create
goto class
select "Fighter"
goto background
select "Sage"
see /- Magic Initiate \(Wizard\): Magic Initiate \(Wizard\) 1\/1 [^\n]*without expending a spell slot\. Nothing chosen yet\./
gone "* Shield"
goto spells
choose "Level 1 Spell" "Shield"
see "- Magic Initiate (Wizard): Magic Initiate (Wizard) 1/1 | * Shield: " "without expending a spell slot. Chosen: Shield."
gone "Nothing chosen yet."
shot magic-initiate actions
locale de
see "Gewählt: Schild."
locale en
```

## Gotchas

- `change` takes all weapons of the choice, not only the new one.
- Only a choice that the app offers to change is accepted, and only on a finished character.
- A new item of a weapon keeps the mastery of the weapon, but the action is there only while it is equipped.
- The mark on a Spellcasting Focus is driven in [The inventory](inventory.md).
- Not driven: the text of a mastery at the options of its choice, the extra damage of Elemental Fury, of warlocks and of feats, the damage of spells from a higher slot, a mastery of a content pack, and the printed sheet.
