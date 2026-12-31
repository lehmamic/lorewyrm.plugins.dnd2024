# The tab Spells

A player sees the values of spellcasting on top, then one table per spell level with its slots, and changes after a rest the spell lists that the
rules allow.

## Sub-features

- `spells-values` shows the spellcasting modifier with its ability, the spell attack that can be rolled, and the save DC, or none of them. A class without spells has them too when its species or a feat brings spells.
- `spells-groups` puts every spell under its level, with the slots of that level and the pact slots of the Warlock.
- `spells-row` gives each spell its facts, marks, origin words and rolls, with the own ability of a species or feat.
- `spells-pact-level` gives the spells of a Warlock the dice of the pact slots, and names the level.
- `spells-healing` counts Disciple of Life in the healing of a spell slot and Supreme Healing as the maximum of the dice.
- `spells-book` keeps the spellbook as a list of its own, by level.
- `spells-pencils` offers one pencil per list at a rest, with its amounts, and refuses a wrong change. A list that changes only at a level-up says so.

## How to get to it (user POV)

- Sheet, tab `Spells`.
- The pencil at a list, or the offer after a Short or Long Rest.

## Driving it with verify.mjs

Preconditions: launched. The step `spells` prints the values on top, the groups with their slots and rows, and the spellbook. The step `pencils` prints one
line per list that can change, with its picks and the rests after which it changes, or `level-up`.

- **A tiefling paladin of level 5.** Charisma 14 + 2 = 16 gives +3: attack +3 + 3 = 6, DC 8 + 6 = 14. The legacy casts with Intelligence 12: Fire Bolt has
  +1 + 3 = 4 and Hellish Rebuke DC 12. Slots 4 and 2. A paladin replaces one spell after a Long Rest.

```steps
create 5
goto class
select "Paladin"
choose "Weapon Mastery" "Longsword" "Javelin"
choose "Paladin Subclass" "Oath of Devotion"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" cha=2
choose "Fighting Style" "Fighting Style Feat"
choose "feature:paladin-fighting-style#fighting-style-feat" "Defense"
goto background
select "Soldier"
goto species
select "Tiefling"
choose "Size" "Medium"
choose "Fiendish Legacy" "Infernal"
goto spells
choose "species:tiefling#spellcasting-ability" "Intelligence"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=15 dex=10 con=13 int=12 wis=8 cha=14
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
choose "class:paladin#prepared-spells-5" "Magic Weapon"
goto details
choose "Alignment" "Neutral"
finish
value values.spellAttack 6
value values.spellSaveDc 14
value resources.spellSlots.level1.max 4
value resources.spellSlots.level2.max 2
spells
answer "Spellcasting Modifier: +3 (CHA) | Spell Attack: 6, rolls CHA 1d20+6 | Spell Save DC: 14"
answer "### Cantrips" "### Level 1 | Level 1 Slots 4/4 (long-rest)" "### Level 2 | Level 2 Slots 2/2 (long-rest)"
answer /- Fire Bolt \|[^\n]*Fire Bolt: 1d20\+4, 2d10 fire/ /- Hellish Rebuke \|[^\n]*Species, always prepared[^\n]*DC 12/ /- Bless \|[^\n]*\| Concentration\n/
answer /- Cure Wounds \|[^\n]*2d8\+3 healing/
pencils
answer "Prepared Spells (paladin-prepared-spells) under Spellcasting: Bless, Cure Wounds, Command, Heroism, Searing Smite, Magic Weapon [long-rest 1 new]"
lacks "Thaumaturgy" "Fire Bolt"
change "class:paladin#prepared-spells-2" "Divine Favor"
refuses-change "class:paladin#prepared-spells-3" "Bless"
spells
answer "- Divine Favor |"
lacks "- Command |"
shot paladin spells
locale de
spells
answer "Heilung" "immer vorbereitet" "### 1. Grad"
lacks "healing" "always prepared"
locale en
```

- **A warlock of level 11.** Charisma 15 + 2 + 2 = 19 gives +4: attack +4 + 4 = 8, DC 16. Three pact slots of level 5, back after either rest. Eldritch
  Blast has three beams of 1d10. Magic Initiate casts with Wisdom 11. Slots of level 5 are four levels above Burning Hands: 3d6 + 4d6 = 7d6. Fireball has
  8d6 + 2d6 = 10d6. Cure Wounds of the feat is cast once without a slot with 2d8, and with a slot with 2d8 + 4 × 2d8 = 10d8. Circle of Death keeps 8d8. Only the Book of Shadows changes after a
  rest, the other lists change by one spell at a level-up.

```steps
create 11
goto class
select "Warlock"
choose "class:warlock#eldritch-invocations-1" "Pact of the Tome"
choose "class:warlock#eldritch-invocations-2" "Devil’s Sight" "Fiendish Vigor"
choose "class:warlock#eldritch-invocations-5" "Eldritch Mind" "Mask of Many Faces"
choose "class:warlock#eldritch-invocations-7" "Misty Visions"
choose "class:warlock#eldritch-invocations-9" "Otherworldly Leap"
choose "Warlock Subclass" "Fiend Patron"
choose "class:warlock#feat-4" "Ability Score Improvement"
assign "feat:ability-score-improvement#abilities" cha=2
choose "class:warlock#feat-8" "Alert"
choose "Fiendish Resilience" "Fire"
goto background
select "Acolyte"
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Spare the Dying"
choose "feat:magic-initiate-cleric#level-1-spell" "Cure Wounds"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Wisdom"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=12 wis=10 cha=15
assign "Ability Scores" cha=2 wis=1
goto class
choose "Skills" "Deception" "Intimidation"
goto species
choose "Languages" "Orc" "Draconic"
goto equipment
choose "class:warlock#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto spells
choose "class:warlock#cantrips-1" "Eldritch Blast" "Prestidigitation"
choose "class:warlock#cantrips-4" "Chill Touch"
choose "class:warlock#cantrips-10" "Mage Hand"
choose "class:warlock#prepared-spells-1" "Hex" "Bane"
choose "class:warlock#prepared-spells-2" "Charm Person"
choose "class:warlock#prepared-spells-3" "Comprehend Languages"
choose "class:warlock#prepared-spells-4" "Misty Step"
choose "class:warlock#prepared-spells-5" "Mirror Image"
choose "class:warlock#prepared-spells-6" "Counterspell"
choose "class:warlock#prepared-spells-7" "Fly"
choose "class:warlock#prepared-spells-8" "Dimension Door"
choose "class:warlock#prepared-spells-9" "Hold Monster"
choose "class:warlock#prepared-spells-11" "Scrying"
choose "feature:warlock-mystic-arcanum#arcanum-6" "Circle of Death"
choose "feature:warlock-pact-of-the-tome#tome-cantrips" "Guidance" "Light" "Message"
choose "feature:warlock-pact-of-the-tome#tome-rituals" "Detect Magic" "Identify"
goto details
choose "Alignment" "Neutral"
finish
value values.spellAttack 8
value values.spellSaveDc 16
value values.pactSlotLevel 5
value resources.pactSlots.max 3
spells
answer "Spellcasting Modifier: +4 (CHA) | Spell Attack: 8, rolls CHA 1d20+8 | Spell Save DC: 16"
answer "### Level 5 | Pact Magic Slots 3/3 (short-rest)" /### Level 6\n- Circle of Death \|[^\n]*always prepared/
answer /Eldritch Blast \(3 attacks\): 1d20\+8, 1d10 force/ /Sacred Flame: DC 12 DEX[^\n]*3d8 radiant/ /- Detect Magic \|[^\n]*Ritual/
answer /Burning Hands \|[^\n]*Level 5: 7d6 fire/ /Fireball \|[^\n]*Level 5: 10d6 fire/ "Level 1: 2d8 healing; Level 5: 10d8 healing" /Circle of Death \|[^\n]*: 8d8 necrotic/
pencils
answer /Cantrips [^\n]*under Pact of the Tome: Guidance, Light, Message \[short-rest, long-rest\]/ /Detect Magic, Identify \[short-rest, long-rest\]/
answer "(warlock-cantrips) under Pact Magic: Eldritch Blast, Prestidigitation, Chill Touch, Mage Hand [level-up 1 new]"
answer /Prepared Spells \(warlock-prepared-spells\)[^\n]*\[level-up 1 new\]/ "under Mystic Arcanum: Circle of Death [level-up 1 new]" "under Magic Initiate (Cleric): Sacred Flame, Spare the Dying [level-up 1 new]"
lacks /(Prepared Spells|Circle of Death|Sacred Flame)[^\n]*-rest/
refuses-change "feature:warlock-mystic-arcanum#arcanum-6" "Eyebite"
shot warlock spells
```

- **A high elf wizard of level 5.** Intelligence 15 + 2 + 1 = 18 gives +4: attack +3 + 4 = 7, DC 15. The High Elf cantrip casts with Charisma 10. Slots
  4, 3 and 2, 6 + 4 × 2 = 14 spells in the book, and 2 + 1 = 3 of the Evocation Savant. Prepared spells change after a Long Rest, and one after a Short Rest with Memorize Spell. One cantrip of the class and
  the one of the lineage change after a Long Rest.

```steps
create 5
goto class
select "Wizard"
choose "Wizard Subclass" "Evoker"
choose "Feat" "Ability Score Improvement"
assign "Ability Scores" int=1 con=1
goto background
select "Acolyte"
goto spells
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Guidance"
choose "feat:magic-initiate-cleric#level-1-spell" "Bless"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Wisdom"
goto species
select "Elf"
choose "species:elf#lineage" "High Elf"
goto spells
choose "species:elf#spellcasting-ability" "Charisma"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=15 wis=12 cha=10
assign "Ability Scores" int=2 wis=1
goto class
choose "Skills" "Arcana" "History"
goto species
choose "species:elf#keen-senses" "Perception"
choose "Languages" "Elvish" "Draconic"
goto class
choose "Scholar" "Arcana"
goto equipment
choose "class:wizard#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto spells
choose "class:wizard#cantrips-1" "Fire Bolt" "Light" "Mage Hand"
choose "class:wizard#cantrips-4" "Message"
choose "class:wizard#spellbook-1" "Magic Missile" "Mage Armor" "Shield" "Sleep" "Thunderwave" "Identify"
choose "class:wizard#spellbook-2" "Feather Fall" "Burning Hands"
choose "class:wizard#spellbook-3" "Scorching Ray" "Invisibility"
choose "class:wizard#spellbook-4" "Hold Person" "Web"
choose "class:wizard#spellbook-5" "Fireball" "Counterspell"
choose "class:wizard#prepared-spells-1" "Magic Missile" "Mage Armor" "Shield" "Sleep"
choose "class:wizard#prepared-spells-2" "Thunderwave"
choose "class:wizard#prepared-spells-3" "Scorching Ray"
choose "class:wizard#prepared-spells-4" "Web"
choose "class:wizard#prepared-spells-5" "Fireball" "Counterspell"
choose "species:elf#high-elf-cantrip" "Ray of Frost"
choose "feature:evoker-evocation-savant#savant-spells" "Shatter" "Chromatic Orb"
choose "feature:evoker-evocation-savant#savant-spells-5" "Lightning Bolt"
goto details
choose "Alignment" "Neutral"
finish
value values.spellAttack 7
value values.spellSaveDc 15
value resources.spellSlots.level3.max 2
see /## Spellbook\n/
spells
answer "Spellcasting Modifier: +4 (INT)" "### Level 3 | Level 3 Slots 2/2 (long-rest)" "### Spellbook (17)" "level 1: " "level 3: "
answer /Fire Bolt: 1d20\+7, 2d10 fire/ /Ray of Frost: 1d20\+3, 2d8 cold/
answer /### Level 1 \|[^\n]*\n(- [^\n]*\n)*?- Magic Missile \|/ /level 1: [^\n]*Magic Missile/ /level 1: [^\n]*Feather Fall/
lacks "- Feather Fall |"
pencils
answer "(wizard-cantrips) under Spellcasting: Fire Bolt, Light, Mage Hand, Message [long-rest 1 new]"
answer /\(wizard-prepared-spells\) under [^\n]*\[short-rest 1 new, long-rest\]/ /Ray of Frost \[long-rest 1 new\]/
answer "under Magic Initiate (Cleric): Sacred Flame, Guidance [level-up 1 new]" "under Magic Initiate (Cleric): Bless [level-up 1 new]"
lacks "wizard-spellbook" /(Sacred Flame|Bless)[^\n]*-rest/
change "class:wizard#prepared-spells-2" "Feather Fall"
refuses-change "class:wizard#prepared-spells-3" "Magic Missile"
refuses-change "class:wizard#prepared-spells-3" "Haste"
spells
answer "- Feather Fall |"
lacks "- Thunderwave |"
shot wizard spells
```

- **A fighter has nothing of it.** No value, no roll, no group and no pencil.

```steps
create
goto class
select "Fighter"
choose "class:fighter#weapon-mastery-1" "Longsword" "Flail" "Longbow"
choose "Fighting Style" "Defense"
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
spells
lacks "Spell" "###"
pencils
answer "nothing"
gone "Spell Attack" "Spellcasting Modifier" "Spell Save DC" "Spellbook"
shot fighter
```

- **A fighter with the spells of a species.** Charisma 10 gives +0: attack 0 + 2 = 2, DC 8 + 2 = 10.

```steps
create
goto class
select "Fighter"
choose "Weapon Mastery" "Longsword" "Flail" "Longbow"
choose "Fighting Style" "Defense"
goto background
select "Soldier"
goto species
select "Tiefling"
choose "Size" "Medium"
choose "Fiendish Legacy" "Infernal"
goto spells
choose "species:tiefling#spellcasting-ability" "Charisma"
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
choose "class:fighter#equipment" "155 GP"
choose "background:soldier#equipment" "50 GP"
goto details
choose "Alignment" "Neutral"
finish
spells
answer "Spellcasting Modifier: +0 (CHA) | Spell Attack: 2, rolls CHA 1d20+2 | Spell Save DC: 10" "- Fire Bolt |" "- Thaumaturgy |"
```

- **Spell Mastery of a wizard of level 18.** Detect Magic and Web are in the spellbook. After a Long Rest one of the two
  spells changes, not both. The app shows both fields and counts them together.

```steps
create 18
goto class
select "Wizard"
choose "class:wizard#skills" "Insight" "Investigation"
choose "Wizard Subclass" "Evoker"
goto background
select "Sage"
goto species
select "Dwarf"
choose "Languages" "Elvish" "Dwarvish"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=8 dex=14 con=13 int=15 wis=12 cha=10
assign "Ability Scores" int=2 con=1
goto details
choose "Alignment" "Neutral"
goto equipment
choose "class:wizard#equipment" "Package A"
choose "background:sage#equipment" "50 GP"
goto class
choose "feature:wizard-scholar#scholar" "Arcana"
choose "class:wizard#feat-4" "Alert"
choose "class:wizard#feat-8" "Savage Attacker"
choose "class:wizard#feat-12" "Magic Initiate (Cleric)"
choose "class:wizard#feat-16" "Magic Initiate (Druid)"
goto spells
choose "class:wizard#spellbook-1" "Shield" "Magic Missile" "Misty Step" "Detect Magic" "Scorching Ray" "Mage Armor"
choose "class:wizard#spellbook-2" "Web" "Burning Hands"
choose "class:wizard#spellbook-3" "Alarm" "Alter Self"
choose "class:wizard#spellbook-4" "Animate Dead" "Animate Objects"
choose "class:wizard#spellbook-5" "Antimagic Field" "Antipathy/Sympathy"
choose "class:wizard#spellbook-6" "Arcane Eye" "Arcane Lock"
choose "class:wizard#spellbook-7" "Astral Projection" "Augury"
choose "class:wizard#spellbook-8" "Banishment" "Befuddlement"
choose "class:wizard#spellbook-9" "Bestow Curse" "Arcane Hand"
choose "class:wizard#spellbook-10" "Blight" "Blindness/Deafness"
choose "class:wizard#spellbook-11" "Blink" "Blur"
choose "class:wizard#spellbook-12" "Chain Lightning" "Charm Monster"
choose "class:wizard#spellbook-13" "Charm Person" "Chromatic Orb"
choose "class:wizard#spellbook-14" "Circle of Death" "Clairvoyance"
choose "class:wizard#spellbook-15" "Clone" "Cloudkill"
choose "class:wizard#spellbook-16" "Color Spray" "Comprehend Languages"
choose "class:wizard#spellbook-17" "Cone of Cold" "Confusion"
choose "class:wizard#spellbook-18" "Conjure Elemental" "Conjure Minor Elementals"
choose "feature:evoker-evocation-savant#savant-spells" "Continual Flame" "Darkness"
choose "feature:evoker-evocation-savant#savant-spells-5" "Delayed Blast Fireball"
choose "feature:evoker-evocation-savant#savant-spells-7" "Fire Shield"
choose "feature:evoker-evocation-savant#savant-spells-9" "Fireball"
choose "feature:evoker-evocation-savant#savant-spells-11" "Forcecage"
choose "feature:evoker-evocation-savant#savant-spells-13" "Gust of Wind"
choose "feature:evoker-evocation-savant#savant-spells-15" "Ice Storm"
choose "feature:evoker-evocation-savant#savant-spells-17" "Tiny Hut"
choose "feature:wizard-spell-mastery#level-1-spell" "Magic Missile"
choose "feature:wizard-spell-mastery#level-2-spell" "Scorching Ray"
choose "class:wizard#cantrips-1" "Acid Splash" "Chill Touch" "Dancing Lights"
choose "class:wizard#prepared-spells-1" "Shield" "Misty Step" "Detect Magic" "Mage Armor"
choose "class:wizard#prepared-spells-2" "Web"
choose "class:wizard#prepared-spells-3" "Burning Hands"
choose "class:wizard#cantrips-4" "Elementalism"
choose "class:wizard#prepared-spells-4" "Alarm"
choose "class:wizard#prepared-spells-5" "Alter Self" "Animate Dead"
choose "class:wizard#prepared-spells-6" "Animate Objects"
choose "class:wizard#prepared-spells-7" "Antimagic Field"
choose "class:wizard#prepared-spells-8" "Antipathy/Sympathy"
choose "class:wizard#prepared-spells-9" "Arcane Eye" "Arcane Lock"
choose "class:wizard#cantrips-10" "Fire Bolt"
choose "class:wizard#prepared-spells-10" "Astral Projection"
choose "class:wizard#prepared-spells-11" "Augury"
choose "class:wizard#prepared-spells-13" "Banishment"
choose "class:wizard#prepared-spells-14" "Befuddlement"
choose "class:wizard#prepared-spells-15" "Bestow Curse"
choose "class:wizard#prepared-spells-16" "Arcane Hand" "Blight"
choose "class:wizard#prepared-spells-17" "Blindness/Deafness"
choose "class:wizard#prepared-spells-18" "Blink"
choose "feat:magic-initiate-cleric#cantrips" "Guidance" "Light"
choose "feat:magic-initiate-cleric#level-1-spell" "Bane"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Intelligence"
choose "feat:magic-initiate-druid#cantrips" "Druidcraft" "Mending"
choose "feat:magic-initiate-druid#level-1-spell" "Animal Friendship"
choose "feat:magic-initiate-druid#spellcasting-ability" "Intelligence"
choose "feat:magic-initiate-wizard#cantrips" "Mage Hand" "Message"
choose "feat:magic-initiate-wizard#level-1-spell" "Disguise Self"
choose "feat:magic-initiate-wizard#spellcasting-ability" "Intelligence"
finish
pencils
answer "Level 1 Spell (wizard-spell-mastery) under Spell Mastery: Magic Missile [long-rest 1 new]" "Level 2 Spell (wizard-spell-mastery) under Spell Mastery: Scorching Ray [long-rest 1 new]"
refuses-change "feature:wizard-spell-mastery#level-1-spell" "Detect Magic" and "feature:wizard-spell-mastery#level-2-spell" "Web"
answer "Only 1 can change at a long-rest, not Detect Magic, Web."
change "feature:wizard-spell-mastery#level-2-spell" "Web"
changeable
answer "(dnd-2024:feature:wizard-spell-mastery#level-1-spell): Magic Missile" "(dnd-2024:feature:wizard-spell-mastery#level-2-spell): Web"
```

- **A Life cleric of level 17.** Wisdom 15 + 2 is 17, which gives +3. Supreme Healing takes the maximum of every die, and Disciple of Life adds 2 + the level of the slot: Cure Wounds 16 + 3 + 3 = 22, Mass Cure Wounds 40 + 3 + 7 = 50, Heal 70 + 8 = 78. Healing Word of Magic Initiate can be cast without a slot and has both lines. Divine Spark heals 24 + 3 = 27 and keeps its damage dice.

```steps
create 17
goto class
select "Cleric"
goto background
select "Acolyte"
goto species
select "Dwarf"
goto abilities
choose "Method" "Standard array"
assign "Standard array" str=14 dex=8 con=13 int=10 wis=15 cha=12
assign "Ability Scores" wis=2 int=1
goto class
choose "Skills" "History" "Medicine"
choose "Cleric Subclass" "Life Domain"
choose "class:cleric#feat-4" "Alert"
choose "class:cleric#feat-8" "Grappler"
choose "class:cleric#feat-12" "Savage Attacker"
choose "class:cleric#feat-16" "Ability Score Improvement"
assign "feat:ability-score-improvement#abilities" con=2
choose "Divine Order" "Protector"
choose "Blessed Strikes" "Divine Strike"
goto species
choose "Languages" "Dwarvish" "Giant"
goto equipment
choose "class:cleric#equipment" "Package A"
choose "background:acolyte#equipment" "50 GP"
goto spells
choose "class:cleric#cantrips-1" "Guidance" "Light" "Mending"
choose "class:cleric#prepared-spells-1" "Bane" "Command" "Guiding Bolt" "Sanctuary"
choose "class:cleric#prepared-spells-2" "Shield of Faith"
choose "class:cleric#prepared-spells-3" "Prayer of Healing"
choose "class:cleric#cantrips-4" "Resistance"
choose "class:cleric#prepared-spells-4" "Spiritual Weapon"
choose "class:cleric#prepared-spells-5" "Spirit Guardians" "Dispel Magic"
choose "class:cleric#prepared-spells-6" "Daylight"
choose "class:cleric#prepared-spells-7" "Guardian of Faith"
choose "class:cleric#prepared-spells-8" "Locate Creature"
choose "class:cleric#prepared-spells-9" "Flame Strike" "Insect Plague"
choose "class:cleric#cantrips-10" "Thaumaturgy"
choose "class:cleric#prepared-spells-10" "Raise Dead"
choose "class:cleric#prepared-spells-11" "Heal"
choose "class:cleric#prepared-spells-13" "Regenerate"
choose "class:cleric#prepared-spells-15" "Earthquake"
choose "class:cleric#prepared-spells-17" "Mass Heal"
choose "feat:magic-initiate-cleric#cantrips" "Sacred Flame" "Spare the Dying"
choose "feat:magic-initiate-cleric#level-1-spell" "Healing Word"
choose "feat:magic-initiate-cleric#spellcasting-ability" "Wisdom"
goto class
assign "Ability Score Increase" str=1
goto details
choose "Alignment" "Neutral"
finish
spells
answer "Cure Wounds: 22 healing" "Healing Word: 11 healing; Healing Word (Disciple of Life): 14 healing"
answer "Prayer of Healing: 20 healing" "Mass Healing Word: 16 healing" "Mass Cure Wounds: 50 healing"
answer "Heal: 78 healing" "Regenerate: 56 healing"
see /- Divine Spark: DC 17 CON, 3d8\+3 necrotic or radiant; 27 healing /
```

## Gotchas

- The class choices of one level each are one list. `pencils` shows them as one, `change` takes one of them by its key, with all its picks.
- The server checks neither the rest nor the amount. `change` counts as the app does: the choices of a list share the amount. A spell picked twice and a spell outside the spellbook are refused.
- `spells` shows the facts from the data of the entry. The app takes them from the description and builds the table itself, so look at the pictures.
- Pictures show no pencils. `pencils` proves them.
- Not driven: Bard, Cleric, Druid, Ranger and Sorcerer, Signature Spells, a content pack, and the printed sheet.
