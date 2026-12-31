# Verification map of dnd-2024

How a player or game master reaches each feature of the plugin, and what proves that it works. Read this index, then the file of the feature.

## Baseline preconditions

- `verify.mjs launch` has printed `Ready` and `verify.mjs doctor` has no `FAIL`.
- Every journey starts on empty state in English, so they run in any order and need no seed data.
- Only the SRD pack inside the package is known, unless a step `pack` loads another content pack.

## Driving conventions

- `verify.mjs journey <file name>` runs all `steps` blocks of a file from top to bottom as one drive. The map is what is executed.
- Names in double quotes are exact and in the current language. Entry ids and choice keys do not change with the language.
- An expected number comes from the rules, with the sum written next to it. Never copy it from the output of the driver.
- When a journey fails because the plugin changed on purpose, change the map in the same commit. Never remove or weaken a step to make it pass.
- Use invented names, and rules content from the SRD 5.2.1 only.
- `shot` in the map names the tabs that show the subject of the feature, and only tabs that the character has. The header of the sheet is on every picture.
  `shot sheet` in [Create a character](create-character.md) names none and so takes the whole sheet.
- `surface` in the map stands where a character is finished, and names the steps that show the subject of the feature. `change` is the dialog of a choice
  changed after a rest.

## Proof and skip reporting

- Name the feature, the sub-features you drove and the folder of the evidence.
- Name the entry points you did not drive. The pictures of `shot` show the sheet, the ones of `surface` the steps of the workflows and the dialog after a
  rest. The rest of the app was not driven.
- Name the pictures that you looked at, and the ones that are missing.
- A step that cannot be reached is reported with the step and the precondition that is missing.

## Feature entry contract

An H1, a paragraph about what the user gets, then exactly four sections: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.mjs` and `Gotchas`. No implementation details.

## Features

| Feature | What it covers | Drive it after a change in |
|---|---|---|
| [Create a character](create-character.md) | class to sheet, three ways to get ability scores, open points, German | `workflow.ts`, `step-character.ts`, `inventory.ts`, `choices.ts`, `ability-methods.ts`, `suggestions.ts`, `stats.ts`, `choice-steps.ts`, `choice-labels.ts`, `describe-options.ts`, `option-texts.ts`, workflows in `pack.json`, `srd/entries/` |
| [Create a character in the app](create-in-app.md) | creation, level-up and a change after a rest in the workflow surface, with pictures | `workflow.ts`, `choice-steps.ts`, `choice-labels.ts`, `describe-options.ts`, `option-texts.ts`, `choice-changes.ts`, `lock-states.ts`, `level-up.ts`, workflows and `rests` in `pack.json` |
| [Create a spellcaster](create-spellcaster.md) | spells of class, species and feat, slots, save DC | `choices.ts`, `stats.ts`, `resources.ts`, `choice-steps.ts`, `workflow.ts`, `step-character.ts`, `choice-labels.ts`, `prerequisites.ts`, `expressions.ts`, workflows and `entryViews.spell` in `pack.json`, `srd/entries/` |
| [Choices of feats](feat-choices.md) | where the choices of a feat stand, the explanation, groups of skills and tools, what is known already, level-up, German | `feat-choices.ts`, `choice-steps.ts`, `choices.ts`, `origins.ts`, `repeated-entries.ts`, `step-character.ts`, `option-texts.ts`, `species-options.ts`, `workflow.ts`, `level-up.ts`, `entryViews.tool` in `pack.json`, `srd/entries/` feats, skills and tools |
| [Known spells](known-spells.md) | what the character already has, origin, later levels, locks, level-up | `known-spells.ts`, `list-states.ts`, `origins.ts`, `step-character.ts`, `choices.ts`, `workflow.ts`, `level-up.ts`, `species-options.ts`, `srd/entries/` |
| [Languages](languages.md) | one choice, known languages, locks, the exception, game master additions, earlier versions, content packs | `languages.ts`, `workflow.ts`, `level-up.ts`, `choices.ts`, `choice-steps.ts`, `describe-options.ts`, `stat-texts.ts`, `stats.ts`, `option-texts.ts`, `system.ts`, `srd/entries/language.json` and `feature.json`, `ruleOptions`, `additionKinds` and `entryViews.language` in `pack.json`, `fixtures/content-packs/dnd-2024-languages/` |
| [Level up](level-up.md) | hit points, features, subclass, feat, swaps of earlier picks, picks that a swap takes away, locks of choice rules | `level-up.ts`, `swaps.ts`, `swap-texts.ts`, `choice-rules.ts`, `prerequisites.ts`, `rule-texts.ts`, `choice-changes.ts`, `list-states.ts`, `candidates.ts`, `entry-filter.ts`, `lock-states.ts`, `kept-choices.ts`, `step-character.ts`, `hit-points.ts`, `workflow.ts`, `choices.ts`, `repeated-entries.ts`, `stats.ts`, workflow `level-up` in `pack.json`, `srd/entries/` |
| [Levels in several classes](class-levels.md) | the class of a level-up, its locks and a switch, features, hit points, Hit Dice, proficiencies, head and `Change choices` of a character with levels in several classes | `class-choice.ts`, `class-levels.ts`, `character.ts`, `repeated-entries.ts`, `origins.ts`, `hit-points.ts`, `level-up.ts`, `resources.ts`, `action-rules.*`, `value-rules.ts`, `choice-rules.ts`, `stats.ts`, `stat-texts.ts`, `feature-groups.ts`, the step `class` and `entryLevels` of `level-up` in `pack.json`, `data.multiclass` in `srd/entries/class.json` |
| [Spells of several classes](several-casters.md) | slots of several classes, Pact Magic beside them, choices, save DC and attack of each class, a spell of two classes | `spell-slots.ts`, `tables.ts`, `stats.ts`, `entry-rolls.ts`, `describe.ts`, `actions.ts`, `weapon-attacks.ts`, `stat-texts.ts`, `value-rules.ts`, `choices.ts`, `choice-rules.ts`, `known-spells.ts`, `swaps.ts`, `character.ts`, the tab `spells` in `pack.json`, `data.casterLevels` in `srd/entries/class.json` |
| [The head of the sheet](sheet-header.md) | arrangement at three widths, resistances and conditions, hit points at 0, armor hints | `sheet.header` and the sections that it places in `pack.json`, `stat-texts.ts`, `armor-texts.ts`, `worn-armor.ts` |
| [Conditions](conditions.md) | what a set condition changes: D20 Tests, speeds, Advantage and Disadvantage with their reason, automatic failures, passive values, immunity, removal, values set by hand, German | `conditions.ts`, `stats.ts`, `expressions.ts`, `describe.ts`, `rolls.ts`, `armor-texts.ts`, `data.conditionRules` and the grants of the conditions in `srd/entries/rule.json` |
| [Wear armor and attack](wear-armor.md) | armor class, attacks, Unarmed Strike and bonus strike, missing training, Stealth, inactive features | `unarmed-strike.ts`, `worn-armor.ts`, `armor-rules.*`, `inventory.ts`, `actions.ts`, `stats.ts`, `expressions.ts`, `describe.ts`, `armor-texts.ts`, `stat-texts.ts`, `srd/entries/` armor and weapons |
| [Armor rules of a content pack](armor-rules.md) | more Dexterity in Medium armor, conditions of one option, held weapons, fixed dice, styles of the Unarmed Strike, German | `armor-rules.ts`, `worn-armor.ts`, `armor-texts.ts`, `unarmed-strike.ts`, `expressions.ts`, `actions.ts`, `stats.ts`, `item-effects.ts`, `data.armorRules` in `schema/data.schema.json`, `fixtures/content-packs/dnd-2024-armor/` |
| [The inventory](inventory.md) | rows of equal items, attunement with its places and locks, kind, price, weight and notes of an item, carrying capacity, coins, facts and matching weapons in the texts, the +1, +2, and +3 variants, staves as Spellcasting Focus | `spellcasting-focus.ts`, `item-kinds.ts`, `magic-ammunition.ts`, `attunement.ts`, `carrying-capacity.ts`, `inventory.ts`, `resources.ts`, `stats.ts`, `actions.ts`, `expressions.ts`, `value-rules.ts`, `entryViews` and the sections `spellcasting-focus`, `gear` and `coins` in `pack.json`, `tools/compendium/display-data.ts`, `item-facts.ts`, `item-values.ts`, `base-items.ts` and `magic-variants.ts`, `item-texts.ts`, `srd/entries/` items, tools and magic items |
| [Magic items](magic-items.md) | values that equipped and attuned items change, conditions, source of a bonus, items without effect, weapons with magic of their own, values set by hand | `item-effects.ts`, `carried-items.ts`, `attunement.ts`, `value-rules.ts`, `worn-armor.ts`, `stats.ts`, `expressions.ts`, sections `item-effects` and `inactive-items` in `pack.json`, `tools/compendium/magic-kinds.ts`, `srd/entries/magic-item.json` |
| [The shop of the equipment step](shop.md) | money of the packages, buying and giving back, bundles, change, worn armor, packs, purchases that join a changed inventory | `shop.ts`, `coins.ts`, `inventory.ts`, `stats.ts`, `workflow.ts`, `entryViews` and the step `equipment` in `pack.json`, prices and bundles in `srd/entries/`, `fixtures/content-packs/dnd-2024-equipment/` |
| [Craft items](crafting.md) | cost, days, helpers, tools, prepared spells and bundles of mundane items, potions, scrolls and magic items, what has no recipe, German | `crafting.ts`, `crafting-texts.ts`, `coins.ts`, `stats.ts`, `crafting` in `pack.json`, `data.crafts` and `data.craftsMagic` in `srd/entries/tool.json`, `crafting`, `scrollLevel`, `consumable`, `pieces`, `casts` and `baseItem` in `item.json` and `magic-item.json`, `tools/compendium/magic-kinds.ts` and `magic-variants.ts` |
| [Start at a higher level](start-at-a-higher-level.md) | XP, money and magic items of a character that starts above level 1, the rule option, items of a content pack, German | `higher-start.ts`, `collective-items.json`, `shop.ts`, `inventory.ts`, `workflow.ts`, `stats.ts`, `maxStartLevel` in `manifest.json`, the rule option `starting-magic-items` in `pack.json`, tags of rarity in `srd/entries/magic-item.json` |
| [Bonuses from another value](bonuses-and-speeds.md) | bonuses on skills and on the damage of cantrips, climb and swim speeds, also from magic items | `value-rules.ts`, `choices.ts`, `stats.ts`, `expressions.ts`, `describe.ts`, `entry-rolls.ts`, `inventory.ts`, `data.valueRules` in `srd/entries/feature.json` and `magic-item.json`, section `speeds` in `pack.json` |
| [Senses, proficiencies and defenses](senses-and-defenses.md) | ranges of senses, resistances, immunities, values that follow a pick, the rule of a value, groups of proficiencies, Common, permanent advantage | `stats.ts`, `languages.ts`, `value-rules.ts`, `expressions.ts`, `describe.ts`, `armor-texts.ts`, `grants` and `data.valueRules` in `srd/entries/`, sections `senses`, `speeds`, `proficiencies` and `defenses`, `values` and `roll` in `pack.json` |
| [Locks of a content pack](pack-locks.md) | reasons before the pick, a choice that only a pack can fill, a class at a level-up, replacements, German | `candidates.ts`, `choice-rules.ts`, `choices.ts`, `swaps.ts`, `class-choice.ts`, `step-character.ts`, `offeredEntries` in `manifest.json` |
| [Weapon masteries and actions](masteries-and-actions.md) | the list of actions, ranges, marks, two-handed damage, attacks of a feature or spell with the held weapon, extra damage, the extra attack of two weapons, uses, mastery texts, changing the weapons of a mastery | `actions.ts`, `action-damage.ts`, `weapon-attacks.ts`, `scaling.ts`, `extra-attacks.ts`, `ranges.ts`, `weapon-notes.ts`, `action-rules.*`, `entry-rolls.ts`, `unarmed-strike.ts`, `weapon-masteries.ts`, `resources.ts`, `choices.ts`, `choice-changes.ts`, `value-rules.ts`, `describe.ts`, `actionGroups` and section `attacks` in `pack.json` |
| [The Background tab](background-tab.md) | what the background gives, open picks, details of the person in groups, empty details, earlier versions, German | `background-texts.ts`, `alignments.ts`, `stat-texts.ts`, `origins.ts`, `carrying-capacity.ts`, sections of the tab `background` and the step `details` in `pack.json` |
| [The Notes tab](notes-tab.md) | the groups of notes, a character without and with notes, earlier versions, German | the section `notes` in `pack.json` |
| [Features and traits](features-tab.md) | rows grouped by class, species and feats, uses, chosen picks, changes after a rest | `feature-groups.ts`, `choice-changes.ts`, `choices.ts`, `list-states.ts`, `resources.ts`, `action-rules.*`, `stats.ts`, `actions.ts`, `stat-texts.ts`, `weapon-masteries.ts`, `origins.ts`, `system.ts`, section `feats` in `pack.json`, `srd/entries/` features, classes and species |
| [The tab Spells](spells-tab.md) | values on top, rows by level with slots, marks, own ability, spellbook, spell lists that change at a rest | `spell-groups.ts`, `stats.ts`, `describe.ts`, `choices.ts`, `choice-changes.ts`, `list-states.ts`, `stat-texts.ts`, `resources.ts`, `entry-rolls.ts`, `origins.ts`, `value-rules.ts`, `entryViews.spell` and the tab `spells` in `pack.json`, `srd/entries/` spells, classes and features |
| [Prepare a fight](prepare-fight.md) | stat blocks, their choices, difficulty, dice of an entry | `statblock-choices.ts`, `read-statblock.ts`, `describe-statblock.ts`, `difficulty.ts`, `challenge-rating.ts`, `tables.ts`, `rolls.ts`, `expressions.ts`, `statblock-texts.ts`, `languages.ts`, `stats.ts`, `statblock` and `entryViews.monster` in `pack.json`, `srd/entries/` monsters |
| [Hazards in an encounter](hazards.md) | traps, hazards, environmental effects and siege equipment in an encounter, the range of levels that fits the party or that the game master chose, values in rolls, facts and text, hit points, German | `hazards.ts`, `hazard-texts.ts`, `hazards` and the `entryViews` of the four types in `pack.json`, `HazardData` and `SiegeEquipmentData` in `schema/data.schema.json`, `srd/entries/trap.json` and `environmental-effect.json`, `fixtures/content-packs/dnd-2024-equipment/` |
| [Relationships in the compendium](compendium-relations.md) | what an entry belongs to and what belongs to it, in both directions, abilities of skills and tools, German | `relations` in `entryViews` and `facets` in `pack.json`, `tools/compendium/relation-data.ts`, `base-items.ts` and `magic-variants.ts`, the fields that they name in `srd/entries/`, `fixtures/content-packs/dnd-2024-equipment/` |
| [Random tables](random-tables.md) | the rows of a table, what a total gives, its item or spell, the link at the die in the book, German | `srd/entries/table.json`, `entryViews.table`, `facets` and `entryTypes` in `pack.json`, the die heads in `srd/book/` and `srd/entries/` |
| [Bastions of a content pack](bastions.md) | level, limits, sizes, prices, building time, orders, yields, requirements, no bastion without rules, the tab in the app, German | `bastion.ts`, `coins.ts`, `prerequisites.ts`, `holding` in `pack.json`, `BastionRulesData` and `BastionFacilityData` in `schema/data.schema.json`, `fixtures/content-packs/dnd-2024-bastions/` |
| [Read the rules as a book](read-book.md) | chapters, text, entries in the text, links, German | `srd/book/`, `srd/entries/`, `tools/compendium/` |

Not mapped, and what covers it instead:

- Characters of earlier versions: `npm test` migrates `migrations/fixtures/`, and the languages journey loads some.
- The entry that explains each value of the sheet: `src/value-entries.test.ts`. The app links the names, the driver does not show it.
- Every class and subclass up to level 20: `src/every-class.test.ts`.
- The memory that a step needs on the server: `npm run check:engine`.
- Options of a content pack: `npx lorewyrm pack check-options <pack> --plugin .`
- The explanations of species options and languages: `src/species-options.test.ts` and `src/content-pack.test.ts`.
- The actions of every class, subclass, species and feat: `src/actions.test.ts` and `src/action-table.test.ts`.
- The printed sheet: `npm run check:print` writes it as PDF for every class. Look at the pages in `tools/print/obj/`. The print view of the app itself is not in the npm packages.
- The order and the groups of the entries, as in the tables of the SRD: `src/book-order.test.ts`.
- Theme, the filters and columns that the app makes of facets, rests, and `Change choices` for anything but weapon masteries, the choices of [Features and traits](features-tab.md), the spell lists of [The tab Spells](spells-tab.md), and languages.
