# Languages

A player sees one language choice with two tables and one counter, what the character already knows and from where, and why a language is locked. A game master can allow one rare language more per character, and can give and take languages later.

## Sub-features

- `language-choice` offers one choice for the languages everyone chooses and one for each free choice, with the picks of the others counted.
- `language-known` lists Common, fixed languages of a class and languages of the game master with their origin.
- `language-rare` locks rare languages without a feature, with a reason, and the server refuses too many.
- `language-exception` asks before a rare language that no feature covers, once per character.
- `language-level-up` offers the languages of a new feature and lists the earlier ones as known.
- `language-given` lets the game master give and take a language.
- `language-earlier` keeps the languages of characters of earlier versions.
- `language-content-pack` follows the same rules for entries of a content pack.

## How to get to it (user POV)

- `Create character`, step `Species`, choice `Languages`.
- `Level up`, step `Features`, when a new feature gives a language of choice.
- `Change choices` on a finished character, step `Species`.
- The game master switches `One rare language by agreement` in the rules of the campaign, and gives a language on a finished character.

## Driving it with verify.mjs

Preconditions: launched, nothing else. `choose` refuses what the app locks, and it needs `confirm` before an option that asks.

- **Fighter without the rule option.** 2 languages, no rare one. A stale pick is refused by the server.

```steps
create
goto class
select "Fighter"
goto species
answer "count: 2" "known: Common (Everyone)" "Standard Languages: " "Rare Languages: "
withholds "Languages" "Common"
locked "Languages" "Abyssal" "from a feature"
locked "Languages" "Celestial" "from your game master"
unlocked "Languages" "Dwarvish" "Giant"
refuses "Languages" "Dwarvish" "Abyssal"
send "Languages" "Dwarvish" "Abyssal"
issue limit-exceeded "from a feature"
choose "Languages" "Dwarvish" "Giant"
locale de
goto species
answer "Standardsprachen: " "Seltene Sprachen: " "known: Gemeinsprache (Allgemein)"
locale en
```

- **Druid and rogue.** Druidic is fixed, so the druid chooses 2 and no rare one. Thieves' Cant is fixed, and its language of choice makes the rogue choose 2 + 1 = 3, one of them rare.

```steps
create
goto class
select "Druid"
goto species
answer "count: 2" "known: Druidic (Druid)"
withholds "Languages" "Druidic"
locked "Languages" "Abyssal" "from a feature"
create
goto class
select "Rogue"
goto species
answer "count: 2" "count: 1" "known: Thieves’ Cant (Rogue)" "Thieves’ Cant adds 1"
withholds "Languages" "Thieves’ Cant"
choose "Languages" "Dwarvish" "Abyssal"
withholds "feature:rogue-thieves-cant#language" "Dwarvish" "Abyssal"
locked "feature:rogue-thieves-cant#language" "Celestial" "at most 1 rare"
send "feature:rogue-thieves-cant#language" "Celestial"
issue limit-exceeded "at most 1 rare"
```

- **The exception.** With the option the rogue may have 1 + 1 = 2 rare languages. The covered pick asks nothing, the second one asks.

```steps
create
rule rare-languages on
goto class
select "Rogue"
goto species
choose "Languages" "Dwarvish" "Abyssal"
refuses "feature:rogue-thieves-cant#language" "Celestial"
confirm "feature:rogue-thieves-cant#language" "Celestial"
choose "feature:rogue-thieves-cant#language" "Celestial"
locked "Languages" "Deep Speech" "at most 2 rare"
```

- **A ranger made on level 3** chooses 2 + 2 = 4.

```steps
create 3
goto class
select "Ranger"
goto species
answer "count: 2" "Deft Explorer adds 2"
```

- **Level up.** The ranger uses the exception at creation. Level 2 gives 2 more. Rare languages use the picks of Deft Explorer first, so the first new rare one asks nothing. With the second, the character has 3, which is 2 + the one exception, so it asks. Level 3 gives none.

```steps
create
rule rare-languages on
goto class
select "Ranger"
choose "Weapon Mastery" "Longbow" "Scimitar"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=14 con=13 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Perception" "Survival" "Nature"
goto background
choose "Gaming Set" "Dice"
goto species
confirm "Languages" "Abyssal"
choose "Languages" "Dwarvish" "Abyssal"
goto equipment
choose "class:ranger#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto spells
choose "Prepared Spells" "Alarm" "Cure Wounds"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
answer "count: 2" "known: Abyssal (Character creation)" "known: Dwarvish (Character creation)"
withholds "Languages" "Abyssal" "Dwarvish"
unlocked "Languages" "Celestial" "Sylvan"
choose "Languages" "Celestial"
confirm "Languages" "Sylvan"
choose "Languages" "Celestial" "Sylvan"
choose "Expertise" "Perception"
choose "Fighting Style" "Fighting Style Feat"
choose "Fighting Style Feat" "Defense"
goto spells
choose "Prepared Spells" "Goodberry"
finish
see "Abyssal" "Celestial" "Dwarvish" "Sylvan"
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
lacks "Languages ("
```

- **The option is switched off later.** The character keeps what it chose, and nothing is added.

```steps
create
rule rare-languages on
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
goto class
choose "Skills" "Perception" "Survival"
goto background
choose "Gaming Set" "Dice"
goto species
confirm "Languages" "Abyssal"
choose "Languages" "Dwarvish" "Abyssal"
locked "Languages" "Celestial" "at most 1 rare"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
rule rare-languages off
change-choices
goto class
clean
goto species
locked "Languages" "Celestial"
finish
see "Abyssal" "Dwarvish"
```

- **Given by the game master.** A given language is on the sheet and uses no pick. A language the player had picked stays picked. Only languages can be given.

```steps
cannot-give "Defense"
give "Celestial"
give "Dwarvish"
see "Celestial"
change-choices
goto species
answer "count: 2" "known: Celestial (Game master)"
withholds "Languages" "Celestial"
clean
finish
take "Celestial"
gone "Celestial"
see "Dwarvish"
```

- **A rogue of 1.4.0 that had picked Common** keeps it. The sheet names the open choice until the player chooses 3.

```steps
load migrations/fixtures/1.4.0/rogue-level-4.json
answer /create#alignment: nothing → \["chaotic-neutral"\]/
see "Open choice: 1 language choice is open."
change-choices
goto species
answer "count: 2 to 3" "known: Thieves’ Cant (Rogue)"
clean
choose "Languages" "Dwarvish" "Elvish" "Giant"
finish
gone "Open choice"
see "Dwarvish" "Elvish" "Giant"
```

- **Earlier picks of both lists** end up in one. These two characters were made with release 1.4.0.

```steps
load fixtures/old-characters/1.4.0/ranger-level-2.json
see "Dwarvish" "Elvish" "Goblin" "Sylvan"
change-choices
goto species
answer "create#languages" "dnd-2024:feature:ranger-deft-explorer#languages" "count: 2"
clean
finish
load fixtures/old-characters/1.4.0/rogue-level-1.json
see "Abyssal" "Dwarvish" "Elvish"
change-choices
goto species
answer "count: 2" "count: 1" "known: Thieves’ Cant (Rogue)"
clean
```

- **Content pack.** The invented background names two languages and the invented species gives one of choice: 2 + 1 + 1 = 4. The background opens one of its two only. A language without a tag cannot be picked, but it can be given.

```steps
pack fixtures/content-packs/dnd-2024-languages
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Dock Courier"
goto species
select "Tidefolk"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
goto species
answer "count: 2" "count: 1" "Dock Courier adds 1" "Tide Tongue adds 1"
offers "Languages" "Harbor Sign" "Tidecant"
withholds "Languages" "Gull Speech"
goto class
choose "Skills" "Perception" "Survival"
goto species
choose "Languages" "Dwarvish" "Harbor Sign"
choose "background:dock-courier#tongue" "Abyssal"
choose "feature:tide-tongue#tongue" "Tidecant"
clean
locked "Languages" "Celestial"
goto equipment
choose "class:fighter#equipment" "Package A"
goto details
choose "Alignment" "Neutral"
finish
give "Gull Speech"
see "Gull Speech" "Tidecant" "Harbor Sign"
```

- **A subclass and a feat of the pack** give one language each at the level-up.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
lacks "Languages ("
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Fighter Subclass" "Tide Chronicler"
answer "tide-chronicler"
goto features
answer "count: 1" "Chronicler Notes adds 1" "known: Tidecant (Tidefolk)"
choose "feature:chronicler-notes#tongue" "Giant"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
choose "Feat" "Shell Speaker"
goto features
answer "count: 1" "Shell Speaker adds 1"
choose "feat:shell-speaker#tongue" "Orc"
finish
see "Giant" "Orc"
```

- **Choices of the pack that mix languages and tools.** The invented species has two. The first names nothing, so it shows the language without a tag, and the server refuses it. The second names that language and leaves it out. Neither changes the number of languages, which stays 2.

```steps
create
goto class
select "Fighter"
goto species
select "Shoalfolk"
goto species
answer "count: 2"
withholds "Languages" "Gull Speech"
withholds "Shoal Signals" "Gull Speech"
goto class
choose "Skills" "Perception" "Survival"
goto species
choose "Languages" "Dwarvish" "Elvish"
choose "Shoal Signals" "Harbor Sign"
choose "Shoal Lore" "Gull Speech"
issue not-allowed "Shoal Lore"
choose "Shoal Lore" "Tidecant"
clean
```

- **A rare language of a content pack.** No choice of this fighter allows a rare language, so Tidecant is locked before the pick like Abyssal.

```steps
pack fixtures/content-packs/dnd-2024-languages
create
goto class
select "Fighter"
goto species
select "Human"
locked "Languages" "Abyssal"
locked "Languages" "Tidecant"
unlocked "Languages" "Harbor Sign"
```

## Gotchas

- `confirm` answers for the picks of that moment. Choose the covered languages first, then confirm the next one.
- `send` stores picks that the app would refuse. Use it only to show what the server says.
- `fixtures/old-characters/1.4.0/` holds characters that the driver of release 1.4.0 made. Do not edit them.
- A choice of one language is drawn by the app as cards without group headings.
- Not driven: the dialog of the app itself, the text of the rule option in the campaign settings, and the printed sheet.
