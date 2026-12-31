# Start at a higher level

A player creates a character for a campaign that begins above level 1. The character gets the XP of that level, more money for the shop, and
magic items by rarity, as the table Starting Equipment at Higher Levels names them.

## Sub-features

- `start-xp` sets the Experience Points to the minimum of the start level.
- `start-gold` adds the fixed amount to the shop at once, and the amount of the die once it is rolled, or once the player picks the
  result of their own die.
- `start-items` asks for the number of magic items of each rarity, also from content packs, and puts them into the inventory.
- `start-worn` wears a picked magic armor or shield instead of a bought one.
- `start-refuse` lists the items that are still missing, and takes no item of another rarity.
- `start-off` lets the game master switch the magic items off with a rule option. The gold stays, and a finished character keeps the items that it has.

## How to get to it (user POV)

- Creating a character with a start level: the step `Equipment`, below the packages, and the shop below that.
- `Change choices` on a finished character that started higher: the same step.
- The game master: the rule option `Magic items at a higher start` of the campaign.

## Driving it with verify.mjs

Preconditions: launched. `create start=5` begins the creation. The steps of level 1 come first, then every level up to 5.

- **Level 1 of a character that starts at level 5.** The packages give 155 GP and 50 GP, the table 500 GP and 1d10 × 25 GP. Half plate costs
  750 GP: more than the 705 GP before the roll, less than the 855 GP after a 6.

```steps
create start=5
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
choose "Skills" "Perception" "Survival"
goto background
select "Soldier"
choose "Gaming Set" "Dice"
goto species
select "Orc"
choose "Languages" "Dwarvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 dex=1
goto details
choose "Alignment" "Lawful Good"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
refuses-buy "Half Plate Armor"
issue missing
dice "Starting gold (1d10 × 25 GP)" 11
issue missing
dice "Starting gold (1d10 × 25 GP)" 6
buy "Half Plate Armor"
offers "Common magic items" "Potion of Climbing"
withholds "Common magic items" "Bag of Holding"
withholds "Uncommon magic items" "Ring of Protection" "Weapon, +1, +2, or +3"
choose "Common magic items" "Potion of Climbing"
issue missing
choose "Uncommon magic items" "Cloak of Protection"
clean
finish
```

- **The levels 2 to 5.** The minimum of level 5 is 6,500 XP. 855 GP − 750 GP = 105 GP. Half plate gives Armor Class 15 + 2 for Dexterity
  14 and `Defense` 1: 18. The cloak adds nothing until the character attunes to it, then 1.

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
assign "Ability Scores" str=2
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
finish
value values.experience 6500
value values.gold 105
value values.armorClass 18
see "Half Plate Armor ×1 (equipped)" "Potion of Climbing ×1" "Cloak of Protection ×1"
surface start-5 equipment
attune "Cloak of Protection"
value values.armorClass 19
shot sheet inventory
```

- **Later.** With the rule option off, the character keeps the cloak and can take no other item. With it on, the player gives the cloak back. A finished character can have fewer items than the table names, but not more.

```steps
rule starting-magic-items off
change-choices
goto equipment
offers "Uncommon magic items" "Cloak of Protection"
withholds "Uncommon magic items" "Sentinel Shield"
clean
finish
see "Cloak of Protection ×1"
rule starting-magic-items on
change-choices
goto equipment
choose "Uncommon magic items"
clean
finish
```

- **A magic shield before a bought one.** The Sentinel Shield is worn, the bought Shield is only carried.

```steps
create start=5
goto class
select "Fighter"
goto background
select "Soldier"
goto species
select "Orc"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
buy "Shield"
choose "Uncommon magic items" "Sentinel Shield"
see "Sentinel Shield ×1 (equipped)" "Shield ×1 [Shield]"
gone "Shield ×1 (equipped) [Shield]"
```

- **Without magic items.** The game master switches the rule option off. The gold of level 11 stays: 205 GP + 5,000 GP + 3 × 250 GP = 5,955 GP.

```steps
create start=11
rule starting-magic-items off
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
choose "Skills" "Perception" "Survival"
goto background
select "Soldier"
choose "Gaming Set" "Dice"
goto species
select "Orc"
choose "Languages" "Dwarvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 dex=1
goto details
choose "Alignment" "Lawful Good"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
dice "Starting gold (1d10 × 250 GP)" 3
clean
finish
value values.experience 85000
value values.gold 5955
```

- **Level 17 with items of a content pack, in German.** 205 GP + 20,000 GP + 10 × 250 GP = 22,705 GP, and two common, four uncommon, three
  rare items and one very rare item. The Tide-Bound Glass Buckle of the fixture pack is rare.

```steps
pack fixtures/content-packs/dnd-2024-armor
rule starting-magic-items on
create start=17
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
choose "Skills" "Perception" "Survival"
goto background
select "Soldier"
choose "Gaming Set" "Dice"
goto species
select "Orc"
choose "Languages" "Dwarvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 dex=1
goto details
choose "Alignment" "Lawful Good"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
locale de
goto equipment
choose "Startgeld (1W10 × 250 GM)" "10: 2.500 GM"
choose "Gewöhnliche magische Gegenstände" "Trank des Kletterns" "Perle der Ernährung"
choose "Ungewöhnliche magische Gegenstände" "Nimmervoller Beutel" "Umhang der Elfen" "Stiefel der Elfen" "Nachtbrille"
withholds "Seltene magische Gegenstände" "Amulett der Ebenen" "Nachtbrille"
choose "Seltene magische Gegenstände" "Gläserne Schnalle" "Ring des Schutzes"
issue count-mismatch
choose "Seltene magische Gegenstände" "Gläserne Schnalle" "Ring des Schutzes" "Stiefel der Geschwindigkeit"
choose "Sehr seltene magische Gegenstände" "Amulett der Ebenen"
clean
finish
value values.experience 225000
value values.gold 22705
see "Gläserne Schnalle ×1" "Amulett der Ebenen ×1" "Nachtbrille ×1"
surface start-17 equipment
```

## Gotchas

- In the app the creation goes on by itself with the next level up to the start level. The preview shows the sheet after level 1 and has the
  button of the level-up there.
- `create <level>` is a character that is on that level at once and has no start level: no XP, no gold, no magic items.
- The purse keeps the gold of the table as GP and does not change it into PP.
- In the summary of the app, the line of the starting money names only the packages. The money left and the shop count all of it.
- Entries that stand for their variants, such as `Weapon, +1, +2, or +3`, are not offered, the variants are.
