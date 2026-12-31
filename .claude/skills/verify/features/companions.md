# Companions of a content pack

A player with a feature of a content pack that gives a companion reads its numbers in the tab `Actions`, rolls its attack there, and opens its stat block from the row. The pack says the numbers as data, and the plugin knows none of them.

## Sub-features

- `companion-numbers` shows Armor Class, Hit Point maximum and Proficiency Bonus of the picked companion at its action.
- `companion-attack` rolls its attack with the spell attack of the class, with damage and save DC.
- `companion-pick` shows only the picked companion, which can change after a Long Rest.
- `companion-hindrances` keeps the companion's attack as it is while the character is hindered.

## How to get to it (user POV)

- A subclass of a content pack, picked at its level, with a choice of the companion in the step `Features`.
- The row of the companion is in the tab `Actions`. The pick is in the tab `Features & Traits`, with a pencil after a Long Rest.

## Driving it with verify.mjs

Preconditions: launched. The pack `fixtures/content-packs/dnd-2024-companions` has an invented Wizard subclass with three companions.

- **Create a Wizard.** Intelligence is 15 + 2 = 17, so the modifier is 3.

```steps
pack fixtures/content-packs/dnd-2024-companions
create
goto class
select "Wizard"
goto background
select "Sage"
goto species
select "Dwarf"
choose "Languages" "Elvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=15 wis=12 cha=10
assign "Ability Scores" int=2 con=1
goto class
choose "class:wizard#skills" "Investigation" "Insight"
goto spells
choose "class:wizard#cantrips-1" "Fire Bolt" "Light" "Mage Hand"
choose "Spellbook" "Alarm" "Mage Armor" "Magic Missile" "Shield" "Sleep" "Grease"
choose "Prepared Spells" "Mage Armor" "Magic Missile" "Shield" "Sleep"
choose "feat:magic-initiate-wizard#cantrips" "Mending" "Message"
choose "Level 1 Spell" "Feather Fall"
choose "Spellcasting Ability" "Intelligence"
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:wizard#equipment" "55 GP"
choose "background:sage#equipment" "50 GP"
finish
```

- **Level 3.** The subclass and the companion are picked in the step `Features`.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Scholar" "Arcana"
goto spells
choose "Spellbook" "Fog Cloud" "Thunderwave"
choose "Prepared Spells" "Grease"
finish
level-up
goto hit-points
choose "Hit Points" "Average (4)"
goto features
choose "Wizard Subclass" "Brass Lamplighter"
goto features
offers "Kindled Helper" "Brass Newt" "Lamp Moth" "Glass Snail"
choose "Kindled Helper" "Brass Newt"
goto spells
choose "Spellbook" "Alter Self" "Blur"
choose "Prepared Spells" "Blur"
finish
```

- **The Brass Newt.** Armor Class 9 + 3 = 12, Hit Points 11 + 7 × 3 = 32, Proficiency Bonus 2. The attack is 2 + 3 = +5 and the damage 2d10 + 1 + 3.

```steps
value values.spellAttack 5
see "- Brass Newt: 1d20+5, 2d10+4 acid, poison or thunder | AC 12, HP 32, PB +2 |"
features
answer "Kindled Helper: Brass Newt [long-rest]"
gone "Lamp Moth" "Glass Snail"
locale de
see "- Messingmolch: 1d20+5, 2d10+4 Säure, Gift oder Schall | RK 12, TP 32, ÜB +2 |"
locale en
shot newt actions features
```

- **Hindered.** Poisoned gives Disadvantage and Exhaustion 2 takes 4 from the D20 Tests of the Wizard, so Fire Bolt has 5 − 4 = +1. A Breastplate without training blocks it. The attack of the companion stays +5.

```steps
play poisoned exhaustion=2
see "- Brass Newt: 1d20+5, 2d10+4 acid, poison or thunder |" /- Fire Bolt: [^\n]*\+1/
add "Breastplate"
equip "Breastplate"
see "- Brass Newt: 1d20+5, 2d10+4 acid, poison or thunder |" "- Fire Bolt: —, Not possible: No training with Breastplate"
shot newt-hindered actions
play
unequip "Breastplate"
```

- **Another companion after a rest.** The Glass Snail has Armor Class 16 + 3 = 19, Hit Points 17 + 6 × 3 = 35, damage 1d12 + 4 + 3 and a save DC of 8 + 2 + 3 = 13.

```steps
change "Kindled Helper" "Glass Snail"
see "- Glass Snail: 1d20+5, 1d12+7 bludgeoning; DC 13 STR | AC 19, HP 35, PB +2 |"
gone "Brass Newt"
shot snail actions
```

## Gotchas

- The row opens the stat block. The rendered sheet does not show where a row leads, so `src/companions.test.ts` proves it.
- The stat block says its numbers in words. Its attack is at the action of the sheet, not in the stat block.
- The app rolls the dice that the row shows. A request of `resolveRoll` names no entry, so there the character’s conditions still count.
- Not driven: a companion of a character with levels in several classes, and a spell attack set by hand. `src/companions.test.ts` covers them.
