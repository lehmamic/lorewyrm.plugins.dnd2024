# The Notes tab

A player keeps free texts about the game on the sheet, in the groups General, Organizations, Allies and Enemies.

## Sub-features

- `notes-empty` is a finished character without any note.
- `notes-groups` writes a text into each group, keeps them while playing, and empties one again.
- `notes-german` names the groups in German.
- `notes-earlier` shows the notes of a character of an earlier version under General.

## How to get to it (user POV)

- Sheet of a character, tab `Notes`. The player writes into a group in place.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A new fighter without notes.** No step of the creation asks for one, so the sheet as text has no section of notes.

```steps
create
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
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "Package A"
goto details
choose "Alignment" "Neutral"
clean
finish
gone "## Notes" "General:" "Organizations:" "Allies:" "Enemies:"
shot empty notes
```

- **The same fighter with a note in every group.** A note changes no value: Constitution is 14 + 1 = 15, so the Dwarf of level 1 has 10 + 2 + 1 = 13 hit points before and after. Damage and a condition leave the notes where they are.

```steps
value resources.hitPoints.max 13
note "General" "Ask about the sealed door below the mill."
note "Organizations" "The Lamplighters pay on the first of the month."
note "Allies" "Old Berta keeps a spare bed."
note "Enemies" "The toll keeper remembers our faces."
see /## Notes\nGeneral: Ask about the sealed door below the mill\.\nOrganizations: The Lamplighters pay on the first of the month\.\nAllies: Old Berta keeps a spare bed\.\nEnemies: The toll keeper remembers our faces\.\n/
value resources.hitPoints.max 13
play hitPoints=5 prone
see /## Notes\nGeneral: Ask about the sealed door below the mill\.\nOrganizations: The Lamplighters pay on the first of the month\.\nAllies: Old Berta keeps a spare bed\.\nEnemies: The toll keeper remembers our faces\.\n/
shot new notes
```

- **In German** the groups have German names and keep their texts, and a group is addressed by its German name.

```steps
locale de
see /## Notizen\nAllgemein: Ask about the sealed door below the mill\.\nOrganisationen: The Lamplighters pay on the first of the month\.\nVerbündete: Old Berta keeps a spare bed\.\nFeinde: The toll keeper remembers our faces\.\n/
note "Verbündete" ""
see /Organisationen: The Lamplighters pay on the first of the month\.\nFeinde: The toll keeper remembers our faces\.\n/
gone "Verbündete:"
locale en
```

- **A rogue of 1.16.0** had one text of notes. It stands unchanged under General, and the other groups are empty until written.

```steps
load migrations/fixtures/1.16.0/rogue-level-4.json
see /## Notes\nGeneral: \*\*Owes\*\* the harbor master a favor\.\n/
gone "Organizations:" "Allies:" "Enemies:"
note "Allies" "A ferry captain who asks no questions."
see /## Notes\nGeneral: \*\*Owes\*\* the harbor master a favor\.\nAllies: A ferry captain who asks no questions\.\n/
shot earlier notes
```

## Gotchas

- `note` takes the label of a group in the current language and refuses any other name. The character has to be finished.
- The sheet as text leaves out an empty group. Only the pictures show how the app words it.
- The sheet as text shows the Markdown as stored. The app renders it.
- Not driven: editing in place, the length limits of the server, and the printed sheet, which has no notes.
