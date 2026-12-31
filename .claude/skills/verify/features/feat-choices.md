# Choices of feats

A player who gets a feat with a choice finds the choice where the feat comes from, with a text that says which feat it is, where it comes from, what it gives and how much to choose.

## Sub-features

- `feat-place` shows the choice in the step that brings the feat, directly after the pick.
- `feat-explains` names the feat, its origin, what it gives and how much to choose.
- `feat-twice` asks once for a feat that the character has several times, with the amount for all of them.
- `feat-score` locks a feat that needs a score as long as the scores do not reach it.
- `feat-groups` lists skills by ability and then tools by kind, with one counter.
- `feat-known` lists what the character is already proficient in, with the origin.
- `feat-level-up` shows the choice of a feat picked at a level-up in `Features`.

## How to get to it (user POV)

- `My characters`, `Create character`, a `Human` with the feat `Skilled`, or a background with a feat with a choice.
- `Level up` on the sheet at level 4, a feat such as `Ability Score Improvement`.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **A Human Monk with Skilled.** The choice follows the pick in the step of the species. Criminal gives Sleight of Hand, Stealth and Thieves' Tools, the class Acrobatics and Insight.

```steps
create
goto class
select "Monk"
goto background
select "Criminal"
goto species
select "Human"
goto class
choose "class:monk#skills" "Acrobatics" "Insight"
goto species
choose "Size" "Medium"
choose "Versatile" "Skilled"
goto species
answer "You have the feat Skilled from Species Human. You gain proficiency in what you pick. Choose 3 skills or tools, in any combination."
answer "count: 3" "known: Acrobatics (Class Monk)" "known: Insight (Class Monk)" "known: Sleight of Hand (Background Criminal)" "known: Stealth (Background Criminal)" "known: Thieves’ Tools (Background Criminal)"
answer "Skills: Strength: Athletics" "Skills: Intelligence:" "Tools: Artisan's Tools:" "Tools: Musical Instruments:" "Tools: Gaming Sets:" "Tools: Other:"
withholds "Skills or Tools" "Stealth" "Thieves’ Tools"
choose "Skills or Tools" "Arcana" "Lute"
issue count-mismatch "Skills or Tools"
choose "Skills or Tools" "Arcana" "Lute" "Dice"
locale de
goto species
answer "Du hast das Talent Begabt. Herkunft: Spezies Mensch." "Wähle 3 Fertigkeiten oder Werkzeuge in beliebiger Kombination." "known: Heimlichkeit (Hintergrund Krimineller)" "Werkzeuge: Handwerkszeug:" "Werkzeuge: Spiele:"
locale en
choose "Skillful" "Perception"
```

- **The sheet and a feat at level 4.** Dexterity is 15 + 2, and the two points of the feat raise it to 19.

```steps
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=10 dex=15 con=13 int=8 wis=14 cha=12
assign "Ability Scores" dex=2 con=1
goto class
choose "class:monk#tool" "Flute"
goto species
choose "Languages" "Dwarvish" "Elvish"
goto equipment
choose "class:monk#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
see "Arcana"
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Monk Subclass" "Warrior of the Open Hand"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Feat" "Ability Score Improvement"
goto features
answer "You have the feat Ability Score Improvement from Class Monk." "Assign +2 to one ability, or +1 to two."
assign "Ability Scores" dex=2
clean
finish
value values.dex 19
shot level-4 features
surface monk species features
```

- **A feat of the background.** The sage brings Magic Initiate (Wizard) with its spells.

```steps
create
goto class
select "Fighter"
goto background
select "Sage"
goto background
goto spells
answer "You have the feat Magic Initiate (Wizard) from Background Sage. You learn the cantrips you pick. Choose 2 cantrips."
choose "Cantrips" "Fire Bolt" "Light"
choose "Level 1 Spell" "Shield"
choose "Spellcasting Ability" "Intelligence"
clean
```

- **A feat that needs a score.** A character of level 4 picks the class before the scores, so Grappler is open. With Strength 12 and Dexterity 10 it is
  locked with its reason, and with Strength 12 + 1 from the soldier it is open again.

```steps
create 4
goto class
select "Fighter"
unlocked "Feat" "Grappler"
goto background
select "Soldier"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=10 con=15 int=14 wis=13 cha=8
goto class
unlocked "Feat" "Grappler"
goto abilities
assign "Ability Scores" con=2 dex=1
goto class
locked "Feat" "Grappler" "From level 4, needs Strength or Dexterity 13 or higher."
goto abilities
assign "Ability Scores" con=2 str=1
goto class
unlocked "Feat" "Grappler"
```

- **The same feat twice.** Skilled from the species and again at level 4: 2 × 3 = 6 proficiencies in one choice.

```steps
create 4
goto class
select "Fighter"
goto species
select "Human"
choose "Versatile" "Skilled"
goto class
choose "Feat" "Skilled"
goto species
answer "You have it 2 times, and you choose here for all of them." "count: 6"
```

## Gotchas

- The driver prints a choice with its explanation when the step is opened, so `goto` the step again to check it after a pick.
- Tools are printed with the typographic apostrophe of the entry, such as `Thieves’ Tools`, the group labels with a straight one.
- A feat that the game master added cannot be driven, because the pack has no addition kind for feats. `src/feat-choices.test.ts` covers it.
- Not driven: the boons, a feat below an Eldritch Invocation, and feats of content packs. `src/feat-choices.test.ts` and `src/content-pack.test.ts` cover them.
