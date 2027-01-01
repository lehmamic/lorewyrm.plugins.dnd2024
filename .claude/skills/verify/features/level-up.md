# Level up

A finished character gains a level: hit points by average or by die, the features of the level, new choices such as a subclass or a feat, and swaps of earlier picks.

## Sub-features

- `level-hit-points` adds the average or the number rolled.
- `level-gains` lists the new features.
- `level-subclass` offers the subclasses of the own class on level 3.
- `level-feat` raises ability scores on level 4, and hit points of all levels follow.
- `level-open-points` refuses to finish while a choice is missing.
- `level-swaps` offers earlier picks that the rules let replace, in the number the level allows.
- `level-repeats` offers what the rules call repeatable again, with the picks of all times in one choice.
- `level-twice` takes the same invocation twice in one choice, with a cantrip or a feat of its own for each, and clears one of the two.
- `level-lost-picks` asks again for a pick that needed a replaced one and says why, also in `Change choices`.
- `level-locks` locks an option that a rule does not allow, and says why.
- `level-of-choice` judges each choice at the level it was made at, in the creation at a higher level and in `Change choices`.
- `level-own-increase` refuses a feat that would meet its prerequisite only with its own increase.

## How to get to it (user POV)

- `Level up` on the sheet of a finished character.
- Command bar on the sheet: `Level up`.

## Driving it with verify.mjs

Preconditions: launched. The first block builds a level 1 fighter with Constitution 15.

- **A fighter of level 1.**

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
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
value resources.hitPoints.max 13
```

- **Level 2, average.** 13 + 6 + 2 for Constitution + 1 for the dwarf.

```steps
level-up
goto hit-points
issue missing
choose "Hit Points" "Average (6)"
clean
goto features
gains "Action Surge"
finish
value resources.hitPoints.max 22
see "Action Surge"
```

- **Level 3, rolled, with a subclass.** 22 + 4 + 2 + 1. An 11 does not exist on a D10.

```steps
level-up
goto hit-points
choose "Hit Points" "Roll (1d10)"
dice "Hit die" 11
issue missing
dice "Hit die" 4
clean
goto features
offers "Fighter Subclass" "Champion"
withholds "Fighter Subclass" "Thief" "Evoker"
issue missing
choose "Fighter Subclass" "Champion"
clean
finish
value resources.hitPoints.max 29
see "Subclass: Champion" "Improved Critical"
```

- **Level 4, a feat.** An epic boon needs level 19 and is locked with that reason. Constitution 15 becomes 16, so all four levels gain one more: 29 + 6 + 2 + 1 + 4.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
locked "Feat" "Boon of Fate" "From level 19."
refuses "Feat" "Boon of Fate"
send "Feat" "Boon of Fate"
issue prerequisite-unmet
choose "Feat" "Ability Score Improvement"
issue missing "Ability Scores"
assign "Ability Scores" con=1 dex=1
clean
finish
value values.con 16
value values.dex 14
value resources.hitPoints.max 42
see "Hit Points 42/42"
shot level-4 features
surface fighter hit-points features
```

- **A Warlock with a Pact of the Tome.** A cantrip the character knows cannot go into the Book of Shadows.

```steps
create
goto class
select "Warlock"
choose "Eldritch Invocations" "Pact of the Tome"
goto background
select "Sage"
goto spells
choose "feat:magic-initiate-wizard#cantrips" "Light" "Prestidigitation"
choose "feat:magic-initiate-wizard#level-1-spell" "Alarm"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" con=2 int=1
goto class
choose "Skills" "Deception" "Intimidation"
goto species
choose "Languages" "Draconic" "Giant"
goto spells
choose "warlock#cantrips-1" "Chill Touch" "Prestidigitation"
choose "Prepared Spells" "Hex" "Charm Person"
locked "feature:warlock-pact-of-the-tome#tome-cantrips" "Chill Touch" "You already know this cantrip."
refuses "feature:warlock-pact-of-the-tome#tome-cantrips" "Chill Touch"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Spare the Dying" "Mending"
choose "feature:warlock-pact-of-the-tome#tome-rituals" "Identify" "Detect Magic"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
```

- **Level 2 replaces an invocation and a cantrip.** One invocation and one cantrip can be replaced, a second cantrip is refused. Agonizing Blast needs a cantrip that deals damage.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "warlock#eldritch-invocations-2" "Agonizing Blast" "Eldritch Mind"
choose "warlock#eldritch-invocations-1" "Armor of Shadows"
goto spells
locked "feature:warlock-agonizing-blast#cantrip" "Prestidigitation" "This cantrip deals no damage."
refuses "feature:warlock-agonizing-blast#cantrip" "Prestidigitation"
choose "feature:warlock-agonizing-blast#cantrip" "Chill Touch"
choose "warlock#prepared-spells-2" "Bane"
refuses "warlock#cantrips-1" "Eldritch Blast" "Poison Spray"
choose "warlock#cantrips-1" "Chill Touch" "Poison Spray"
clean
finish
see "Poison Spray" "Armor of Shadows" "Agonizing Blast"
gone "Pact of the Tome"
```

- **Level 3 refuses a second swap.** The level allows one invocation swap, counted over the choices of level 1 and 2.
The cantrip swap takes away Chill Touch, which Agonizing Blast improved, so that pick is open again.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "warlock#eldritch-invocations-1" "Fiendish Vigor"
refuses "warlock#eldritch-invocations-2" "Agonizing Blast" "Devil’s Sight"
choose "warlock#subclass" "Fiend Patron"
locale de
goto features
answer "Auf dieser Stufe kannst du eine Auswahl durch eine neue ersetzen" "Auf dieser Stufe kannst du nur eine dieser Auswahlen ersetzen."
locale en
goto spells
choose "warlock#prepared-spells-3" "Hellish Rebuke"
choose "warlock#cantrips-1" "Poison Spray" "Eldritch Blast"
issue not-allowed
goto spells
answer "You replaced a pick that this choice needs, so choose again."
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast"
clean
finish
see "Fiendish Vigor" "Eldritch Mind"
surface warlock features spells
```

- **A cantrip that attacks with a weapon.** True Strike makes an attack with a weapon, so it deals damage and needs an attack roll. Its range is Self, too short for Eldritch Spear.

```steps
create 5
goto class
select "Warlock"
goto spells
choose "class:warlock#cantrips-1" "True Strike" "Mage Hand"
goto class
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Repelling Blast"
goto spells
locked "feature:warlock-agonizing-blast#cantrip" "Mage Hand" "This cantrip deals no damage."
locked "feature:warlock-repelling-blast#cantrip" "Mage Hand" "This cantrip needs no attack roll."
choose "feature:warlock-agonizing-blast#cantrip" "True Strike"
choose "feature:warlock-repelling-blast#cantrip" "True Strike"
choose "class:warlock#cantrips-4" "Eldritch Blast"
goto class
choose "class:warlock#eldritch-invocations-5" "Eldritch Spear"
goto spells
locked "feature:warlock-eldritch-spear#cantrip" "True Strike" "The range of this spell is too short."
choose "feature:warlock-eldritch-spear#cantrip" "Eldritch Blast"
```

- **A cantrip that an invocation gives.** Fire Bolt is no Warlock cantrip, but the Pact of the Tome gives it to the Warlock, so Agonizing Blast takes it. It deals fire damage with an attack roll and a range of 120 feet.

```steps
create 5
goto class
select "Warlock"
choose "class:warlock#eldritch-invocations-1" "Pact of the Tome"
goto spells
choose "class:warlock#cantrips-1" "Mage Hand" "Minor Illusion"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Fire Bolt" "Guidance" "Light"
goto class
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Eldritch Spear"
goto spells
offers "feature:warlock-agonizing-blast#cantrip" "Fire Bolt"
locked "feature:warlock-agonizing-blast#cantrip" "Guidance" "This cantrip deals no damage."
choose "feature:warlock-agonizing-blast#cantrip" "Fire Bolt"
choose "feature:warlock-eldritch-spear#cantrip" "Fire Bolt"
```

- **A feat does not meet its prerequisite with its own increase.** Grappler needs Strength or Dexterity 13. With 12 and 11 it is refused, also once its own increase is picked.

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
select "Dwarf"
choose "Languages" "Dwarvish" "Giant"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=12 dex=10 con=15 int=8 wis=13 cha=14
assign "Ability Scores" con=2 dex=1
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Fighter Subclass" "Champion"
finish
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
refuses "Feat" "Grappler"
send "Feat" "Grappler"
assign "feat:grappler#ability-score" str=1
issue prerequisite-unmet
```

- **The same feat and the same invocation twice.** Skilled comes from the human and again at level 4, Agonizing Blast at level 2 and again at level 5,
  as Lessons of the First Ones, whose feats are Magic Initiate and Skilled for the third time. The picks of both times are in one choice, with the origins of both. Charisma 15 gives +2 on the damage of both cantrips.

```steps
create
goto class
select "Warlock"
choose "class:warlock#skills" "Arcana" "Deception"
choose "class:warlock#eldritch-invocations-1" "Eldritch Mind"
goto background
select "Criminal"
goto species
select "Human"
choose "Size" "Medium"
choose "Skillful" "Perception"
choose "Languages" "Elvish" "Dwarvish"
choose "Versatile" "Skilled"
goto species
choose "feat:skilled#skills-or-tools" "Athletics" "Survival" "Flute"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" dex=1 con=2
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Chill Touch"
choose "class:warlock#prepared-spells-1" "Hex" "Charm Person"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Lessons of the First Ones"
goto features
choose "feature:warlock-lessons-of-the-first-ones#feat" "Magic Initiate (Cleric)"
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Guidance" "Light"
choose "feat:magic-initiate-cleric#level-1-spell" "Bless"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Charisma"
choose "class:warlock#prepared-spells-2" "Bane"
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Warlock Subclass" "Fiend Patron"
goto spells
choose "class:warlock#prepared-spells-3" "Invisibility"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
answer "known: Skilled (Species Human)" "known: Alert (Background Criminal)"
choose "class:warlock#feat-4" "Skilled"
goto features
answer "You have the feat Skilled from Class Warlock and Species Human." "Choose 6 skills or tools, in any combination."
issue count-mismatch "Skills or Tools"
choose "feat:skilled#skills-or-tools" "Athletics" "Survival" "Flute" "Nature" "Religion" "Lute"
goto spells
choose "class:warlock#cantrips-4" "Mage Hand"
choose "class:warlock#prepared-spells-4" "Misty Step"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
answer "known: Agonizing Blast (Class Warlock)"
choose "class:warlock#eldritch-invocations-5" "Agonizing Blast" "Lessons of the First Ones"
goto features
answer "You take this once more, so add one pick." "known: Alert (Background Criminal)"
choose "feature:warlock-lessons-of-the-first-ones#feat" "Magic Initiate (Cleric)" "Skilled"
goto features
answer "You have it 3 times" "Choose 9 skills or tools, in any combination."
choose "feat:skilled#skills-or-tools" "Athletics" "Survival" "Flute" "Nature" "Religion" "Lute" "History" "Medicine" "Drum"
goto spells
answer "known: Eldritch Blast (Class Warlock)"
issue count-mismatch
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast" "Chill Touch"
choose "class:warlock#prepared-spells-5" "Fly"
clean
finish
see "Athletics" "Nature" "Lute" "Flute" /Chill Touch: 1d20\+5, 2d10\+2/
```

- **Change choices reports what a replaced cantrip leaves open.** Chill Touch goes, so the second Agonizing Blast needs another cantrip that deals damage.

```steps
change-choices
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Poison Spray"
issue not-allowed
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast"
locked "feature:warlock-agonizing-blast#cantrip" "Chill Touch" "You don’t know this cantrip."
refuses "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast" "Chill Touch"
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast" "Poison Spray"
clean
finish
see "Athletics" "Nature" "Lute" "Flute" /Poison Spray: .*\+2/
gone "Chill Touch"
surface repeated features spells
```

- **The same invocation twice in one choice.** The two invocations of level 2 are both Agonizing Blast. The choices of the second pick end with `(2)`,
  and the second cantrip has to be another one. The first pick is cleared, and the second one keeps its Chill Touch. Charisma 15 gives +2 on the damage.

```steps
create
goto class
select "Warlock"
choose "class:warlock#skills" "Arcana" "Deception"
choose "class:warlock#eldritch-invocations-1" "Eldritch Mind"
goto background
select "Criminal"
goto species
select "Dwarf"
choose "Languages" "Elvish" "Dwarvish"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" dex=1 con=2
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Chill Touch"
choose "class:warlock#prepared-spells-1" "Hex" "Charm Person"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
refuses "class:warlock#eldritch-invocations-2" "Devil’s Sight" "Devil’s Sight"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Agonizing Blast"
goto spells
choose "class:warlock#prepared-spells-2" "Bane"
choose "feature:warlock-agonizing-blast#cantrip" "Eldritch Blast"
locked "Cantrip (2)" "Eldritch Blast" "You already have this."
issue missing
choose "Cantrip (2)" "Chill Touch"
goto features
unpick "class:warlock#eldritch-invocations-2" "Agonizing Blast"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Lessons of the First Ones"
goto features
choose "feature:warlock-lessons-of-the-first-ones#feat" "Savage Attacker"
see "Eldritch Blast: 1d20+4, 1d10 " "Chill Touch: 1d20+4, 1d10+2"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Agonizing Blast"
goto spells
choose "Cantrip (2)" "Eldritch Blast"
finish
see "Eldritch Blast: 1d20+4, 1d10+2" "Chill Touch: 1d20+4, 1d10+2"
value values.proficiencyBonus 2
see "Proficiency Bonus +2"
shot twice features
surface twice features spells
```

- **The first of two is cleared at the next level.** The second Agonizing Blast moves up with its Eldritch Blast, and no other cantrip can take its place.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "Warlock Subclass" "Fiend Patron"
unpick "class:warlock#eldritch-invocations-2" "Agonizing Blast"
choose "class:warlock#eldritch-invocations-2" "Agonizing Blast" "Devil’s Sight"
goto spells
answer "You no longer have this as often as before. Keep an earlier pick here."
locked "feature:warlock-agonizing-blast#cantrip" "Poison Spray" "You don’t know this cantrip."
choose "class:warlock#prepared-spells-3" "Invisibility"
finish
see "Eldritch Blast: 1d20+4, 1d10+2"
gone "Chill Touch: 1d20+4, 1d10+2"
surface cleared features spells
```

- **Lessons of the First Ones twice.** Each gives a feat of its own, and the spells of the second one have their own choices.

```steps
create
goto class
select "Warlock"
choose "class:warlock#skills" "Arcana" "Deception"
choose "class:warlock#eldritch-invocations-1" "Eldritch Mind"
goto background
select "Criminal"
goto species
select "Dwarf"
choose "Languages" "Elvish" "Dwarvish"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" dex=1 con=2
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Chill Touch"
choose "class:warlock#prepared-spells-1" "Hex" "Charm Person"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "class:warlock#eldritch-invocations-2" "Lessons of the First Ones" "Lessons of the First Ones"
goto features
choose "feature:warlock-lessons-of-the-first-ones#feat" "Savage Attacker"
withholds "Feat (2)" "Savage Attacker"
choose "Feat (2)" "Magic Initiate (Wizard)"
goto spells
choose "class:warlock#prepared-spells-2" "Bane"
choose "feat:magic-initiate-wizard#cantrips@2" "Light" "Mending"
choose "feat:magic-initiate-wizard#level-1-spell@2" "Shield"
choose "feat:magic-initiate-wizard#spellcasting-ability@2" "Charisma"
finish
see "Light" "Mending" "Shield"
surface lessons features spells
```

- **A choice offers what its own level allows.** Epic Boons need level 19. The two spells of Wizard level 5 can be of level 3, the first six only of level 1.
  Expertise of Bard level 2 comes before the skills of level 3.

```steps
create 20
goto class
select "Fighter"
locked "class:fighter#feat-4" "Boon of Fate"
locked "class:fighter#feat-16" "Boon of Fate"
send "class:fighter#feat-4" "Boon of Fate"
issue prerequisite-unmet
create 20
goto class
select "Wizard"
goto spells
offers "class:wizard#spellbook-1" "Magic Missile"
withholds "class:wizard#spellbook-1" "Fireball" "Wish"
offers "class:wizard#spellbook-5" "Magic Missile" "Fireball"
withholds "class:wizard#spellbook-5" "Wish"
offers "class:wizard#spellbook-17" "Wish"
create 3
goto class
select "Bard"
choose "class:bard#skills" "Acrobatics" "Deception" "Performance"
choose "class:bard#subclass" "College of Lore"
choose "feature:college-of-lore-bonus-proficiencies#skills" "Arcana" "History" "Nature"
locked "feature:bard-expertise#expertise" "Arcana"
unlocked "feature:bard-expertise#expertise" "Acrobatics"
```

## Gotchas

- The next `level-up` keeps the hit points of the former level under that level and asks again.
- `offers` also finds a feat whose prerequisites are not met. Only `issue prerequisite-unmet` shows that it is refused.
- `choose` sets the whole selection of an earlier choice, so name the picks that stay too.
- Not driven: levels above 5 and the end at level 20. `src/every-class.test.ts` plays every subclass to level 20.
