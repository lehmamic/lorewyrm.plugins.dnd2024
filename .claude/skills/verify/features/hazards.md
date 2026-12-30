# Hazards in an encounter

A game master puts a trap, a hazard, an environmental effect or a siege weapon into an encounter. Its saving throw, damage and size fit the levels of the party.

## Sub-features

- `hazards-party` finds the range of levels from the average level of the party.
- `hazards-chosen` takes the range that the game master chose.
- `hazards-text` shows the values of the range in the text as well as in the rolls and facts, in both languages.
- `hazards-stone` shows armor class, hit points and damage threshold of a trap that can be attacked.
- `hazards-pack` scales a hazard of a content pack, and adds damage that the hazard does not have at low levels.
- `hazards-siege` shows a siege weapon with its hit points, the same at every level.
- `hazards-environment` shows an environmental effect, the same at every level.

## How to get to it (user POV)

- `Encounters` of a campaign, then add a hazard. The range of levels stands next to it, and the game master can choose another.
- In the fight, the hazard with its hit points, text and dice.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **The level of the party.** Levels 3, 3, 4 and 8 have the average 18 / 4 = 4.5, rounded 5. So the Collapsing Roof is that of levels 5–10: DC 15 and 4d10, on average 22. Levels 4, 4 and 5 have the average 4.33, rounded 4, so it stays at DC 13 and 2d10.

```steps
hazard "Collapsing Roof" party=3,3,4,8
answer "Levels: 1–4, [5–10], 11–16, 17–20" "Roll save: save dex DC 15" "Roll bludgeoning: damage 4d10 bludgeoning" "Deadly Trap (Levels 5–10)" "DC 15 Dexterity saving throw, taking 22 (4d10) Bludgeoning" "Roll detect: check wis DC 11" "Hit points: none"
lacks "DC 13" "2d10"
hazard "Collapsing Roof" party=4,4,5
answer "Levels: [1–4], 5–10" "Roll save: save dex DC 13" "11 (2d10)"
```

- **The level that the game master chose.** It counts more than the party. The net asks for the same DC to escape as for the save, the checks to detect and to set it stay.

```steps
hazard "Falling Net" party=3,3 level=11
answer "1–4, 5–10, [11–16], 17–20" "Roll save: save dex DC 14" "Roll escape: check str DC 14" "Roll detect: check wis DC 11" "Roll set: check dex DC 13" "DC 14 Strength (Athletics)"
```

- **Sizes.** A pit of 30 feet is 9 meters deep, a Cone of 60 feet is 18 meters long.

```steps
hazard "Spiked Pit" level=5
answer "Fact Depth: 30 ft." "30-foot-deep pit" "10 (3d6) Bludgeoning" "13 (3d8) Piercing"
hazard "Fire-Casting Statue" level=11
answer "Fact Area of Effect: Cone, 60 ft." "exhales a 60-foot Cone" "55 (10d10) Fire"
locale de
hazard "Stachelgrube" level=5
answer "Fact Tiefe: 30 Fuß" "ist 9 Meter tief" "(Stufen 5–10)" /10\s\(3W6\) Wuchtschaden/ /13\s\(3W8\) Stichschaden/
lacks "drei Meter tief" "1W6"
hazard "Feuerwirkende Statue" level=11
answer "Fact Wirkungsbereich: Kegel, 60 Fuß" /Kegel von 18\sMetern/ "55 (10W10) Feuerschaden"
locale en
```

- **A trap that can be attacked.** The stone has AC 17, 100 hit points and a damage threshold of 10. It is deadly at levels 11–16 and a nuisance at 17–20. A party below takes the lowest range.

```steps
hazard "Rolling Stone" party=5,5
answer "Levels: [11–16], 17–20" "Fact AC: 17" "Fact HP: 100" "Fact Damage Threshold: 10" "Fact Trigger: A creature moves onto a pressure plate" "Hit points: 100" "Roll bludgeoning: damage 10d10"
hazard "Rolling Stone" party=18
answer "11–16, [17–20]" "Hit points: 100"
locale de
hazard "Rollender Stein" party=12
answer "Fact RK: 17" "Fact TP: 100" "Fact Schadensschwellenwert: 10"
locale en
```

- **A hazard of a content pack.** The Singing Pane of the fixture pack is for levels 5–10, with one row for 11–16: DC 16, 6d10 Thunder and 2d6 Psychic, which it does not deal before.

```steps
pack fixtures/content-packs/dnd-2024-equipment
hazard "Singing Pane" party=6,6
answer "Levels: [5–10], 11–16" "Roll save: save con DC 14" "Roll thunder: damage 3d10 thunder" "Fact AC: 12" "Fact Damage Threshold: 3" "Hit points: 18"
lacks "Roll psychic"
hazard "Singing Pane" party=12,13
answer "5–10, [11–16]" "DC 16 Constitution" "33 (6d10) Thunder damage" "Roll psychic: damage 2d6 psychic" "30-foot-radius Sphere. Each" "Fact Area of Effect: Sphere, 30 ft."
locale de
hazard "Singende Scheibe" party=12
answer "Fact RK: 12" "Radius von 9 Metern zurück" "33 (6W10) Schallschaden" "Fact Wirkungsbereich: Kugel, 30 Fuß"
locale en
```

- **Siege equipment.** It has no levels and no lines at the head of its text, so the facts of the compendium stand there.

```steps
pack fixtures/content-packs/dnd-2024-equipment
hazard "Brine Thrower" party=20
answer "Levels: none" "Fact AC: 14" "Fact HP: 60" "Fact Damage Threshold: 5" "Hit points: 60" "Roll shot: attack attack +6" "Roll brine: damage 4d6 acid"
locale de
hazard "Solewerfer"
answer "Fact RK: 14" "Fact TP: 60" "Hit points: 60"
locale en
```

- **Environmental effects.** The same at every level. A piece of gear is no hazard of an encounter.

```steps
hazard "Extreme Cold" party=17
answer "Levels: none" "Hit points: none" "DC 10 Constitution saving throw"
lacks "Fact "
locale de
hazard "Extreme Kälte" party=17
answer "Levels: none" "SG-10-Konstitutionsrettungswurf"
locale en
refuses-hazard "Backpack" "no item for an encounter"
```

## Gotchas

- An entry has the name of the current language. `Rolling Stone` is not found after `locale de`.
- The text under `At Higher Levels` stays as it is, so it names the values of every range.
- The step prints feet. The app turns them into meters for a reader who wants that.
- Hazards give no XP, so `encounter` in [Prepare a fight](prepare-fight.md) does not take them.
