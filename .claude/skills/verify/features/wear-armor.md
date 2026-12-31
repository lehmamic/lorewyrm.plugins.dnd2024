# Wear armor and attack

A player puts armor and a shield on and off. Armor class, actions, spells and features on the sheet follow, and a character without training sees what is wrong.

## Sub-features

- `armor-class` follows what is worn.
- `armor-training` gives disadvantage and names the reason.
- `armor-stealth` gives disadvantage on Stealth in armor that is loud, also with training, and names the armor.
- `armor-spells` rules out spells in armor without training.
- `armor-features` marks features that do not work in armor.
- `armor-unarmed` takes Martial Arts from the Unarmed Strike and makes the bonus strike unavailable.
- `armor-off` brings everything back.

## How to get to it (user POV)

- Sheet, tab `Inventory`: `Add an item`, then the switch `Equip <item>`.
- The attacks are in the tab `Actions`, the features in the tab `Features`.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 monk with Strength 12, Dexterity 16 and Wisdom 16, who has no training with armor.
His Unarmed Strike uses Dexterity with the Martial Arts die: 3 + 2 = +5 to hit, 1d6 + 3, DC 8 + 3 + 2 = 13.

- **Without armor.** Armor class 16 is 10 + 3 for Dexterity + 3 for Wisdom. The spear hits with 3 + 2 and does 1d6 + 3.

```steps
create
goto class
select "Monk"
goto background
select "Acolyte"
goto species
select "Dwarf"
goto abilities
choose "Method" "Roll"
dice "Rolled scores" 12 16 12 10 16 10
assign "Rolled scores" str=12 dex=16 con=12 int=10 wis=16 cha=10
assign "Ability Scores" cha=2 int=1
goto class
choose "Skills" "Acrobatics" "Athletics"
choose "class:monk#tool" "Alchemist’s Supplies"
goto species
choose "Languages" "Common Sign Language" "Draconic"
goto equipment
choose "class:monk#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto background
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Guidance" "Light"
choose "feat:magic-initiate-cleric#level-1-spell" "Guiding Bolt"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
value values.armorClass 16
see /Spear: 1d20\+5, 1d6\+3 piercing/ /Guiding Bolt: 1d20\+2/
gone "Armor Training" "Inactive Features"
see /### Action[^#]*- Unarmed Strike: 1d20\+5, 1d6\+3 bludgeoning/ "DC 13 STR or DEX | Range 5 ft. | * Grapple: " "| * Shove: "
see /### Bonus Action[^#]*: 1d20\+5, 1d6\+3 bludgeoning \| Range 5 ft\. \| Make one Unarmed Strike while you are unarmed/
gone "only without armor and shield"
shot without-armor actions features inventory
```

- **With leather armor and shield.** Armor class 14 is 11 + 3, the shield does not count. The spear uses Strength: 1 + 2 and 1d6 + 1, with disadvantage.
Without Martial Arts the Unarmed Strike uses Strength: 1 + 2 = +3, 1 + 1 = 2 damage, DC 8 + 1 + 2 = 11. The bonus strike stays and names the reason.

```steps
add "Leather Armor"
add "Shield"
value values.armorClass 16
equip "Leather Armor"
equip "Shield"
value values.armorClass 14
see /Spear: 2d20kl1\+3, 1d6\+1 piercing/ "No training with Leather Armor" "No training with Shield: no Armor Class bonus." "no spells can be cast"
see "Inactive Features" /Martial Arts \(only without armor and shield\)/ /Unarmored Defense \(only without armor and shield\)/
see "Guiding Bolt: —, Not possible: No training with Leather Armor"
gone /Guiding Bolt: 1d20/
see /- Unarmed Strike: 2d20kl1\+3, 2 bludgeoning/ "DC 11 STR or DEX | Range 5 ft. | * Grapple: " "| * Shove: "
see /### Bonus Action[^#]*: —, Not possible: [^|]*only without armor and shield[^|]*\| Range 5 ft\. \| Make one Unarmed Strike/
shot with-armor actions spells features inventory
locale de
see "Rüstungsklasse 14"
locale en
```

- **Off again.**

```steps
unequip "Leather Armor"
unequip "Shield"
value values.armorClass 16
see /Spear: 1d20\+5, 1d6\+3 piercing/ /- Unarmed Strike: 1d20\+5, 1d6\+3 bludgeoning/ /### Bonus Action[^#]*: 1d20\+5, 1d6\+3 bludgeoning/
gone "Inactive Features" "No training" "only without armor and shield"
```

- **Loud armor.** Padded Armor hinders Stealth on its own, on top of the missing training. Armor class 14 is 11 + 3, Stealth 3 without proficiency, Acrobatics 3 + 2 = 5.

```steps
add "Padded Armor"
equip "Padded Armor"
value values.armorClass 14
see /Stealth: 2d20kl1\+3, Disadvantage: [^\n]*Wearing Padded Armor/ /Acrobatics: 2d20kl1\+5, Disadvantage: No training with Padded Armor\n/
unequip "Padded Armor"
see /Stealth: 1d20\+3\n/
```

- **Loud armor with training.** A fighter is trained with it, so only the armor itself hinders Stealth. Armor class 14 is 11 + 2 for Dexterity 14 + 1 for `Defense`.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Orc"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 dex=1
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
add "Padded Armor"
equip "Padded Armor"
value values.armorClass 14
see /Stealth: 2d20kl1\+2, Disadvantage: Wearing Padded Armor\n/
gone "No training"
```

## Gotchas

- `add` does not put an item on. Only `equip` changes the values.
- From the first `add` on, the inventory is kept with the character and no longer follows the starting package.
- `Martial Arts` stands on the sheet with and without armor. Only the text in brackets shows that it is inactive.
- Not driven: a shield without armor, medium armor, replacing worn armor, magic items that need attunement, heavy armor below its Strength requirement.
