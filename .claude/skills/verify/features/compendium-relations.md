# Relationships in the compendium

A reader of the compendium sees on an entry what it belongs to, and on the other entry what belongs to it.

## Sub-features

- `relations-spell` shows school, level and classes of a spell, and the spells of a class.
- `relations-subclass` shows the class of a subclass, its always prepared spells and its features.
- `relations-background` shows the fixed feat, skills and tools of a background.
- `relations-other` leads from a weapon to its mastery and back.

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

- **A subclass.** The Life Domain belongs to the Cleric and always has Bless prepared.

```steps
relations "Life Domain"
answer "Class: Cleric" "Always prepared spells: " "Bless" "Features ("
relations "Bless"
answer "Always prepared by (" "Life Domain"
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
answer "Beherrschung: Waffenmeisterung: Auslaugen"
relations "rule:weapon-mastery-sap"
answer "Waffen ("
locale en
```

## Gotchas

- The driver reads `pack.json` and the entries as the plugin API describes it. How the app renders the relationships is not driven.
- The app lists up to 12 entries of the other side and then links to the filtered list. The driver names all of them.
