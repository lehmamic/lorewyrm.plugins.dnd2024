# Features and traits

A player sees the features of the character grouped by class, species and feats, each with its uses and what was chosen for it, and changes after a
rest what the rules allow.

## Sub-features

- `features-groups` groups the rows under the class, the species and the feats, with every species trait as a row of its own.
- `features-uses` shows the limited uses at their feature, also of species traits, with what each rest gives back.
- `features-chosen` shows what was chosen under its feature, also for each time that a feat is taken.
- `features-note` names in the row what another entry holds, such as the ancestry at Damage Resistance, and beneath the name of a use what its action spends it for. Only the pictures of `shot` show these notes.
- `features-change` changes a pick that may change after a rest, and leaves the others alone.

## How to get to it (user POV)

- Sheet, tab `Features & Traits`.
- The pencil of a choice, or the offer after a Short or Long Rest.

## Driving it with verify.mjs

Preconditions: launched. The step `features` prints the rows by group. In a row, the uses name the rests with their amounts, and the brackets after a choice name the rests after which it changes.

- **A dwarf paladin of level 4.** Lay On Hands holds 5 × 4 = 20. Channel Divinity has 2 uses and gets 1 back after a Short Rest. Stonecunning has as many uses as the Proficiency Bonus of 2. All masteries of a paladin may change after a Long Rest, the Fighting Style never.

```steps
create 4
goto class
select "Paladin"
choose "Weapon Mastery" "Longsword" "Javelin"
choose "Paladin Subclass" "Oath of Devotion"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" str=2
choose "Fighting Style" "Fighting Style Feat"
choose "feature:paladin-fighting-style#fighting-style-feat" "Defense"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=10 con=13 int=8 wis=12 cha=14
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Insight" "Persuasion"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:paladin#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto spells
choose "class:paladin#prepared-spells-1" "Bless" "Cure Wounds"
choose "class:paladin#prepared-spells-2" "Command"
choose "class:paladin#prepared-spells-3" "Heroism"
choose "class:paladin#prepared-spells-4" "Searing Smite"
goto details
choose "Alignment" "Neutral"
finish
features
answer "### Class: Paladin" "### Species: Dwarf" "### Feats"
answer "Lay On Hands 20/20 (long-rest)" "Channel Divinity 2/2 (short-rest 1, long-rest all)" "Stonecunning 2/2 (long-rest)"
answer "- Darkvision" "- Dwarven Resilience" "- Dwarven Toughness" /- Weapon Mastery \| Weapon Mastery: Longsword, Javelin \[long-rest\]/ /- Fighting Style \| [^\n]*Fighting Style Feat: Defense\n/
changeable
answer "Longsword, Javelin [long-rest]"
lacks "Fighting Style" "Ability Scores"
change "Weapon Mastery" "Warhammer" "Flail"
features
answer "Weapon Mastery: Warhammer, Flail [long-rest]"
shot paladin features
locale de
features
answer "### Klasse: Paladin" "### Spezies: Zwerg" "### Talente"
locale en
```

- **A tiefling warlock of level 3 with the Pact of the Tome.** The invocations are one list under their feature. The Book of Shadows changes after either rest, an invocation only at a level-up, the legacy never.

```steps
create 3
goto class
select "Warlock"
choose "class:warlock#eldritch-invocations-1" "Pact of the Tome"
choose "class:warlock#eldritch-invocations-2" "Devil’s Sight" "Fiendish Vigor"
choose "Warlock Subclass" "Fiend Patron"
goto background
select "Sage"
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Mage Hand" "Ray of Frost"
choose "feat:magic-initiate-wizard#level-1-spell" "Shield"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto species
select "Tiefling"
choose "Size" "Medium"
choose "Fiendish Legacy" "Infernal"
goto spells
choose "species:tiefling#spellcasting-ability" "Charisma"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" con=2 int=1
goto class
choose "Skills" "Deception" "Intimidation"
goto species
choose "Languages" "Orc" "Draconic"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Prestidigitation"
choose "class:warlock#prepared-spells-1" "Hex" "Bane"
choose "class:warlock#prepared-spells-2" "Charm Person"
choose "class:warlock#prepared-spells-3" "Comprehend Languages"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Light" "Mending"
choose "feature:warlock-pact-of-the-tome#tome-rituals" "Detect Magic" "Identify"
goto details
choose "Alignment" "Neutral"
finish
features
answer "### Class: Warlock" "### Species: Tiefling" "### Feats" /- Eldritch Invocations \| [^\n]*Pact of the Tome, Devil’s Sight[^\n]*\n/ /Guidance, Light, Mending \[short-rest, long-rest\]/ /Detect Magic, Identify \[short-rest, long-rest\]/ /- Fiendish Legacy \| [^\n]*infernal/
changeable
answer "[short-rest, long-rest]"
answer "#eldritch-invocations-1): Pact of the Tome [level-up 1 new]" "#eldritch-invocations-2): Devil’s Sight, Fiendish Vigor [level-up 1 new]"
lacks "Legacy" /Invocations[^\n]*-rest/
refuses-change "class:warlock#eldritch-invocations-1" "Armor of Shadows"
change "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Light" "Message"
refuses-change "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Light"
features
answer "Guidance, Light, Message [short-rest, long-rest]"
shot warlock features
```

- **A high elf ranger, Hunter of level 7.** The masteries and the High Elf cantrip change after a Long Rest, Hunter's Prey and Defensive Tactics after either rest.

```steps
create 7
goto class
select "Ranger"
choose "Weapon Mastery" "Longbow" "Shortsword"
choose "Ranger Subclass" "Hunter"
choose "Hunter’s Prey" "Colossus Slayer"
choose "Defensive Tactics" "Escape the Horde"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" dex=2
choose "Fighting Style" "Fighting Style Feat"
choose "feature:ranger-fighting-style#fighting-style-feat" "Archery"
goto background
select "Criminal"
goto species
select "Elf"
choose "species:elf#lineage" "High Elf"
goto spells
choose "species:elf#spellcasting-ability" "Wisdom"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=10 dex=15 con=13 int=8 wis=14 cha=12
assign "Ability Scores" dex=2 con=1
goto class
choose "Skills" "Perception" "Survival" "Nature"
goto species
choose "species:elf#keen-senses" "Insight"
choose "Languages" "Elvish" "Sylvan"
choose "feature:ranger-deft-explorer#languages" "Dwarvish" "Giant"
goto class
choose "Expertise" "Stealth"
choose "feature:ranger-deft-explorer#expertise" "Perception"
goto equipment
choose "class:ranger#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto spells
issue missing
choose "class:ranger#prepared-spells-1" "Goodberry" "Longstrider"
choose "class:ranger#prepared-spells-2" "Cure Wounds"
choose "class:ranger#prepared-spells-3" "Fog Cloud"
choose "class:ranger#prepared-spells-4" "Jump"
choose "class:ranger#prepared-spells-5" "Spike Growth"
choose "class:ranger#prepared-spells-7" "Pass without Trace"
choose "species:elf#high-elf-cantrip" "Light"
goto details
choose "Alignment" "Neutral"
finish
features
answer "### Class: Ranger" "### Species: Elf" /Weapon Mastery: Longbow, Shortsword \[long-rest\]/ /colossus-slayer \[short-rest, long-rest\]/ /escape-the-horde \[short-rest, long-rest\]/ /High Elf[^\n]*Light \[long-rest 1 new\]/
changeable
lacks "Expertise" "Fighting Style"
change "species:elf#high-elf-cantrip" "Mending"
change "Hunter’s Prey" "Horde Breaker"
change "Weapon Mastery" "Longsword" "Scimitar"
features
answer "Mending [long-rest 1 new]" "Longsword, Scimitar [long-rest]"
shot ranger features
```

- **A fighter of level 6 who takes Ability Score Improvement twice.** Both assignments stand under the feat. Strength is 15 + 2 + 2 = 19, Dexterity 14 + 2 = 16.

```steps
create 6
goto class
select "Fighter"
choose "class:fighter#weapon-mastery-1" "Longsword" "Flail" "Longbow"
choose "class:fighter#weapon-mastery-4" "Greatsword"
choose "Fighting Style" "Defense"
choose "Fighter Subclass" "Champion"
choose "class:fighter#feat-4" "Ability Score Improvement"
choose "class:fighter#feat-6" "Ability Score Improvement"
assign "feat:ability-score-improvement#abilities" str=2
assign "class:fighter#feat-6-abilities" dex=2
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=14 con=13 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Perception" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
value values.str 19
value values.dex 16
features
answer /- Ability Score Improvement \| [^\n]*str 2[^\n]*dex 2/ "Weapon Mastery: Longsword, Flail, Longbow, Greatsword [long-rest 1 new]"
```

## Gotchas

- `change` takes all picks of the choice, not only the new one.
- The brackets name the amount, such as `long-rest 1 new`. The server checks neither the rest nor the amount. `change` counts as the app does and refuses more changes than the rest allows.
- `features` joins the choices of one list when their offers are equal, as the app does. A list that shows as several has offers that differ. `changeable` and `change` take each choice on its own. [Weapon masteries and actions](masteries-and-actions.md) drives the refusal of a double pick.
- The tab also lists `Inactive Features`. [Wear armor and attack](wear-armor.md) drives them.
- Not driven: barbarian, bard, druid, sorcerer and wizard lists, a content pack, the game master additions, and the printed sheet.
