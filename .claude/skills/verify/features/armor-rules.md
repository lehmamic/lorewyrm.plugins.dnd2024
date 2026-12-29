# Armor rules of a content pack

A player with an entry of a content pack gets its values only while the right armor, shield and weapons are on. The sheet names what is missing for the others. The entries say this as data, and the plugin knows none of them.

## Sub-features

- `rules-medium` raises how much of the Dexterity modifier counts in Medium armor, also from a magic item.
- `rules-option` holds a condition only for the picked option of an entry, not for its other options.
- `rules-weapons` asks for no weapon, for some weapon, or for no other weapons than some kinds, also as "shield or weapon". Only equipped weapons count.
- `rules-die` gives weapons and the Unarmed Strike a fixed die.
- `rules-strike` gives the Unarmed Strike another ability or die without changing the DC of Grapple and Shove.
- `rules-bigger-die` has a bigger die only without weapon and shield, and names nothing as inactive while the small die counts.

## How to get to it (user POV)

- An entry of a content pack with `data.armorRules`, here a species trait whose pick changes after a Long Rest.
- Sheet, tab `Inventory`: `Add an item`, then the switch `Equip <item>`.
- The attacks are in the tab `Actions`, `Inactive Features` in the tab `Features & Traits`, `Inactive Item Effects` in the tab `Inventory`.

## Driving it with verify.mjs

Preconditions: launched. The pack `fixtures/content-packs/dnd-2024-armor` has invented entries. The first block builds a level 1 fighter of its Glassfolk with Strength 12 + 1 = 13, Dexterity 14 and Wisdom 16, so with the modifiers 1, 2 and 3. The Proficiency Bonus is 2.

- **Medium armor, Dexterity 14.** Glass Poise raises the maximum to 3 without a shield. The modifier is only 2, so nothing changes: a Breastplate gives 14 + 2 = 16. A fixed bonus of 1 would give 17.

```steps
pack fixtures/content-packs/dnd-2024-armor
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Archery"
choose "Skills" "Perception" "Survival"
goto background
select "Soldier"
choose "Gaming Set" "Dice"
goto species
select "Glassfolk"
choose "Languages" "Dwarvish" "Giant"
goto species
offers "Glass Art" "Glass Poise" "Glass Stride" "Glass Edge" "Glass Palm" "Glass Mind" "Glass Fists"
choose "Glass Art" "Glass Poise"
goto abilities
choose "Method" "Roll"
dice "Rolled scores" 18 16 14 12 11 10
assign "Rolled scores" str=12 dex=14 con=18 int=10 wis=16 cha=11
assign "Ability Scores" con=2 str=1
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
finish
value values.armorClass 12
add "Breastplate"
value values.armorClass 12
equip "Breastplate"
value values.armorClass 16
gone "Inactive Features"
```

- **Dexterity 18.** The modifier is 4, of which 3 count: 14 + 3 = 17. With a shield only 2 count: 14 + 2 + 2 = 18. Light armor has no limit, Leather Armor gives 11 + 4 = 15. Heavy armor counts none, Chain Mail gives 16. Without armor it is 10 + 4 = 14.

```steps
change-choices
goto abilities
assign "Rolled scores" str=12 dex=18 con=14 int=10 wis=16 cha=11
finish
value values.armorClass 17
gone "Inactive Features"
shot poise features
add "Shield"
value values.armorClass 17
equip "Shield"
value values.armorClass 18
see "Inactive Features" "Glass Poise (only without a shield)"
locale de
see "Rüstungsklasse 18" "Gläserne Haltung (nur ohne Schild)"
locale en
shot poise-shield features
unequip "Shield"
unequip "Breastplate"
value values.armorClass 14
add "Leather Armor"
equip "Leather Armor"
value values.armorClass 15
unequip "Leather Armor"
add "Chain Mail"
equip "Chain Mail"
value values.armorClass 16
unequip "Chain Mail"
equip "Breastplate"
value values.armorClass 17
```

- **From a magic item.** The Glass Buckle raises the maximum to 4, and the highest counts: 14 + 4 = 18, 1 more than with Glass Poise alone. With a shield it is 14 + 2 + 2 = 18, and neither counts. With another Glass Art and no buckle, 14 + 2 = 16.

```steps
add "Glass Buckle"
value values.armorClass 17
equip "Glass Buckle"
value values.armorClass 18
see "Armor Class: +1 (Glass Buckle)"
equip "Shield"
value values.armorClass 18
see "Inactive Item Effects" "Glass Buckle (only without a shield)"
gone "Armor Class: +1 (Glass Buckle)"
unequip "Shield"
unequip "Glass Buckle"
change "Glass Art" "Glass Stride"
value values.armorClass 16
unequip "Breastplate"
```

- **Shield or weapon.** Glass Stride adds 5 feet to the Speed of 30 with a shield, a weapon, or both. A weapon that is only carried does not count.

```steps
value values.speed.walk 30
see "Glass Stride (only with a shield or with a weapon)"
locale de
see "Gläserner Schritt (nur mit Schild oder mit Waffe)"
locale en
equip "Shield"
value values.speed.walk 35
gone "Inactive Features"
add "Club"
equip "Club"
value values.speed.walk 35
unequip "Shield"
value values.speed.walk 35
gone "Inactive Features"
unequip "Club"
value values.speed.walk 30
see "Glass Stride (only with a shield or with a weapon)"
```

- **No other weapons, and a fixed die.** Glass Edge is like the Martial Arts of a monk, but with a d8 and only while every held weapon is a Simple Melee weapon or a Light one. Attack 4 + 2 = +6, damage 1d8 + 4, DC 8 + 4 + 2 = 14. The Club does 1d8 instead of 1d4, the Shortsword 1d8 instead of 1d6.

```steps
change "Glass Art" "Glass Edge"
see "- Unarmed Strike: 1d20+6, 1d8+4 bludgeoning; DC 14 STR or DEX"
gone "Inactive Features"
equip "Club"
see "- Unarmed Strike: 1d20+6, 1d8+4 bludgeoning; DC 14 STR or DEX" "- Club: 1d20+6, 1d8+4 bludgeoning"
add "Shortsword"
equip "Shortsword"
see "- Shortsword: 1d20+6, 1d8+4 piercing" "- Unarmed Strike: 1d20+6, 1d8+4 bludgeoning; DC 14 STR or DEX"
add "Longsword"
see "- Unarmed Strike: 1d20+6, 1d8+4 bludgeoning; DC 14 STR or DEX"
gone "Inactive Features"
shot edge actions
```

- **With a Longsword.** It is neither, so the Unarmed Strike uses Strength again: 1 + 2 = +3, 1 + 1 = 2, DC 8 + 1 + 2 = 11. The Club does 1d4 + 1. The Shortsword has Finesse and keeps Dexterity: +6, 1d6 + 4.

```steps
equip "Longsword"
see "- Unarmed Strike: 1d20+3, 2 bludgeoning; DC 11 STR or DEX" "- Club: 1d20+3, 1d4+1 bludgeoning" "- Shortsword: 1d20+6, 1d6+4 piercing" /- Longsword: 1d20\+3, 1d8\+1 slashing/
see "Glass Edge (only without armor and shield and without weapons other than Simple Melee weapons or Martial Melee weapons (Light))"
locale de
see "Gläserne Schneide (nur ohne Rüstung und Schild und ohne andere Waffen als einfache Nahkampfwaffen oder Nahkampf-Kriegswaffen (Leicht))"
locale en
shot edge-longsword actions features
unequip "Longsword"
see "- Unarmed Strike: 1d20+6, 1d8+4 bludgeoning; DC 14 STR or DEX"
equip "Shield"
see "- Unarmed Strike: 1d20+3, 2 bludgeoning; DC 11 STR or DEX"
unequip "Shield"
unequip "Shortsword"
unequip "Club"
```

- **Dexterity for the attack, not for the DC.** Glass Palm attacks with 4 + 2 = +6 and does 1d6 + 4. The DC stays at 8 + 1 + 2 = 11 with Strength. With a shield everything is normal: +3 and 2 damage.

```steps
change "Glass Art" "Glass Palm"
see "- Unarmed Strike: 1d20+6, 1d6+4 bludgeoning; DC 11 STR or DEX"
gone "Inactive Features"
shot palm actions
equip "Shield"
see "- Unarmed Strike: 1d20+3, 2 bludgeoning; DC 11 STR or DEX" "Glass Palm (only without a shield)"
shot palm-shield actions features
locale de
see "- Waffenloser Angriff: 1d20+3, 2 Wucht" "Gläserne Hand (nur ohne Schild)"
locale en
unequip "Shield"
```

- **Wisdom and a d8.** Glass Mind attacks with 3 + 2 = +5 and does 1d8 + 3, the DC stays at 11. In armor it does not count.

```steps
change "Glass Art" "Glass Mind"
see "- Unarmed Strike: 1d20+5, 1d8+3 bludgeoning; DC 11 STR or DEX"
gone "Inactive Features"
equip "Leather Armor"
see "- Unarmed Strike: 1d20+3, 2 bludgeoning; DC 11 STR or DEX" "Glass Mind (only without armor)"
locale de
see "Gläserner Geist (nur ohne Rüstung)"
locale en
unequip "Leather Armor"
```

- **A bigger die with empty hands.** Glass Fists does 1d10 + 1 without weapon and shield, else 1d4 + 1. Attack +3 and DC 11 stay. The strike as a Bonus Action follows. The small die counts in its place, so nothing is inactive.

```steps
change "Glass Art" "Glass Fists"
see "- Unarmed Strike: 1d20+3, 1d10+1 bludgeoning; DC 11 STR or DEX" /### Bonus Action[^#]*- Glass Jab: 1d20\+3, 1d10\+1 bludgeoning/
shot fists actions
equip "Club"
see "- Unarmed Strike: 1d20+3, 1d4+1 bludgeoning; DC 11 STR or DEX" /### Bonus Action[^#]*- Glass Jab: 1d20\+3, 1d4\+1 bludgeoning/
equip "Shield"
see "- Unarmed Strike: 1d20+3, 1d4+1 bludgeoning; DC 11 STR or DEX"
gone "Inactive Features" "Not available" "Not possible"
shot fists-both actions features
unequip "Club"
see "- Unarmed Strike: 1d20+3, 1d4+1 bludgeoning; DC 11 STR or DEX"
unequip "Shield"
see "- Unarmed Strike: 1d20+3, 1d10+1 bludgeoning; DC 11 STR or DEX"
```

- **A strong character with Glass Palm.** Strength 18 + 1 = 19 is better than Dexterity 14, so the attack is 4 + 2 = +6 and the DC 8 + 4 + 2 = 14. The die goes only with Dexterity: 1d6 + 2 is 5.5 on average and beats 1 + 4 = 5. With Dexterity 10, 1d6 is 3.5, so the 5 stay.

```steps
change "Glass Art" "Glass Palm"
change-choices
goto abilities
assign "Rolled scores" str=18 dex=14 con=12 int=10 wis=16 cha=11
finish
see "- Unarmed Strike: 1d20+6, 1d6+2 bludgeoning; DC 14 STR or DEX"
change-choices
goto abilities
assign "Rolled scores" str=18 dex=10 con=14 int=12 wis=16 cha=11
finish
see "- Unarmed Strike: 1d20+6, 5 bludgeoning; DC 14 STR or DEX"
```

- **Only one option.** The Glasswalkers pick two of three Glass Ways. Pane gives 10 feet and an action only without armor, Shard 5 feet and an action always: 30 + 10 + 5 = 45. In Leather Armor 30 + 5 = 35, and only the action of Pane is not available.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Archery"
choose "Skills" "Perception" "Survival"
goto background
select "Soldier"
choose "Gaming Set" "Dice"
goto species
select "Glasswalkers"
choose "Languages" "Dwarvish" "Giant"
goto species
choose "Glass Ways" "Pane" "Shard"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 dex=1
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
finish
value values.speed.walk 45
see "- Pane Leap: " "- Shard Step: "
gone "Inactive Features" "Not available" "- Bead Roll"
add "Leather Armor"
equip "Leather Armor"
value values.speed.walk 35
see "Glass Ways: Pane (only without armor)" /- Pane Leap: [^\n]*Not available: only without armor/
gone /- Shard Step: [^\n]*Not available/
shot ways-armor actions features
locale de
see "Gläserne Wege: Scheibe (nur ohne Rüstung)" /- Scheibensprung: [^\n]*Nicht verfügbar: nur ohne Rüstung/
locale en
```

- **The other options in the same armor.** Without Pane the condition does not exist: 30 + 5 = 35, and nothing is inactive.

```steps
change "Glass Ways" "Shard" "Bead"
value values.speed.walk 35
see "- Shard Step: " "- Bead Roll: "
gone "Inactive Features" "Not available" "- Pane Leap"
shot ways-others actions features
unequip "Leather Armor"
value values.speed.walk 35
```

## Gotchas

- Items count only after `equip`. A second armor does not replace the first, so take it off before.
- `change` works here because the traits of the pack allow a change after a Long Rest. Most picks do not.
- Without a better ability or die, a rule for the Unarmed Strike changes nothing. That is not an inactive feature.
- The Unarmed Strike shows the better average, not the bigger die.
- Not driven: the server, the printed sheet, and the SRD entries, which keep their rules. [Wear armor and attack](wear-armor.md) proves those.
