# Relationships in the compendium

A reader of the compendium sees on an entry what it belongs to, and on the other entry what belongs to it.

## Sub-features

- `relations-spell` shows school, level and classes of a spell, and the spells of a class.
- `relations-subclass` shows the class of a subclass, its always prepared spells and its features.
- `relations-background` shows the fixed feat, skills and tools of a background.
- `relations-other` leads from a weapon to its mastery and its ammunition, from a species to its traits, from a class to the magic items that only some classes attune to, and back. A feat names its category and prerequisite, a skill and a tool their ability, a vehicle its kind.
- `relations-variants` leads from "Weapon, +1, +2, or +3" and from a base item to the magic variants, and back.
- `relations-dangers` leads from poisons, traps, contagions, curses and environmental effects to conditions and spells, and back.
- `relations-levels` ends the text of a class and a subclass with a table of its features by level.
- `relations-components` shows the components of a spell and the rules that explain them, with the letters of the language.
- `relations-packs` shows the facts of the weapons, siege equipment and bastion facilities of a content pack, with its own properties and orders.

## How to get to it (user POV)

- The compendium, then an entry. A name under a relationship is a link.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A spell and its class.** Acid Splash is an Evocation cantrip of Sorcerers and Wizards.

```steps
relations "Acid Splash"
answer "School: Evocation" "Level: Cantrip" "Classes: Sorcerer, Wizard"
relations "class:wizard"
answer "Subclasses (1): Evoker" "Features (" "Spells (" "Acid Splash"
```

- **The components of a spell.** Fireball needs all three. In German the Somatic component is G.

```steps
row "spell:fireball"
answer "V, S, M"
text "rule:spell-component-somatic"
answer "at least one of their hands"
locale de
row "spell:fireball"
answer "V, G, M"
text "rule:spell-component-somatic"
answer "schwungvolle Geste"
locale en
```

- **A subclass.** The Life Domain belongs to the Cleric and always has Bless prepared.

```steps
relations "Life Domain"
answer "Class: Cleric" "Always prepared spells: " "Bless" "Features ("
relations "Bless"
answer "Always prepared by (" "Life Domain"
```

- **Features by level.** The class gets Arcane Recovery at level 1, the subclass Evocation Savant at level 3. The table of a class
  also names the level of its subclass and a feature that comes again: the Bard gets a second Expertise at level 9.

```steps
text "class:wizard"
answer /Features by Level[\s\S]*\| 1 \|[^\n]*Arcane Recovery/
text "subclass:evoker"
answer /Features by Level[\s\S]*\| 3 \|[^\n]*Evocation Savant/
text "class:bard"
answer /Features by Level[\s\S]*\| 3 \|[^\n]*Bard Subclass/ /\| 9 \|[^\n]*Expertise/
```

- **A background and a chosen tool.** The Soldier chooses its gaming set, so no tool is listed.

```steps
relations "Sage"
answer "Feat: Magic Initiate (Wizard)" "Skill Proficiencies: Arcana, History" "Tool Proficiency: Calligrapher’s Supplies"
relations "Soldier"
answer "Feat: Savage Attacker" "Skill Proficiencies: Athletics, Intimidation"
lacks "Tool Proficiency"
```

- **Weapons and masteries, in German.**

```steps
locale de
relations "weapon:longsword"
answer "Beherrschung: Waffenbeherrschung: Auslaugen"
relations "rule:weapon-mastery-sap"
answer "Waffen ("
locale en
```

- **Ammunition, kinds, traits, attunement, prerequisites and abilities.** The Blowgun is the only weapon that shoots needles. The table of the
  SRD has five Arcane Focuses.

```steps
relations "weapon:blowgun"
answer "Ammunition: Needle"
relations "item:needle"
answer "Weapons (1): Blowgun"
relations "item:arcane-focus"
answer "Variants (5): " "Arcane Focus (orb)"
relations "species:dragonborn"
answer "Traits (5): " "Breath Weapon"
relations "class:wizard"
answer "Magic items (8): " "Staff of the Magi"
relations "Staff of the Magi"
answer "Attunement by: " "Wizard"
relations "feat:grappler"
answer "Category: General" "Prerequisite: Level 4+, Strength or Dexterity 13+"
relations "skill:stealth"
answer "Ability: Dexterity" "Backgrounds (1): Criminal"
relations "Thieves’ Tools"
answer "Ability: Dexterity"
```

- **Magic variants.** 38 weapons with three bonuses are 114 variants, 12 armors are 36. The Dagger has these three, the Dagger of Venom, and one of each magic weapon that can be a Dagger.

```steps
relations "Weapon, +1, +2, or +3"
answer "Variants (114): " "Dagger +1" "Whip +3"
relations "Armor, +1, +2, or +3"
answer "Variants (36): " "Plate Armor +1"
relations "weapon:dagger"
answer "Magic variants (12): " "Dagger of Venom" "Holy Avenger (Dagger)" "Dagger +1, Dagger +2, Dagger +3"
relations "Dagger +1"
answer "Variant of: Weapon, +1, +2, or +3" "Weapon: Dagger"
relations "Shield +2"
answer "Variant of: Shield, +1, +2, or +3" "Armor: Shield"
relations "item:arrow"
answer "Magic variants (18): " "Ammunition of Slaying (Arrow, Dragons)" "Arrow +1, Arrow +2, Arrow +3"
```

- **Poisons, traps, and contagions.** Malice is inhaled and blinds. The Rolling Stone is deadly at levels 11–16 and a nuisance at 17–20.

```steps
relations "Malice"
answer "Poison type: Inhaled" "Conditions: Poisoned, Blinded"
relations "rule:blinded"
answer "Poisons (1): Malice" "Magical Contagions (1): Sight Rot"
relations "rule:prone"
answer "Environmental Effects ("
relations "Rolling Stone"
answer "Severity: Deadly, Nuisance" "Levels: 11–16, 17–20" "Conditions: Prone"
relations "Demonic Possession"
answer "Ended by: Dispel Evil and Good"
locale de
relations "Galeere"
answer "Art: Wasser"
relations "Rollender Stein"
answer "Grad: Tödlich, Lästig" "Stufen: 11–16, 17–20"
locale en
```

- **A content pack.** The fixture pack names a property and two orders of its own in the facets of its manifest.

```steps
pack fixtures/content-packs/dnd-2024-equipment
facts "Tide Glaive"
answer "Properties: Reach, Tide-Bound" "Price: 300 GP" "Damage: 3d6 Cold" "Range (ft.): 15" "Long (ft.): 40" "Versatile: 2d10"
relations "Tide Glaive"
answer "Mastery: Weapon Mastery: Sap"
facts "Brine Thrower"
answer "Price: 700 GP" "AC: 14" "Range (ft.): 120" "Long (ft.): 480"
relations "Lantern Dock"
answer "Level: 9" "Orders: Chart Tides, Polish Glass"
facts "Lantern Dock"
answer "Space (squares): 16" "Hirelings: 2"
locale de
facts "Gezeitenglefe"
answer "Eigenschaften: Weitreichend, Gezeitengebunden" "Schaden: 3W6 Kälteschaden"
relations "Laternensteg"
answer "Befehle: Gezeiten vermessen, Glas polieren"
locale en
```

## Gotchas

- The driver reads `pack.json`, the entries and the facets of a content pack as the plugin API describes it. How the app renders the relationships and facts is not driven. `facts` knows the facts of a description only when it begins with them, the app also finds them after a short first paragraph.
- The app lists up to 12 entries of the other side and then links to the filtered list. The driver names all of them.
- The variants are unlisted: the app leaves them out of the list of all magic items, which is not driven.
