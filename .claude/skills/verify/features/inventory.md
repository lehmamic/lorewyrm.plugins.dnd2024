# The inventory

A player carries items, puts them on, attunes to magic items, and reads kind, price and short notes for each of them.

## Sub-features

- `inventory-rows` counts equal items in rows of their own once.
- `inventory-attune` offers attunement only for items that require it, with three places, or more when a feature gives them, and no two of the same item.
- `inventory-lock` names who can attune when the character does not qualify, also while the item is attuned.
- `inventory-unpack` unpacks a pack that was added later and raises what is carried already.
- `inventory-views` shows kind, price and notes in English and German.
- `inventory-weight` shows the weight of each item, what the character carries, and the carrying capacity by Strength and size.
- `inventory-magic` equips the +1, +2, and +3 variants of weapons, armor, shields, and ammunition. What other magic items change is in [Magic items](magic-items.md).
- `inventory-coins` shows the coins of the starting equipment and background, without what [the shop](shop.md) took.
- `inventory-focus` shows which staves and other items serve the character as a Spellcasting Focus, and uses a focus staff as a Quarterstaff.
- `item-facts` puts the facts of an item at the head of its text, and the matching weapons at the end of a magic weapon.

## How to get to it (user POV)

- Sheet, tab `Inventory`: `Add an item`, the switch `Equip <item>`, and the attunement switch of an item.
- The button `Unpack` at a pack.
- The attacks are in the tab `Actions`.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 orc fighter with Strength 17 and Dexterity 14, who takes only gold, so the inventory is empty.

- **Character.** The coins are 155 of the class + 50 of the background = 205 GP.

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
value values.armorClass 12
value values.gold 205
see "## Coins"
```

- **Carrying capacity.** A Medium character carries Strength × 15 lb.: 17 × 15 = 255. A Goliath counts as one size larger: 17 × 30 = 510.

```steps
value values.carryingCapacity 255
gone "Weight (lb.)"
```

- **Two equal armors.** Without armor the Armor Class is 10 + 2 = 12. Leather armor gives 11 + 2, and `Defense` adds 1: 14. Two rows are never on together: of the rows
  that are switched on, the plugin keeps the first.

```steps
add "Leather Armor"
add "Leather Armor"
value values.armorClass 12
equip "Leather Armor" 1
value values.armorClass 14
unequip "Leather Armor" 1
equip "Leather Armor" 2
value values.armorClass 14
equip "Leather Armor" 1
value values.armorClass 14
unequip "Leather Armor" 1
unequip "Leather Armor" 2
value values.armorClass 12
equip "Leather Armor" 1
value values.armorClass 14
```

- **Two equal weapons.** The dagger hits with Strength 3 + 2 proficiency and does 1d4 + 3. Its attack is there once, with one or both equipped.

```steps
add "Dagger"
add "Dagger"
gone /Dagger: 1d20/
equip "Dagger" 1
see /Dagger: 1d20\+5, 1d4\+3 piercing/
gone /Dagger: 1d20[\s\S]*Dagger: 1d20/
unequip "Dagger" 1
equip "Dagger" 2
see /Dagger: 1d20\+5, 1d4\+3 piercing/
equip "Dagger" 1
see /Dagger: 1d20\+5, 1d4\+3 piercing/
gone /Dagger: 1d20[\s\S]*Dagger: 1d20/
```

- **Attunement.** Three places, no two of the same, and nothing for an item that does not ask for it. None of the items is equipped, so they change no values.

```steps
add "Cloak of Protection"
add "Cloak of Protection"
add "Ring of Protection"
add "Belt of Dwarvenkind"
add "Amulet of Health"
add "Bag of Holding"
add "Dwarven Thrower"
add "Staff of the Magi"
value resources.attunement.max 3
refuses-attune "Dwarven Thrower" "Attunement only by: Dwarf or a creature attuned to “Belt of Dwarvenkind”."
refuses-attune "Staff of the Magi" "Attunement only by: Sorcerer, Warlock or Wizard."
refuses-attune "Bag of Holding" "offers no Attunement"
attune "Cloak of Protection" 1
refuses-attune "Cloak of Protection" "You cannot attune to two copies of the same item." 2
attune "Ring of Protection"
attune "Belt of Dwarvenkind"
refuses-attune "Amulet of Health" "You are already attuned to as many items as you can be."
value values.armorClass 14
value values.save.str 5
see "Cloak of Protection ×1 (attuned)" "Belt of Dwarvenkind ×1 (attuned)"
gone "Dwarf or a creature"
```

- **The other item.** With the belt attuned the thrower is open. Without it the lock is back, also on the attuned thrower.

```steps
unattune "Ring of Protection"
attune "Dwarven Thrower"
see "Dwarven Thrower ×1 (attuned)"
unattune "Belt of Dwarvenkind"
see "Dwarven Thrower ×1 (attuned) (locked: Attunement only by: Dwarf or a creature attuned to “Belt of Dwarvenkind”.)"
unattune "Dwarven Thrower"
refuses-attune "Dwarven Thrower" "Belt of Dwarvenkind"
attune "Ring of Protection"
```

- **The rows and notes.** The picture shows kind, price and notes of armor, weapons, gear, tools and magic items, the attunement and the lock.
  Every row except the own item has a kind, in the text sheet in brackets. The Arrow and the Holy Symbol have no price. The wand names its three rarities.

```steps
add "Chain Mail"
add "Shield"
add "Longsword"
add "Longbow"
add "Thieves’ Tools"
add "item:potion-of-healing"
add "Arrow"
add "Holy Symbol"
add "Wand of the War Mage, +1, +2, or +3"
add-own "Lucky coin"
see "Lucky coin ×1" "Leather Armor ×1 (equipped)" "Arrow ×1 [Ammunition]" "Holy Symbol ×1 [Adventuring Gear]" "Wand of the War Mage, +1, +2, or +3 ×1 (locked: Attunement only by: spellcaster.) [Wand]"
shot inventory inventory
locale de
see "Zwergischer Wurfhammer ×1 (locked: Einstimmung nur durch: Zwerg oder ein Wesen, das auf „Zwergischer Gürtel“ eingestimmt ist.)" "Stab der Magier ×1 (locked: Einstimmung nur durch: Zauberer, Hexenmeister oder Magier.)" "Pfeil ×1 [Geschosse]" "Heiliges Symbol ×1 [Abenteurerausrüstung]"
locale en
```

- **Weight.** In lb.: 2 Leather Armors 20, 2 Daggers 2, Bag of Holding 5, Dwarven Thrower 5 as a Warhammer, Staff of the Magi 4 as a Quarterstaff, Chain Mail 55, Shield 6, Longsword 3,
  Longbow 2, Thieves’ Tools 1, Potion of Healing 1/2, Arrow 1/20. The other items have no weight in the SRD. Together 103.55.

```steps
see "Weight (lb.): 103.55/255"
locale de
see "Gewicht (Pfund): 103.55/255"
locale en
```

- **Packs.** A pack that is added stays one item until it is unpacked. The torch that is carried already is raised by the 10 of the Explorer's Pack: 11.
  The Scholar's Pack brings 10 flasks of Oil on top of the 2: 12. The second Priest's Pack stays, with the parts of one pack beside it.
  Unpacked, a pack weighs as much as before: 103.55 + torch 1 + 55 + 22 + 2 × 29 = 239.55.

```steps
add "Torch"
add "Explorer’s Pack"
see "Explorer’s Pack ×1" "Torch ×1"
unpack "Explorer’s Pack"
gone "Explorer’s Pack"
see "Torch ×11" "Backpack ×1" "Bedroll ×1" "Oil ×2" "Rations ×10" "Rope ×1" "Tinderbox ×1" "Waterskin ×1"
add "Scholar’s Pack"
unpack "Scholar’s Pack"
see "Oil ×12" "Backpack ×2" "Tinderbox ×2" "Parchment ×10" "Book ×1" "Ink ×1" "Ink Pen ×1" "Lamp ×1"
add "Priest’s Pack"
add "Priest’s Pack"
unpack "Priest’s Pack" 1
see "Priest’s Pack ×1" "Holy Water ×1" "Rations ×17" "Blanket ×1" "Robe ×1" "Weight (lb.): 239.55/255"
shot packs inventory
locale de
see "Fackel ×11" "Priesterausrüstung ×1" "Rationen"
locale en
```

- **The texts of the items.** The app shows the facts at the head of a text on the page, and the first four in the popover. The app converts lb. and ft.

```steps
text "Dagger"
answer "**Category:** Simple Melee weapon" "**Damage:** 1d4 Piercing" "**Properties:** Finesse, Light, Thrown (20/60 ft.)" "**Mastery:** Nick" "**Weight:** 1 lb." "**Price:** 2 GP"
text "Plate Armor"
answer "**Armor Class:** 18" "**Strength:** Str 15" "**Stealth:** Disadvantage" "**Weight:** 65 lb." "**Price:** 1,500 GP"
text "Arrow"
answer "**Weight:** 1 lb. per 20" "**Price:** 1 GP per 20"
text "Thieves’ Tools"
answer "**Ability:** Dexterity" "**Weight:** 1 lb." "**Price:** 25 GP" "**Utilize:** Pick a lock"
text "Berserker Axe"
answer "**Type:** Weapon (Battleaxe, Greataxe, or Halberd)" "**Rarity:** Rare" "**Attunement:** Yes" "**Matching Weapons**" "| [Halberd](entry:dnd-2024:weapon:halberd) | 1d10 Slashing | Heavy, Reach, Two-Handed | Cleave | 6 lb. |"
lacks "[Longsword]"
text "Weapon, +1, +2, or +3"
answer "**Rarity:** Uncommon (+1), Rare (+2), or Very Rare (+3)"
lacks "Matching Weapons"
locale de
text "Dolch"
answer "**Schaden:** 1W4 Stichschaden" "Wurfwaffe (20/60 Fuß)" "**Gewicht:** 1 Pfund"
locale en
```

- **A Goliath.** The same fighter as a Goliath carries twice as much.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Goliath"
choose "Giant Ancestry" "Cloud’s Jaunt"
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
value values.carryingCapacity 510
```

- **Magic weapons.** The same Goliath has Strength 17 (+3), Dexterity 14 (+2) and proficiency 2. `Dagger +1` hits with 3 + 2 + 1 = 6 and does 1d4 + 3 + 1.
  `Greatsword +2` hits with 3 + 2 + 2 = 7, does 2d6 + 5, and has the mastery Graze that was chosen for the Greatsword.

```steps
add "Dagger +1"
gone /Dagger \+1: 1d20/
equip "Dagger +1"
see /Dagger \+1: 1d20\+6, 1d4\+4 piercing/
add "Greatsword +2"
equip "Greatsword +2"
see /Greatsword \+2: 1d20\+7, 2d6\+5 slashing/ "Graze"
```

- **Magic armor and shield.** `Chain Mail +1` gives 16 + 1, and `Defense` 1: 18. `Shield +2` adds 2 + 2: 22. Of two armors that are on, the first row stays.

```steps
value values.armorClass 12
add "Chain Mail +1"
equip "Chain Mail +1"
value values.armorClass 18
add "Shield +2"
equip "Shield +2"
value values.armorClass 22
add "Plate Armor"
equip "Plate Armor"
value values.armorClass 22
unequip "Chain Mail +1"
unequip "Shield +2"
```

- **Magic ammunition.** The Longbow hits with 2 + 2 = 4 and does 1d8 + 2. `Arrow +1` adds 1 to both while it is equipped, and `Longbow +1` one more.
  With two kinds equipped only the higher bonus counts, and only that kind is marked.

```steps
add "Longbow"
equip "Longbow"
see /Longbow: 1d20\+4, 1d8\+2 piercing/
add "Arrow +1"
see /Longbow: 1d20\+4, 1d8\+2 piercing/
equip "Arrow +1"
see /Longbow: 1d20\+5, 1d8\+3 piercing/ "| * Arrow +1: "
add "Longbow +1"
equip "Longbow +1"
see /Longbow \+1: 1d20\+6, 1d8\+4 piercing/
add "Arrow +2"
equip "Arrow +2"
see /Longbow: 1d20\+6, 1d8\+4 piercing/ "| * Arrow +2: "
gone "| * Arrow +1: "
unequip "Arrow +2"
shot magic-variants inventory actions
```

- **The texts of the variants.** Prices are the value of the rarity plus the price of the base: 400 + 2, and 4,000 + 1,500 as in the example of the SRD.

```steps
text "Dagger +1"
answer "**Type:** Weapon (Dagger)" "**Rarity:** Uncommon" "**Damage:** 1d4 + 1 Piercing" "**Attack Rolls:** +1" "**Mastery:** Nick" "**Weight:** 1 lb." "**Price:** 402 GP"
text "Plate Armor +1"
answer "**Rarity:** Rare" "**Armor Class:** 19" "**Strength:** Str 15" "**Stealth:** Disadvantage" "**Price:** 5,500 GP"
text "Arrow +1"
answer "**Attack and Damage Rolls:** +1" "**Weight:** 1 lb. per 20" "**Price:** 200 GP per 10"
locale de
text "Dolch +1"
answer "**Seltenheit:** Ungewöhnlich" "**Schaden:** 1W4 + 1 Stichschaden" "**Preis:** 402 GM"
locale en
```

- **A row of a content pack.** A row shows only the properties that the view of `pack.json` labels.

```steps
pack fixtures/content-packs/dnd-2024-equipment
add "Tide Glaive"
row "Tide Glaive"
answer "Price: 300 GP" "Damage: 3d6 Cold" "Properties: Reach" "Versatile: 2d10" "Mastery: Sap"
lacks "Tide-Bound"
```

- **A staff that is a weapon and a focus.** A Druid of level 1 starts with the Druidic Focus as a staff in hand: Strength 8 gives -1, proficiency +2, so it
  hits with 1d20 + 1 and does 1d6 - 1, or 1d8 - 1 with two hands. An arcane staff serves a Druid as a Quarterstaff but not as a focus. The attack
  with the Druidic Focus has a mark for it.

```steps
create
goto class
select "Druid"
choose "Primal Order" "Warden"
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
choose "Prepared Spells" "Cure Wounds" "Entangle" "Faerie Fire" "Thunderwave"
goto background
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Mage Hand"
choose "feat:magic-initiate-wizard#level-1-spell" "Magic Missile"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
finish
see /Druidic Focus \(Quarterstaff\): 1d20\+1, 1d6-1 bludgeoning/ "Druidic Focus (Quarterstaff): Spellcasting Focus for Druid" "* Spellcasting Focus: "
add "Arcane Focus (Quarterstaff)"
equip "Arcane Focus (Quarterstaff)"
see /Arcane Focus \(Quarterstaff\): 1d20\+1, 1d6-1 bludgeoning/
gone "Arcane Focus (Quarterstaff): Spellcasting Focus"
add "Staff of Fire"
equip "Staff of Fire"
see "Staff of Fire (not attuned)"
gone "Staff of Fire: Spellcasting Focus"
shot druid inventory actions
```

## Gotchas

- `add` does not put an item on and does not attune. A second `add` of an item makes a row of its own. The app may raise the quantity instead.
- `equip` and `attune` need the row, counted from 1, when two rows carry the same item.
- `equip` only switches its row. The plugin then keeps one armor and one shield, the first row in the inventory. So with one on, `equip` of a later row changes
  nothing, take the first one off before. The app swaps: it takes off what is in the slot and puts the new one on.
- The kind in brackets repeats the rule of the app: an entry without `data` shows no kind, price or notes. Price and notes are only in the picture.
- The driver adds up the weight as the app does. The app leaves coins out, and bullets have no weight of one piece, because the SRD sells two kinds.
- The app refuses a fourth item and a second copy. The driver repeats that with the reasons of the pack. The plugin counts them too, for a character that has them anyway.
- Not driven: quantities set by hand, the attunement of a spellcaster or a Dwarf, and the compendium cards of the views.
