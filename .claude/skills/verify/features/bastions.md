# Bastions of a content pack

A character has a bastion from the level that the rules of a content pack set. The SRD has none, so without such a pack the sheet shows nothing.

## Sub-features

- `bastions-none` has no bastion without a pack, and with a pack that has facilities but no rules.
- `bastions-level` starts at the level of the rules and allows more facilities at higher levels.
- `bastions-rules` shows the length of a turn, the note and the tables of events of the rules.
- `bastions-sizes` shows sizes with price, building time and what it takes to enlarge them.
- `bastions-orders` shows orders with their duration, cost, yields, level and sizes.
- `bastions-locks` gives the reason why a facility is locked.
- `bastions-german` names all of it in German.

## How to get to it (user POV)

- The sheet of a finished character, tab Bastion.

## Driving it with verify.mjs

Preconditions: launched, nothing else.

- **No rules, no bastion.** The equipment pack has a facility, but no rules.

```steps
create 8
bastion
answer "none"
pack fixtures/content-packs/dnd-2024-equipment
bastion
answer "none"
```

- **From level 3.** The rules allow 1 Beacon room at level 3, 3 at level 8 and 7 at level 12. Moorings have no limit.

```steps
pack fixtures/content-packs/dnd-2024-bastions
create 2
bastion
answer "none"
create 3
bastion
answer "10 days per turn" "A bastion of tide and lanterns, invented for tests." "Beacon rooms: at most 1" "Tide Berth (no limit, 4 at most)" "Event: Tide Omens"
lacks "Moorings: at most" "Sunken Vault" "Lantern Dock"
create 8
bastion
answer "Beacon rooms: at most 3"
create 12
bastion
answer "Beacon rooms: at most 7"
```

- **Sizes and orders.** The Lantern Gallery has up to 20 squares, so no Deck. The Glass Kiln has a price of its own for the smallest size. Polish Glass
  gives 3d4 × 3 GP after one turn of 10 days.

```steps
create 3
bastion
answer "Nook: 30 GP, 8 days" "Hall: 110 GP, 25 days, enlarge for 90 GP, 15 days" "Nook: 55 GP, 12 days" "Deck: 300 GP, 40 days, enlarge for 100 GP, 9 days"
answer "Light Lanterns: 30 days, costs 4 GP, gives 1d4 × Glass Lamp [missing: From level 8.]" "Polish Glass: 10 days, gives 3d4 × 3 GP"
answer "Chart the Narrows: 5 days, costs 7 SP, gives A new tide chart." "Polish a Lens: 10 days, costs 9 CP, gives 3d4 × 3 GP only Hall, Deck"
```

- **Locks.** The Warden Post asks for level 3, Wisdom 13 and the feat Alert.

```steps
answer "Warden Post" "[missing: Needs Wisdom 13 or higher.]" "[missing: Needs Alert.]" "[met: Prerequisite: a lantern that was lit at sea. The sheet does not check it.]"
answer "Glass Kiln (Beacon rooms, 1 at most) [missing: From level 8.]"
```

- **A finished character, in German.** The Barbarian has the feat Alert.

```steps
load migrations/fixtures/1.44.0/barbarian-level-9.json
locale de
bastion
answer "Leuchträume: at most 3" "[met: Ab Stufe 8.]" "Benötigt Wachsam."
locale en
```

## Gotchas

- `shot` and `surface` fail for a character with a bastion: the CLI refuses the id `_holding` of the tab that the app adds. For pictures, open
  `npx lorewyrm plugin preview . --character <file> --with fixtures/content-packs/dnd-2024-bastions --no-open` with Playwright and go to the tab
  Bastion.
- The driver prints what the plugin answers. Building, giving orders and calling a turn are the part of the app and its game master.
- The words around the names, such as "at most", are those of the driver and stay English.
