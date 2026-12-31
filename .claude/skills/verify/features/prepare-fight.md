# Prepare a fight

A game master reads the stat block of a monster, rolls the dice of a weapon or spell, and sees how hard a fight is for the party.

## Sub-features

- `fight-statblock` shows armor class, hit points, scores and actions of a monster in both languages.
- `fight-statblock-choices` offers what a stat block leaves to the game master, and works out the picks in both languages.
- `fight-statblock-words` shows the creatures of spells and magic items, whose values can be words, and rates them as 0 XP.
- `fight-statblock-text` leaves out the text about a monster that a content pack writes after the separator.
- `fight-difficulty` rates a fight from the levels of the party and the XP of the monsters.
- `fight-dice` rolls attack, save and damage of an entry.

## How to get to it (user POV)

- Compendium, a monster, a weapon or a spell. The dice are buttons.
- Compendium, a monster that leaves a decision open, such as Commoner. The choices stand next to its stat block.
- `Encounters` of a campaign, then add monsters. The difficulty stands next to the list.
- An own stat block starts as a copy of a monster.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **Stat block.** The proficiency bonus of challenge rating 1 is +2. Strength 17 gives +3, Intelligence 3 gives -4.

```steps
statblock "Dire Wolf"
answer "Large Beast" "CR 1 · 200 XP" "AC: 14" "HP: 22 (3d10+6)" /CR: 1 .*PB \+2/ "STR 17 (save 3)" "INT 3 (save -4)" "Pack Tactics" "Bite"
locale de
statblock "Schreckenswolf"
answer "HG 1 · 200 EP" "RK: 14" "TP: 22 (3W10+6)" "Rudeltaktik" "Biss"
lacks "Pack Tactics"
locale en
```

- **Choices of a stat block.** A Commoner has Wisdom 10 (+0) and challenge rating 0 with a proficiency bonus of +2. So Perception is 0 + 2 = +2, and Passive
  Perception is 10 + 2 for proficiency + 5 for Advantage = 17. Stealth is also +2 and leaves Passive Perception at 10.

```steps
statblock "Commoner"
answer "Small or Medium Humanoid" "Passive Perception 10" "one skill of the GM’s choice" "Choice Size (size), 0 of 1: Medium, Small" "Choice Training (training), 0 of 1: Acrobatics"
lacks "Choice Languages"
statblock "Commoner" training=perception size=small
answer "Commoner: Small Humanoid" "Skills: Perception +2" "Passive Perception 17" "proficiency in Perception and has Advantage"
lacks "GM’s choice" "Small or Medium"
statblock "Commoner" training=stealth
answer "Skills: Stealth +2" "Passive Perception 10"
statblock "Noble" languages=elvish
answer "Languages: Common, Elvish, plus one other language" "Choice Languages (languages), 1 of 2"
statblock "Noble" languages=elvish,dwarvish
answer "Languages: Common, Dwarvish, Elvish"
lacks "other language"
statblock "Stone Golem" languages=elvish,draconic
answer "Languages: Understands Common, Draconic, and Elvish but can’t speak"
statblock "Half-Dragon" draconic-origin=fire
answer "Resistances: Fire" "(2d6) Fire damage" "(8d6) Fire damage"
lacks "GM’s choice" "chosen for"
statblock "Swarm of Insects" speed=fly
answer "Speed: 20 ft., Fly 20 ft."
statblock "Dire Wolf"
lacks "Choice "
locale de
statblock "Gemeiner" training=perception size=small
answer "Klein, Humanoide" "Fertigkeiten: Wahrnehmung +2" /Passive\sWahrnehmung\s17/ "Übung in Wahrnehmung und ist im Vorteil"
lacks "nach Wahl des SL"
statblock "Halbdrache" draconic-origin=acid
answer "Resistenzen: Säure" "Säureschaden"
lacks "nach Wahl des SL" "ausgewählt wurde"
locale en
```

- **Picks that are not offered.** The languages of a monster leave out what it knows, and a choice takes only as many picks as it asks for.

```steps
refuses-statblock "Commoner" languages=elvish
answer "choices are called languages"
refuses-statblock "Commoner" training=juggling
answer "options of training are called juggling"
refuses-statblock "Noble" languages=common
answer "options of languages are called common"
refuses-statblock "Commoner" training=perception,stealth
answer "training takes 1, not 2"
```

- **Creatures of spells and magic items.** The Giant Insect of the spell has an armor class and hit points in words, no challenge rating and 0 XP, so it adds nothing to a fight: a dire wolf alone is 200 XP.

```steps
statblock "Giant Insect"
answer "Large Beast" "AC: 11 + the spell’s level" "HP: 30 + 10 for each spell level above 4" "CR: None (0 XP)" "equals your Proficiency Bonus"
statblock "Animated Object" size=huge
answer "Animated Object: Huge Construct" "HP: 10 (Medium or smaller), 20 (Large), 40 (Huge)"
lacks "or Smaller Construct"
statblock "Otherworldly Steed" creature-type=fey
answer "Large Fey"
lacks "Your Choice"
statblock "Giant Fly"
answer "AC: 11" "HP: 19 (3d10+3)" "CR: 0 (0 XP; PB +2)"
encounter 3,3,3,3 "Dire Wolf" "Giant Insect*3" "Draconic Spirit" "Avatar of Death"
answer "low: 200 XP"
locale de
statblock "Rieseninsekt"
answer /RK: 11\s\+\sZaubergrad/ "HG: − (0 EP)" "entspricht deinem Übungsbonus"
locale en
```

- **Text after the separator.** The Lantern Keeper of the fixture pack has a text after `---`, with a heading, labels and a phrase like those of a stat block. The stat block and its picks end before it.

```steps
pack fixtures/content-packs/dnd-2024-equipment
statblock "Lantern Keeper"
answer "Medium Construct" "Speed: 30 ft." "Languages: Common plus one other language" "Lantern Swing" "Choice Languages (languages), 0 of 1"
lacks "Habitat" "Legendary" "travelers" "---"
statblock "Lantern Keeper" languages=elvish
answer "Languages: Common" "Elvish" "Lantern Swing"
lacks "other language" "Habitat" "Legendary" "travelers"
locale de
statblock "Laternenhüter" languages=elvish
answer "Bewegungsrate: 9 m" "Elfisch" "Laternenschwung"
lacks "weitere Sprache" "Lebensraum" "Legendäre" "Reisenden"
locale en
```

- **Difficulty.** Four characters of level 3 have a budget of 4 × 150, 225 and 400 XP. Each dire wolf is worth 200, a wolf 50.

```steps
encounter 3,3,3,3
answer "trivial: 0 XP" "low 600, moderate 900, high 1600"
encounter 3,3,3,3 "Dire Wolf*3"
answer "low: 600 XP"
encounter 3,3,3,3 "Dire Wolf*3" "Wolf"
answer "moderate: 650 XP"
encounter 3,3,3,3 "Dire Wolf*8"
answer "high: 1600 XP"
encounter 3,3,3,3 "Dire Wolf*8" "Wolf"
answer "extreme: 1650 XP"
```

- **Dice.** Another seed gives other dice. A fireball rolls eight D6 and a success halves the damage.

```steps
roll "Longsword" seed=1
answer /"sides":20/ /"sides":8/ /"type":"damage"/
roll "Dire Wolf" seed=1
answer /"sides":20/ /"sides":10/
roll "Fireball" seed=1
answer /("sides":6.*){8}/ /"onSuccess":"half"/
```

## Gotchas

- A monster has the name of the current language. `Dire Wolf` is not found after `locale de`.
- The dice of an entry have no character, so no modifier of a character is added. The fixed bonus of a monster is part of its dice. The numbers of a character are on its sheet, see [Wear armor and attack](wear-armor.md).
- The picks of a stat block go by id, not by name, so they are the same in both languages. Nothing is kept between two steps.
- The seed makes a roll repeatable. The app takes a random one.
