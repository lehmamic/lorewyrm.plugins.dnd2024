# Magic items

A player puts on a magic item, attunes to it, and sees the changed values and where they come from.

## Sub-features

- `magic-attuned` counts an item only while it is equipped and, if it needs that, attuned.
- `magic-scores` sets an ability score to at least a number and does not lower a higher one, or raises it, also on top of another item.
- `magic-conditions` counts the Bracers of Defense only without armor and shield, and takes the best Armor Class of the Robe of the Archmagi.
- `magic-saves` shows Advantage on saving throws with the item that gives it.
- `magic-weapons` attacks with weapons that have a bonus, damage, or properties of their own.
- `magic-sources` names the item at each value, and the reason of each item without effect.
- `magic-by-hand` keeps a value that the player set.
- `magic-charges` counts the charges of each copy while it works, shows how many an action spends, and the rule for refilling them.
- `magic-kinds` puts one form of an item on, such as armor of one resistance or a horn of one metal.

## How to get to it (user POV)

- Sheet, tab `Inventory`: `Add an item`, the switch `Equip <item>`, the attunement switch, and the section `Inactive Item Effects`.
- Sheet, the section `Magic Item Effects` beside the abilities, and every value that an item changes.
- The attacks are in the tab `Actions`, and so are the charges, under the actions that spend them.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 orc fighter with Strength 17, Dexterity 14 and Wisdom 12, who takes only gold.

- **Character.**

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
finish
value values.armorClass 12
gone "Magic Item Effects" "Inactive Item Effects"
```

- **Equipped and attuned.** The Ring of Protection adds 1 to the Armor Class, 12 + 1, and to every saving throw, Wisdom 1 + 1.

```steps
add "Ring of Protection"
equip "Ring of Protection"
value values.armorClass 12
value values.save.wis 1
see "Ring of Protection (not attuned)"
gone /- Ring of Protection: *$/m
attune "Ring of Protection"
value values.armorClass 13
value values.save.wis 2
see "Armor Class: +1 (Ring of Protection)" "Saving Throws: +1 (Ring of Protection)"
gone "not attuned"
unequip "Ring of Protection"
value values.armorClass 12
value values.save.wis 1
gone "Magic Item Effects"
equip "Ring of Protection"
```

- **A score of 19.** The gauntlets set Strength 17 to 19, so the saving throw is 4 + 2 for proficiency + 1 for the ring = 7. Hill giants give 21.

```steps
add "Gauntlets of Ogre Power"
equip "Gauntlets of Ogre Power"
value values.str 17
attune "Gauntlets of Ogre Power"
value values.str 19
value values.save.str 7
value values.carryingCapacity 285
see "Strength: 19 (Gauntlets of Ogre Power)"
add "Belt of Giant Strength (hill)"
equip "Belt of Giant Strength (hill)"
attune "Belt of Giant Strength (hill)"
value values.str 21
see "Strength: 21 (Belt of Giant Strength (hill))"
gone "Strength: 19"
```

- **Three places.** A fourth item is refused.

```steps
add "Bracers of Defense"
refuses-attune "Bracers of Defense" "You are already attuned to as many items as you can be."
unattune "Belt of Giant Strength (hill)"
attune "Bracers of Defense"
value values.str 19
```

- **A condition.** The bracers add 2 without armor and shield: 12 + 1 + 2 = 15. A shield gives 12 + 1 + 2, leather armor 11 + 2 + 1 = 14, both without the bracers.

```steps
equip "Bracers of Defense"
value values.armorClass 15
see "Bracers of Defense)"
add "Shield"
equip "Shield"
value values.armorClass 15
see "Bracers of Defense (only without armor and shield)"
unequip "Shield"
add "Leather Armor"
equip "Leather Armor"
value values.armorClass 14
unequip "Leather Armor"
value values.armorClass 15
```

- **Set by hand.** The number of the player wins, and the text does not explain it with an item.

```steps
override armorClass 11
value values.armorClass 11
gone "Armor Class: +"
override armorClass off
value values.armorClass 15
```

- **No attunement needed.** The goggles need only to be worn. The Cloak of Elvenkind needs attunement, which has no place left.

```steps
gone "Darkvision: +60"
add "Goggles of Night"
equip "Goggles of Night"
see "Darkvision: +60 ft. (Goggles of Night)"
add "Cloak of Elvenkind"
equip "Cloak of Elvenkind"
see "Cloak of Elvenkind (not attuned)"
gone "Stealth: Advantage"
unattune "Ring of Protection"
attune "Cloak of Elvenkind"
see "Stealth: Advantage (Cloak of Elvenkind)"
shot magic _start inventory
locale de
see "Wirkung magischer Gegenstände" "Heimlichkeit: Vorteil" "Inaktive Wirkungen von Gegenständen" "(nicht eingestimmt)"
locale en
```

- **Weapons.** With Strength 19 the Vicious Longsword hits with 4 + 2 = 6 and adds 2d6. The Sun Blade hits with 4 + 2 + 2 = 8 and does 1d8 + 4 + 2 radiant once it is
  attuned. Before, it is a Longsword: 1d20+6, 1d8+4 slashing.

```steps
add "Vicious Weapon (Longsword)"
equip "Vicious Weapon (Longsword)"
see /Vicious Weapon \(Longsword\): 1d20\+6, 1d8\+4 slashing/ "2d6 slashing"
add "Sun Blade"
equip "Sun Blade"
see /Sun Blade: 1d20\+6, 1d8\+4 slashing/ "Sun Blade (not attuned)"
unattune "Cloak of Elvenkind"
attune "Sun Blade"
see /Sun Blade: 1d20\+8, 1d8\+6 radiant/
shot weapons actions
```

- **Who can attune.** The robe is only for a Sorcerer, Warlock, or Wizard, so it does nothing for the fighter.

```steps
add "Robe of the Archmagi"
equip "Robe of the Archmagi"
refuses-attune "Robe of the Archmagi" "Attunement only by"
see "Robe of the Archmagi (attunement not possible)"
value values.armorClass 14
```

- **A wizard with the robe.** Intelligence 17 gives +3, Dexterity 14 gives +2. The robe gives 15 + 2 = 17, a save DC of 8 + 2 + 3 + 2 = 15 and an attack of 2 + 3 + 2 = 7.

```steps
create
goto class
select "Wizard"
choose "Skills" "Insight" "Investigation"
goto background
select "Sage"
goto species
select "Orc"
choose "Languages" "Dwarvish" "Elvish"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=15 wis=12 cha=10
assign "Ability Scores" int=2 con=1
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:wizard#equipment" "55 GP"
choose "background:sage#equipment" "50 GP"
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mending"
choose "Level 1 Spell" "Sleep"
choose "Spellcasting Ability" "Intelligence"
choose "class:wizard#cantrips-1" "Fire Bolt" "Mage Hand" "Message"
choose "class:wizard#spellbook-1" "Alarm" "Burning Hands" "Charm Person" "Detect Magic" "Feather Fall" "Mage Armor"
choose "Prepared Spells" "Alarm" "Burning Hands" "Charm Person" "Detect Magic"
finish
value values.armorClass 12
value values.spellSaveDc 13
value values.spellAttack 5
add "Robe of the Archmagi"
equip "Robe of the Archmagi"
value values.armorClass 12
attune "Robe of the Archmagi"
value values.armorClass 17
value values.spellSaveDc 15
value values.spellAttack 7
see /Fire Bolt: 1d20\+7/ "Armor Class: 17 (Robe of the Archmagi)"
add "Leather Armor"
equip "Leather Armor"
value values.armorClass 13
value values.spellSaveDc 15
see "Robe of the Archmagi (only without armor)"
unequip "Leather Armor"
shot robe _start spells
```

- **One form of an item.** The fighter again. Armor of Resistance is one item for each armor and damage type, and counts like the armor. It gives the resistance only
  when it is worn and attuned: Chain Mail has Armor Class 16. A form of another item has the rarity of its own.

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
finish
add "Armor of Resistance (Chain Mail, Fire)"
equip "Armor of Resistance (Chain Mail, Fire)"
value values.armorClass 16
gone "Resistance to Fire"
attune "Armor of Resistance (Chain Mail, Fire)"
see "Resistances: Resistance to Fire" "Magic Item Effects: Resistance to Fire (Armor of Resistance (Chain Mail, Fire))"
add "Horn of Valhalla (Iron)"
add "Potion of Healing (greater)"
see "Horn of Valhalla (Iron)" "Potion of Healing (greater)"
shot kinds _start inventory
locale de
see "Rüstung der Resistenz (Kettenpanzer, Feuer)" "Trank der Mächtigen Heilung"
locale en
```

- **Two items on one score, and a raise.** The gauntlets set Strength 17 to 19, and the Hammer of Thunderbolts adds 4 to the score of the gauntlets: 23.
  The Belt of Dwarvenkind raises Constitution 14 by 2. Three places are taken, so the mantle has to go first.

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
finish
add "Gauntlets of Ogre Power"
equip "Gauntlets of Ogre Power"
attune "Gauntlets of Ogre Power"
value values.str 19
add "Hammer of Thunderbolts (Warhammer)"
equip "Hammer of Thunderbolts (Warhammer)"
attune "Hammer of Thunderbolts (Warhammer)"
value values.str 23
gone "Advantage on Saving Throws"
add "Mantle of Spell Resistance"
equip "Mantle of Spell Resistance"
attune "Mantle of Spell Resistance"
see "Advantage on Saving Throws: against spells (Mantle of Spell Resistance)"
unattune "Mantle of Spell Resistance"
add "Belt of Dwarvenkind"
equip "Belt of Dwarvenkind"
value values.con 14
attune "Belt of Dwarvenkind"
value values.con 16
```

- **Charges.** A wizard, because two of the items are only for a spellcaster or a class. The Wand of Magic Missiles needs no attunement and has 7 charges from the
  moment it is equipped. A second one has 7 of its own: 3 spent from the first leave 4 there and 7 here, and taking off the first leaves the second as it was.
  The Wand of Fireballs has no counter before it is attuned. The Staff of Fire has 10 charges, and its dearest spell costs 4. No counter names a rest, so
  no rest fills one, and the rule stands in the text of the action. The driver does not play a rest.

```steps
create
goto class
select "Wizard"
choose "Skills" "Insight" "Investigation"
goto background
select "Sage"
goto species
select "Orc"
choose "Languages" "Dwarvish" "Elvish"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=15 wis=12 cha=10
assign "Ability Scores" int=2 con=1
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:wizard#equipment" "55 GP"
choose "background:sage#equipment" "50 GP"
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mending"
choose "Level 1 Spell" "Sleep"
choose "Spellcasting Ability" "Intelligence"
choose "class:wizard#cantrips-1" "Fire Bolt" "Mage Hand" "Message"
choose "class:wizard#spellbook-1" "Alarm" "Burning Hands" "Charm Person" "Detect Magic" "Feather Fall" "Mage Armor"
choose "Prepared Spells" "Alarm" "Burning Hands" "Charm Person" "Detect Magic"
finish
add "Wand of Magic Missiles"
gone "Charges"
equip "Wand of Magic Missiles"
value resources.charges.wandOfMagicMissiles.max 7
see /Wand of Magic Missiles: 1–3 charges \| Charges 7\/7 \|.*Regains 1d6 \+ 1 charges daily at dawn/
add "Wand of Magic Missiles"
equip "Wand of Magic Missiles" 2
value resources.charges.wandOfMagicMissiles.copy2.max 7
play charges.wandOfMagicMissiles=3
see /Wand of Magic Missiles \(1\): 1–3 charges \| Charges 4\/7/ /Wand of Magic Missiles \(2\): 1–3 charges \| Charges 7\/7/
unequip "Wand of Magic Missiles" 1
see /Wand of Magic Missiles: 1–3 charges \| Charges 7\/7/
gone "Charges 4/7"
equip "Wand of Magic Missiles" 1
see "Charges 4/7"
add "Wand of Fireballs"
equip "Wand of Fireballs"
gone /Wand of Fireballs: 1–3 charges/
attune "Wand of Fireballs"
value resources.charges.wandOfFireballs.max 7
see /Wand of Fireballs: 1–3 charges \| Charges 7\/7/
add "Staff of Fire"
equip "Staff of Fire"
attune "Staff of Fire"
value resources.charges.staffOfFire.max 10
see /Staff of Fire: Spells: 1–4 charges \| Charges 10\/10/
shot charges actions
locale de
see /1–3 Ladungen \| Ladungen 4\/7/ "Erhält täglich im Morgengrauen 1W6+1 Ladungen zurück."
locale en
unequip "Staff of Fire"
gone "Charges 10/10"
```

## Gotchas

- Proficiencies, languages, a die for initiative, a bonus for the spells of one class, and disadvantage with other weapons are
  not driven: no item of the SRD pack has these rules. `src/item-rules.test.ts` covers them. To see one, write a content pack with an invented item
  outside of the repository and load it with `pack`.
- `refuses-attune` shows that the app says no. A character that is attuned to too many items anyway is covered by `src/magic-items.test.ts`.
- The numbers of `Goggles of Night` depend on the species: an orc has Darkvision 120 ft., and the goggles add 60.
- Not driven: Thief level 13 with four items, two copies that need attunement, and most items. `src/magic-items.test.ts` and `src/item-charges.test.ts` cover
  them, and `src/charged-items.test.ts` looks at the charges of every item.
