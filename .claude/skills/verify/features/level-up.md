# Level up

A finished character gains a level: hit points by average or by die, the features of the level, new choices such as a subclass or a feat, and swaps of earlier picks.

## Sub-features

- `level-hit-points` adds the average or the number rolled.
- `level-gains` lists the new features.
- `level-subclass` offers the subclasses of the own class on level 3.
- `level-feat` raises ability scores on level 4, and hit points of all levels follow.
- `level-open-points` refuses to finish while a choice is missing.
- `level-swaps` offers earlier picks that the rules let replace, in the number the level allows.
- `level-lost-picks` asks again for a pick that needed a replaced one, and says why.
- `level-locks` locks an option that a rule does not allow, and says why.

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
assign "Ability Scores" str=2 con=1
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=13 con=14 int=8 wis=12 cha=10
goto skills
choose "Skills" "Perception" "Survival"
choose "Gaming Set" "Dice"
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:fighter#equipment" "Package A"
choose "background:soldier#equipment" "50 GP"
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

- **Level 4, a feat.** An epic boon needs level 19. Constitution 15 becomes 16, so all four levels gain one more: 29 + 6 + 2 + 1 + 4.

```steps
level-up
goto hit-points
choose "Hit Points" "Average (6)"
goto features
choose "Weapon Mastery (Level 4)" "Longsword"
choose "Feat" "Boon of Fate"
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
assign "Ability Scores" con=2 int=1
goto background
choose "feat:magic-initiate-wizard#cantrips" "Light" "Prestidigitation"
choose "feat:magic-initiate-wizard#level-1-spell" "Alarm"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
goto skills
choose "Skills" "Deception" "Intimidation"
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

## Gotchas

- The next `level-up` keeps the hit points of the former level under that level and asks again.
- `offers` also finds a feat whose prerequisites are not met. Only `issue prerequisite-unmet` shows that it is refused.
- `choose` sets the whole selection of an earlier choice, so name the picks that stay too.
- Not driven: levels above 4 and the end at level 20. `src/every-class.test.ts` plays every subclass to level 20.
