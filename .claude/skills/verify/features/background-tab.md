# The Background tab

A player sees what the background gives this character, and below it who the character is, in groups that are edited in place.

## Sub-features

- `background-given` lists the raised ability scores, the feat, the two skills and the tool, also a picked one.
- `background-open` leaves out the line of an open pick.
- `background-person` shows alignment, the eight short details and the size category, with the chosen size.
- `background-empty` finishes a character without any detail.
- `background-earlier` keeps the texts of characters of earlier versions, and makes a typed alignment of the rules the picked one.

## How to get to it (user POV)

- Sheet of a character, tab `Background`.
- `Create character`, step `Details`, for the texts and the alignment.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A soldier with a gaming set.** The background gives 3 points to Strength, Dexterity and Constitution, here 2 + 1, the feat Savage Attacker, Athletics and Intimidation, and one kind of Gaming Set. Package A holds the same set, which is equipment and not a second tool.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
see /## Background\nBackground: Soldier\nFeat: Savage Attacker\nSkills: Athletics, Intimidation\n(\n|$)/
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=2 con=1
see /## Background\nBackground: Soldier\nAbility Scores: Strength \+2, Constitution \+1\nFeat: Savage Attacker\nSkills: Athletics, Intimidation\n(\n|$)/
goto class
choose "Skills" "Perception" "Survival"
gone "Tools:"
goto background
choose "Gaming Set" "Dice"
see /## Background\nBackground: Soldier\nAbility Scores: Strength \+2, Constitution \+1\nFeat: Savage Attacker\nSkills: Athletics, Intimidation\nTools: Dice\n(\n|$)/
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "Package A"
see /## Background\nBackground: Soldier\nAbility Scores: Strength \+2, Constitution \+1\nFeat: Savage Attacker\nSkills: Athletics, Intimidation\nTools: Dice\n(\n|$)/
goto details
answer "Alignment (create#alignment, pick)" "field: Faith (person)" "field: Skin (person)" "field: Backstory (backstory)"
choose "Alignment" "Chaotic Good"
fill "Faith" "Keeper of the Lantern"
fill "Gender" "Female"
fill "Age" "41"
fill "Height" "4 ft. 6 in."
fill "Weight" "150 lb."
fill "Eyes" "Grey"
fill "Hair" "Braided, red"
fill "Skin" "Weathered"
fill "Appearance" "A dented helmet and a clean cloak."
fill "Personality" "Sharpens what is already sharp."
fill "Backstory" "Held a bridge that nobody remembers."
clean
finish
see "Alignment: Chaotic Good" "Faith: Keeper of the Lantern" "Gender: Female" "Age: 41" "Height: 4 ft. 6 in." "Weight: 150 lb."
see "Eyes: Grey" "Hair: Braided, red" "Skin: Weathered" "Size Category: Medium"
see "Appearance: A dented helmet and a clean cloak." "Personality: Sharpens what is already sharp." "Backstory: Held a bridge that nobody remembers."
locale de
see /## Hintergrund\nHintergrund: Soldat\nAttributswerte: Stärke \+2, Konstitution \+1\nTalent: Wilder Angreifer\nFertigkeiten: Athletik, Einschüchtern\nWerkzeug: Würfel\n(\n|$)/
see "## Person" "Gesinnung: Chaotisch gut" "Glaube: Keeper of the Lantern" "Geschlecht: Female" "Alter: 41" "Körpergröße: 4 ft. 6 in."
see "Gewicht: 150 lb." "Augen: Grey" "Haare: Braided, red" "Haut: Weathered" "Größenkategorie: Mittelgroß"
see "## Persönlichkeit" "## Aussehen" "## Hintergrundgeschichte"
shot new background
locale en
```

- **No details at all.** Everything but the name and the alignment is optional. The human chooses Small, and the sheet shows that size.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Flail" "Greatsword" "Longbow"
choose "Fighting Style" "Defense"
gone "Ability Scores:" "Feat:" "Skills:" "Tools:"
goto background
select "Soldier"
see /## Background\nBackground: Soldier\nFeat: Savage Attacker\n/
goto species
select "Human"
choose "Size" "Small"
choose "Versatile" "Alert"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
assign "Ability Scores" str=1 dex=1 con=1
see /## Background\nBackground: Soldier\nAbility Scores: Strength \+1, Dexterity \+1, Constitution \+1\nFeat: Savage Attacker\n/
goto class
choose "Skills" "Perception" "Survival"
goto species
choose "Skillful" "Insight"
goto background
choose "Gaming Set" "Dice"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
clean
finish
see "Size Category: Small" "Alignment: Neutral"
gone "Faith:" "Gender:" "Age:" "Height:" "Weight:" "Eyes:" "Hair:" "Skin:" "Appearance:" "Personality:" "Backstory:"
shot empty background
```

- **A cleric of 1.14.0** keeps its four texts. The acolyte of this character raised Intelligence by 2 and Wisdom by 1, and gives the feat Magic Initiate (Cleric), Insight, Religion and Calligrapher's Supplies.

```steps
load migrations/fixtures/1.14.0/cleric-level-3.json
see /## Background\nBackground: Acolyte\nAbility Scores: Intelligence \+2, Wisdom \+1\nFeat: Magic Initiate \(Cleric\)\nSkills: Insight, Religion\nTools: Calligrapher’s Supplies\n(\n|$)/
see "Alignment: Neutral Good" "Appearance: A broad dwarf with flour on both sleeves." "Personality: Counts everything twice." "Backstory: Kept the bakery of a small shrine until the well ran dry." "Size Category: Medium"
shot earlier background
```

- **A fighter of 1.14.0 without texts** has an alignment only. The soldier of this character raised Strength, Dexterity and Constitution by 1 and picked Dragonchess.

```steps
load migrations/fixtures/1.14.0/fighter-level-1.json
see /## Background\nBackground: Soldier\nAbility Scores: Strength \+1, Dexterity \+1, Constitution \+1\nFeat: Savage Attacker\nSkills: Athletics, Intimidation\nTools: Dragonchess\n(\n|$)/
see "Alignment: Lawful Good" "Size Category: Medium"
gone "Faith:" "Appearance:" "Personality:" "Backstory:"
shot bare background
```

## Gotchas

- Further names are kept by the app, not by the plugin. The sheet as text does not list them, only the pictures show their field.
- The section `Proficiencies` also has a line `Tools`. Check the lines of the background as one block.
- `fill` stores what the app stores. The steps of create show `Details` before the review. `Change choices` asks only for the alignment there.
- The pictures show the sheet without editing: an empty detail and the further names have no place on them.
- Not driven: editing in place, the dialog of a group, further names, a content pack, and the printed sheet.
