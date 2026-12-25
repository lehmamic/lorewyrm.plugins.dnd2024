# Weapon masteries and actions

A player finds everything the character can do in one list, reads what each chosen weapon mastery does, and picks other weapons after a Long Rest.

## Sub-features

- `actions-weapons` lists each equipped weapon with its chosen mastery and the explanation.
- `actions-unarmed` lists the Unarmed Strike with attack, damage, Grapple and Shove.
- `actions-general` lists the actions of the rules under their group.
- `actions-uses` shows the limited actions of class and species with their uses.
- `mastery-list` lists every chosen weapon among the features, also one that is not carried.
- `mastery-change` swaps the weapons of a finished character and refuses what the rules do not allow.
- `mastery-levels` tells several mastery choices apart by their level.

## How to get to it (user POV)

- Sheet, tab `Actions`: the list of actions. Tab `Features`: `Weapon Masteries`.
- `Change choices` on the sheet, or the offer after a Long Rest.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 dwarf fighter with Strength 17.

- **The actions of level 1.** Attacks are 3 for Strength + 2 = +5. The Unarmed Strike does 1 + 3 = 4, its DC is 8 + 3 + 2 = 13. The Flail is carried with Sap, the Longbow is not carried and only listed.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
assign "Ability Scores" str=2 con=1
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
goto skills
choose "Skills" "Perception" "Survival"
choose "Gaming Set" "Dice"
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
finish
see "- Greatsword: 1d20+5, 2d6+3 slashing | Heavy, Two-Handed, Graze | If your attack roll with the weapon misses"
see "- Flail: 1d20+5, 1d8+3 bludgeoning | Sap | A creature you hit with the weapon has Disadvantage"
see "- Unarmed Strike: 1d20+5, 4 bludgeoning" "- Grapple: DC 13 STR or DEX" "- Shove: DC 13 STR or DEX"
see "- Dash: " "- Dodge: " "- Utilize: " /### Reaction\n- Opportunity Attack: /
see /### Bonus Action[^#]*- Second Wind: Second Wind 2\/2 \|/ /### Bonus Action[^#]*- Stonecunning: Stonecunning 2\/2 \|/
see "Weapon Masteries: Greatsword (Graze):" /Longbow \(Slow\): When you hit a creature/
gone "bonus-action" "(Nick)"
shot level-1 actions features
```

- **One weapon swapped.** A dagger does 1d4 + 3. It has Nick and is light, so the extra attack of the Light property appears as a Bonus Action.

```steps
changeable
answer "Weapon Mastery (dnd-2024:class:fighter#weapon-mastery-1): Flail, Greatsword, Longbow"
lacks "Fighting Style"
refuses-change "Weapon Mastery" "Flail" "Flail" "Greatsword"
refuses-change "Weapon Mastery" "Flail" "Greatsword"
refuses-change "Fighting Style" "Archery"
add "Dagger"
equip "Dagger"
see /- Dagger: 1d20\+5, 1d4\+3 piercing \| Finesse, Light, Thrown \(20\/60 ft\.\)\n/
gone "You can make the extra attack of the Light property"
change "Weapon Mastery" "Dagger" "Greatsword" "Longbow"
see /- Dagger: 1d20\+5, 1d4\+3 piercing \| [^|]*Nick \| You can make the extra attack of the Light property/
see /### Bonus Action[^#]*Light/ "Dagger (Nick):"
gone "Flail (Sap)" "- Flail: 1d20+5, 1d8+3 bludgeoning | Sap"
locale de
see "Dolch (Einkerben):" "### Bonusaktion" "- Waffenloser Angriff: 1d20+5, 4 Wucht"
shot swapped-german actions
locale en
```

- **All three swapped.** The text of the feature allows a fighter one change, the sheet does not count.

```steps
change "Weapon Mastery" "Shortsword" "Warhammer" "Maul"
see "Shortsword (Vex):" "Warhammer (Push):" "Maul (Topple):"
gone "Dagger (Nick)" "Greatsword (Graze)" "Longbow (Slow)"
```

- **Level 4, a second choice.** The labels name their level, and a weapon of the first choice is refused in the second. Second Wind has 3 uses from level 4.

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
answer "Weapon Mastery (Level 1) (dnd-2024:class:fighter#weapon-mastery-1): Shortsword, Warhammer, Maul" "Weapon Mastery (Level 4) (dnd-2024:class:fighter#weapon-mastery-4): Longsword"
refuses-change "Weapon Mastery (Level 4)" "Maul"
change "Weapon Mastery (Level 4)" "Greataxe"
see "Greataxe (Cleave):" /Second Wind 3\/3/
gone "Longsword (Sap)"
shot level-4 actions features
```

## Gotchas

- `change` takes all weapons of the choice, not only the new one.
- Only a choice that the app offers to change is accepted, and only on a finished character.
- A new item of a weapon keeps the mastery of the weapon, but the action is there only while it is equipped.
- Not driven: barbarian, paladin, ranger and rogue, species options, a mastery of a content pack, and the printed sheet.
