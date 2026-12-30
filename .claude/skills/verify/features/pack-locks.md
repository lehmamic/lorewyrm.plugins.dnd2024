# Locks of a content pack

A player sees before the pick which entries of a content pack are not allowed, with the same reasons as for the entries of the SRD. A choice stays open as long as one entry of the SRD or of a pack fits.

## Sub-features

- `pack-locks-reason` locks a feat, a weapon, and an invocation of a pack with the reason.
- `pack-locks-open` keeps a choice open that only an entry of a pack can fill.
- `pack-locks-class` locks a class of a pack at a level-up when a score is too low.
- `pack-locks-swaps` counts an entry of a pack as a replacement at a level-up.

## How to get to it (user POV)

- Every step of the creation, of `Level up`, and of `Change choices` that offers feats, features, weapons, spells, or classes, in a campaign with a content pack.

## Driving it with verify.mjs

Preconditions: launched. The pack `fixtures/content-packs/dnd-2024-locks` has invented entries.

- **A rogue with an invented origin feat.** The feat asks for a cantrip with a casting time of 1 hour, which no cantrip of the SRD wizard list has. Only Slow Gleam of the pack fits, so the choice is open. A rogue has no training with a Martial weapon that is neither Finesse nor Light, so the Glass Pike is locked like the Greatsword. Intelligence 12 is too low for the Glasswright, who needs 13.

```steps
pack fixtures/content-packs/dnd-2024-locks
create
goto class
select "Rogue"
locked "Weapon Mastery" "Greatsword" "You are not proficient with this weapon."
locked "Weapon Mastery" "Glass Pike" "You are not proficient with this weapon."
choose "Weapon Mastery" "Dagger" "Rapier"
goto background
select "Criminal"
goto species
select "Human"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=15 con=14 int=12 wis=13 cha=10
assign "Ability Scores" dex=2 con=1
goto class
choose "Skills" "Acrobatics" "Perception" "Investigation" "Insight"
choose "Expertise" "Acrobatics" "Perception"
goto species
choose "Size" "Medium"
choose "Skillful" "Persuasion"
choose "Versatile" "Glass Patience"
goto spells
locked "Slow Cantrip" "Fire Bolt" /1 hour/
issue missing
choose "Slow Cantrip" "Slow Gleam"
clean
goto species
choose "Languages" "Dwarvish" "Giant"
choose "feature:rogue-thieves-cant#language" "Elvish"
goto equipment
choose "class:rogue#equipment" "100 GP"
choose "background:criminal#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
```

- **A class of the pack at a level-up.** Intelligence 12 is below 13.

```steps
level-up
goto class
locked "Class" "Glasswright" "Glasswright: Needs Intelligence 13 or higher."
```

- **A feat with an unmet prerequisite.** Glass Oath needs level 4 and Strength 15. The fighter of level 4 has Strength 14.

```steps
pack fixtures/content-packs/dnd-2024-locks
create 4
goto class
select "Fighter"
goto background
select "Sage"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=14 dex=13 con=15 int=8 wis=12 cha=10
assign "Ability Scores" con=2 int=1
goto class
locked "Feat" "Glass Oath" "From level 4, needs Strength 15 or higher."
unlocked "Feat" "Grappler"
locale de
locked "Talent" "Glaseid" "Ab Stufe 4, benötigt Stärke 15 oder höher."
locale en
```

- **Invocations of the pack at a level-up.** Glass Storm needs level 9. Level 3 lets a warlock replace one invocation, so Glass Gleam can take one place, but not together with a second new one.

```steps
pack fixtures/content-packs/dnd-2024-locks
create
goto class
select "Warlock"
locked "Eldritch Invocations" "Glass Storm" "From level 9."
choose "Eldritch Invocations" "Glass Gleam"
choose "Eldritch Invocations" "Armor of Shadows"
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
choose "warlock#cantrips-1" "Chill Touch" "Eldritch Blast"
choose "Prepared Spells" "Hex" "Charm Person"
goto equipment
choose "class:warlock#equipment" "100 GP"
choose "background:sage#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
choose "warlock#eldritch-invocations-2" "Eldritch Mind" "Fiendish Vigor"
goto spells
choose "warlock#prepared-spells-2" "Bane"
finish
level-up
goto hit-points
choose "Hit Points" "Average (5)"
goto features
locked "warlock#eldritch-invocations-2" "Glass Storm" "From level 9."
refuses "warlock#eldritch-invocations-2" "Glass Gleam" "Devil’s Sight"
choose "warlock#eldritch-invocations-2" "Glass Gleam" "Fiendish Vigor"
locked "warlock#eldritch-invocations-1" "Devil’s Sight"
choose "warlock#subclass" "Fiend Patron"
goto spells
choose "warlock#prepared-spells-3" "Hellish Rebuke"
finish
see "Glass Gleam" "Armor of Shadows"
surface warlock features
```

## Gotchas

- An entry of a pack that replaces an SRD entry keeps the facts of the SRD until it is picked. No journey drives this.
- The picks before a level-up are kept, so `locked` names only entries that the character does not have.
