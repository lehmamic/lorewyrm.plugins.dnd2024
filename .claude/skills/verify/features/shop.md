# The shop of the equipment step

A player spends the money of the starting packages on weapons, armor, tools and gear, gives a purchase back, and finds the rest in the purse.

## Sub-features

- `shop-budget` adds up the coins of the packages of class and background.
- `shop-buy` sells single pieces and bundles, takes the price, and gives change.
- `shop-refuse` sells nothing that the money does not pay for.
- `shop-give-back` returns a purchase.
- `shop-unpack` puts the parts of a bought pack into the inventory instead of the pack.
- `shop-later` brings a purchase into an inventory that was changed on the sheet, and takes a returned one out.
- `shop-worn` wears bought armor and a bought shield, and equips bought weapons.
- `shop-groups` lists the offers in the groups and order of the tables of the SRD.
- `shop-unsold` sells no entry of a content pack whose price is in `unsoldPrice`.

## How to get to it (user POV)

- Creating a character: the step `Equipment`, section `Shopping`.
- `Change choices` on a finished character: the same step.

## Driving it with verify.mjs

Preconditions: launched. A level 1 orc fighter takes 155 GP and, as a soldier, 50 GP: 205 GP in all.

- **Buy.** A longsword costs 15 GP, chain mail 75 GP, a shield 10 GP, 40 arrows 2 × 1 GP, 20 sling bullets 4 CP. Plate armor at 1,500 GP
  is more than the purse holds. A lute at 35 GP, the amulet of a Holy Symbol at 5 GP and a Spell Scroll of level 1 at 50 GP are bought and
  given back. The Holy Symbol itself has no price, only its forms do.
  Assassin’s Blood costs 150 GP, less than the 205 GP, but the game master decides who gets a poison. A cart costs 15 GP.

```steps
create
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
buy "Longsword"
buy "Chain Mail"
buy "Shield"
buy "Arrow, 20" 2
buy "Bullet, 20 Sling"
refuses-buy "Plate Armor"
buy "Lute"
give-back "Lute"
refuses-buy "Holy Symbol"
refuses-buy "Assassin’s Blood"
buy "Cart"
give-back "Cart"
buy "Holy Symbol (amulet)"
give-back "Holy Symbol (amulet)"
buy "Spell Scroll (Level 1)"
give-back "Spell Scroll (Level 1)"
finish
```

- **Purse and sheet.** 205 GP − 102.04 GP = 102.96 GP, as 102 GP, 1 EP, 4 SP, 6 CP. Chain mail gives Armor Class 16, the shield 2 and
  `Defense` 1: 19.

```steps
value values.gold 102
value values.electrum 1
value values.silver 4
value values.copper 6
value values.armorClass 19
see "Longsword ×1 (equipped)" "Chain Mail ×1 (equipped)" "Arrow ×40" "Bullet ×20"
gone "Lute"
gone "Holy Symbol (amulet)"
surface shop equipment
shot sheet inventory
```

- **A pack, bought later.** The Explorer’s Pack costs 10 GP and holds a Backpack, 10 Rations and 10 Torches among others.
  102.96 GP − 10 GP = 92.96 GP.

```steps
change-choices
goto equipment
buy "Explorer’s Pack"
finish
value values.gold 92
value values.silver 4
see "Backpack ×1" "Rations ×10" "Torch ×10"
gone "Explorer’s Pack"
```

- **After a change of the inventory.** A second longsword costs 15 GP and joins the one that is there, a lute is bought for 35 GP and given back.
  The coin of the player stays. 92.96 GP − 15 GP = 77.96 GP.

```steps
add-own "Lucky coin"
change-choices
goto equipment
lacks "add or remove the items on the sheet"
buy "Longsword"
buy "Lute"
finish
answer "Longsword +1" "Lute +1"
see "Longsword ×2 (equipped)" "Lute ×1" "Lucky coin"
change-choices
goto equipment
give-back "Lute"
finish
answer "Lute -1"
value values.gold 77
value values.silver 4
see "Longsword ×2 (equipped)" "Lucky coin"
gone "Lute"
```

- **A price that is not sold.** The Shell Whistle of the fixture pack costs 2 GP, the Tide Glaive has a price that the shop does not sell it
  for. 77.96 GP − 2 GP = 75.96 GP.

```steps
pack fixtures/content-packs/dnd-2024-equipment
row "Tide Glaive"
answer "Price: 300 GP" "Properties: Reach"
lacks "Tide-Bound"
change-choices
goto equipment
refuses-buy "Tide Glaive"
refuses-buy "Glass Float"
buy "Shell Whistle"
finish
value values.gold 75
```

## Gotchas

- The driver does not list the groups of the shop. Look at them in the pictures of `surface`.
- The offer of a bundle is named with its size, such as `Arrow, 20`, and with its kind, such as `Bullet, 20 Sling`.
- A purchase is stored without its price. `change-choices` shows the same shop with the same purchases.
- The app stores the inventory on the first change on the sheet. From then on it applies the difference of the starting inventory at the end of
  `change-choices`. The plugin has no part in it: the driver does it in a simple form at `finish`, and `surface` refuses such a drive.
