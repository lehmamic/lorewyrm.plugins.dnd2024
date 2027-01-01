# D&D 2024 for Lorewyrm

This is the rule plugin `dnd-2024` for [Lorewyrm](https://github.com/lehmamic/lorewyrm). It holds the SRD 5.2.1 (System Reference Document) in English and German, as entries and as a book, with the known gaps in `srd/exceptions.yaml`, and the code that creates characters, levels them up, derives their stats, and resolves their rolls.

The plugin is built and tested with [`@lorewyrm/plugin-api`](https://www.npmjs.com/package/@lorewyrm/plugin-api) and [`@lorewyrm/cli`](https://www.npmjs.com/package/@lorewyrm/cli) from npm.

## Build and check

You need Node 24, the version that CI uses. `npm run check:srd` also needs [`uv`](https://docs.astral.sh/uv/), and `npm run check:engine` needs the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run check:srd
npm run check:engine
```

| Command | What it does |
|---|---|
| `npm run typecheck` | Checks the types of `src/`, `tools/compendium/`, `tools/engine/`, `tools/print/`, and `tools/release/` |
| `npm run build` | Writes the SRD pack with its entries and its book to `compendium/`, then checks the manifest, the SRD pack, the tabs and preview sections that the pack names, the theme, and the schema of the golden cases. Writes the package to `dist/` |
| `npm test` | Builds, runs the cases in `golden.json` against the built package, migrates the characters in `migrations/fixtures/`, and runs the unit tests, which also check the other references in `pack.json`, such as values, resources, rolls, entry ids, and data paths, and the `data` of the SRD entries against `schema/data.schema.json` |
| `npm run snapshots` | Builds, then writes the characters of the version in `manifest.json` to `migrations/fixtures/` |
| `npm run check:srd` | Writes the SRD pack, runs the tests of `tools/srd/`, then compares the entries in `srd/entries/` with the name lists and both SRD PDFs, and the book of the pack with both PDFs. It also fails when an entry or an option has no texts, see [The texts of entries and options](#the-texts-of-entries-and-options). The check `trait` compares the species traits with the text of their species, see [Species traits](#species-traits). The check `spell` requires that the casting time, range, components, and duration of each spell are a paragraph each |
| `npm run check:engine` | Builds, then measures how much memory each step of a workflow needs in the engine of the server. See [The memory limit of the server](#the-memory-limit-of-the-server) |
| `npm run check:print` | Builds, then lays out the printed sheets of characters of every class on A4 and Letter, in English and German. See [The printed sheet](#the-printed-sheet) |

GitHub Actions runs `npm ci`, `typecheck`, `build`, `test`, `check:srd`, and `check:engine` on every pull request. It also rejects a pull request that changes, renames, or deletes a file in `migrations/fixtures/` that is already on the base branch.

To check that the plugin offers every class and option of a content pack, and that every option of a species and every language has a text, pass the folder of the pack:

```sh
npx lorewyrm pack check-options <pack> --plugin .
```

The folder `fixtures/content-packs/dnd-2024-classes` holds a sample pack with invented content. `npm test` uses it. `fixtures/content-packs/dnd-2024-languages` holds invented languages and entries that give them, for the skill `verify`. `fixtures/content-packs/dnd-2024-armor` holds invented species, traits, and an item with `data.armorRules`, also for the skill `verify`. `fixtures/content-packs/dnd-2024-weapons` holds an invented feat with the value rule `second-weapon`, also for the skill `verify`. `fixtures/content-packs/dnd-2024-equipment` holds invented equipment, a bastion facility, a hazard and a monster, for `npm test` and the skill `verify`. `fixtures/content-packs/dnd-2024-bastions` holds invented rules and facilities of a [bastion](#bastions), also for both. `fixtures/content-packs/dnd-2024-locks` holds invented entries that a rule locks before the pick, also for both. `fixtures/content-packs/dnd-2024-companions` holds an invented subclass with [companions](#companions), also for both.

### The memory limit of the server

The server runs the plugin in the JavaScript engine [Jint](https://github.com/sebastienros/jint) and stops a call that allocates more than 64 MB. That limit is only a reserve: the plugin aims at 16 MB per call, which leaves room for the content of other packs. Node and the browser have no such limit, so a call that is too expensive only fails on the server. `npm run check:engine` fails when a step or `deriveStats` needs more than 16 MB, except for [the listed sheets](#sheets-above-16-mb), which fail above 28 MB. It also fails when a call throws, when it needs more than 5 million statements or a recursion deeper than 256, when a finished step of `create` still reports an issue, and when a step of `pack.json` was not measured.

It has two parts:

- `tools/engine/write-requests.ts` plays characters and writes the requests to `tools/engine/obj/`: every class with every species and background of the SRD at creation, and each class with two origins up to level 20, for `level-up` and `change-choices`. Four more characters, which together have every class, have levels in three classes. Each request has the lists of SRD ids that the app offers, because they count towards the limit too. For the finished level 20 characters it also writes `options` and `validateStep` of every step of `create`, because a change after a rest checks them. They are also measured with magic variants equipped. `holding` is measured for the finished characters with the rules and facilities of `fixtures/content-packs/dnd-2024-bastions`, `crafting` for the characters with magic variants and the item that casts the most spells, and `hazard` for every trap of the SRD in each range of levels and in both languages. The two origins are the most expensive ones: Tiefling with Acolyte, and Elf with Sage.
- For every combination of two and three classes of the SRD, it plays a character to level 20, with ten and ten or six, seven, and seven levels, and writes `deriveStats` with and without nine worn magic items, of which the three that give spells are attuned.
- `tools/engine/engine-check.csproj` runs each request in a new engine, with the package in `dist/` and the host scripts of `@lorewyrm/plugin-api`. It counts the bytes that the call allocates, without the setup of the engine. It also measures the `options` and `validateStep` cases of `golden.json`.

The check does not measure [entries of a content pack that the plugin reads for a lock](#the-table-of-the-srd-and-the-lists-of-the-app). Each needs about 25 KB. With 136 made up entries the most expensive call needed 19 MB, and with 408 it needed 26 MB.

The app asks for one recipe of `crafting` at a time, and so does the check. The API allows 100 in one request, which needed 21 MB with the items that cast the most spells.

It prints the most expensive call of each step. `describeRolls` and `validateChoices` are in the table without a limit. The time in the table depends on the machine and is not checked.

For the wizards on level 5 it also adds every Wizard spell of the SRD to the spellbook. On higher levels such a character needs more than 16 MB: on level 20 the most expensive step needed 30 MB. With 40 added spells it needed 18 MB. Each spell of a content pack that a player adds counts too.

#### Sheets above 16 MB

`deriveStats` cannot stay within 16 MB for these characters. `tools/engine/requests.ts` lists them, with a limit of 28 MB, from the first level on which the check measured more than 16 MB. The values are the highest of the check, with the SRD alone.

| Character | Listed from level | Highest |
|---|---|---|
| Three classes | 6 | 25.6 MB |
| Two classes | 6 | 24.5 MB |
| Several classes with a wizard that copied every Wizard spell of the SRD it can into the spellbook | 1 | 25.8 MB |
| Warlock | 13 | 19.1 MB |
| Druid | 12 | 18.9 MB |
| Wizard | 17 | 18.5 MB |
| Sorcerer | 17 | 17.8 MB |
| Cleric | 20 | 16.9 MB |
| Bard | 20 | 16.7 MB |
| Paladin | 20 | 16.2 MB |

The check plays characters with two classes only to level 20, with a median of 19.4 MB, and those with three classes on every level. Nine worn magic items, of which the three that give spells are attuned, change a sheet by less than 1 MB. The reasons are the same for all of them:

- The host makes a new string of each entry that the plugin reads and parses it. The sheet needs every entry of the character, about 28 KB each. A character with three classes on level 20 has about 170 of them, which is about 5.5 MB.
- `traceEntries` of `@lorewyrm/plugin-api` traces these entries for about 4.5 MB.
- The sheet goes over every spell and feature several times: for the inventory, the value rules, the resources, the actions, and the rolls. Each pass costs 0.1 to 0.5 MB, and none of them is a waste that could go.

Spells and features add up, so the casters with the most spells come first, and several classes have the entries of each of them. A spell of the SRD in the spellbook that the wizard only copied is not read for the sheet: its level comes from `src/candidates.json`, and it stays out of the other passes. A copied spell of a content pack costs about 31 KB to read, because the list of entries shows its level. The steps still read every page.

Some things cost much more in this engine than they look. A call of `JSON.parse` needs about 6 KB, however short its text is. Taking an object apart, as in `for (const { entry } of entries)` or `({ entry }) => …`, needs about 200 bytes each time, which adds up in a loop over all entries of a character. A plain loop with `found.entry` needs nothing. Each `for (const … of …)` needs about 360 bytes, also for an empty list, and each new callback about 280. So a loop inside of another loop counts with an index. An entry without `grants`, `choices`, and `progression`, such as a spell, is left out while the API traces the character, because its empty lists cost about 5 KB.

To measure another build with the same requests, pass a folder that holds its `dist/`:

```sh
npm run check:engine -- <folder>
```

The version of Jint has to be the one of the server. When the server raises it, change it in `tools/engine/engine-check.csproj` and update the lock file:

```sh
dotnet restore tools/engine -p:RestoreLockedMode=false
```

## The package

The package in `dist/` holds two packs:

| Path | Content |
|---|---|
| `dist/pack.json` | The pack of the plugin. It holds no entries |
| `dist/compendium/dnd-2024-srd/pack.json` | The content pack with all SRD entries and the SRD as a book. Its only source is `srd-5-2-1`, and its version is the version of the plugin |

The SRD pack is generated, so run `npm run build` before you upload `dist/`. A build with `npx lorewyrm` alone leaves the SRD out in a fresh clone, and it keeps an old pack after you edit an entry.

`npx lorewyrm plugin test .` and `npx lorewyrm inspect .` run the golden cases with the entries of `compendium/`. `npm test` also runs them and the migrations, and `npm run snapshots` writes the snapshots of a new version.

## The data of entries

The plugin reads rules from the `data` of compendium entries. The JSON Schema `schema/data.schema.json` describes them for each entry type, together with the roles in `as` and `grantAs`. It validates one entry. Each release attaches it as `data.schema.json` to the GitHub release, and its `$id` is the download address of that file.

The build and `npm test` check every entry of the SRD pack against the schema, and it fails when the plugin reads a field that the schema does not describe. When you change what the code reads from `data`, change the schema too.

The schema does not check these things:

- Fields that the plugin does not read have any value, so a misspelled field name passes. A property whose description starts with "Not read by the plugin" records a convention and is not checked.
- The fields that the plugin API requires, and its id patterns. Use the schema of [`@lorewyrm/plugin-api`](https://www.npmjs.com/package/@lorewyrm/plugin-api) for them.
- References, such as whether `choice` in `choiceRules`, `linkedChoices`, `valueRules`, or `armorRules` names a choice of the entry, whether a derived value in `armorRules` or `valueRules` exists, whether `includes` in `conditionRules` names a condition, or whether `list` in `listChanges` or `listLimits` names the list of a choice. A reference to another entry can also name a missing entry or one of the wrong type.
- Whether `min` of `charges` is at most `max`. If it is not, the action is left out.
- The `data` of characters and of stat blocks that users write.

The plugin also knows some things by name:

| Name | Meaning |
|---|---|
| A choice with the id `equipment`, or one that starts with `equipment-` | It belongs to the equipment step |
| The choice `spellcasting-ability` | Its option is the spellcasting ability. The option ids are abilities. An entry with `data.spellcastingAbilityChoice` names another choice, see [The tab Spells](#the-tab-spells) |
| The choice `skills` in the first progression step of a class | The description of the class shows it |
| The choice `size` of a species | It is the size of the character. The option ids are sizes, and the text of an option says which space the character has and whom it can grapple |
| The proficiencies `dnd-2024:proficiency:<category>-weapons`, `<category>-armor`, `shields`, and `save-<ability>` | Training in weapons, armor, shields, and saving throws |
| The skills `dnd-2024:skill:<name>` of the SRD | The skills of the sheet |
| The language `dnd-2024:language:common` | Every character knows it, so no choice offers it |
| The feat `dnd-2024:feat:alert` | It adds the proficiency bonus to initiative |
| The feat `dnd-2024:feat:two-weapon-fighting` | It adds the ability modifier to the damage of the extra attack of the Light property |
| The property `light` and the mastery `nick` of a weapon | The extra attack of the Light property, see [The extra attack of the Light property](#the-extra-attack-of-the-light-property) |
| The property `heavy` of a weapon | Disadvantage on attack rolls with it while the Strength score, or with the tag `ranged` the Dexterity score, is below 13. A magic weapon counts as its base |
| The tags `artisan-tools`, `musical-instrument`, and `gaming-set` of a tool | The group of the tool, also in a feat choice that offers skills and tools. Every other tool is an other tool there |
| The tools in `src/crafting.ts` and the skill `dnd-2024:skill:arcana` | What a character needs to craft an item, see [Crafting](#crafting) |
| `data.ability` of a skill | The group of the skill in a feat choice |
| The tags `melee` and `ranged` of a weapon | The range that a weapon filter of an armor rule asks for, see [Armor rules](#armor-rules) |
| The tags `common`, `uncommon`, `rare`, and `very-rare` of a magic item | The rarity that a [higher start level](#a-higher-start-level) offers the item for. A [collective entry](#a-higher-start-level) is left out when a variant that the step offers names it in `data.base`. Without such a variant it is offered, and has neither a base nor a bonus |
| The tags `leveled` and `level-<n>` in a spell pick | The levels of the spells that the character can pick |

### Bonuses, ranges, and reach

`data.valueRules` of an entry holds what depends on another value of the character and always applies. An effect that applies only in play, such as after an activation, stays text. The rules count while the entry is in use: armor, weapons, and magic items have to be equipped, and a magic item that requires attunement has to be attuned too, see [Magic items](#magic-items). The plugin does not know any of these rules by the id of an entry, so an entry of a content pack works the same way.

| Kind | Fields | Effect |
|---|---|---|
| `bonus` | `targets`, `amount` | Adds the amount to each target, a derived value such as `skill.arcana` or `save.wis`, not an ability. Passive values follow their skill, so do not name both. `save.all` stands for every saving throw, and `check.all` for every ability check with the skills and Initiative. `check.<ability>`, such as `check.cha`, is the checks of this ability that are no skill of the sheet, such as the plain ability check or a skill with another ability. It covers neither Initiative nor the skills, so name those too. `spellAttack` and `spellSaveDc` count only for a character that casts spells, for every spellcasting ability |
| `spell-bonus` | `targets`, `spells`, `amount` | Adds the amount to `spellSaveDc`, `spellAttack`, or both, but only for these spells and for each of them on its own. With `spells` `{ "by": "class" }` and no `tags`, the line of the class in `spellcastingByClass` shows it too, and so do `spellSaveDc` and `spellAttack` of the sheet when every class that casts with the same ability gets it. A number that the player set by hand stays |
| `proficiency` | `entries` | The character is proficient with these tools, skills, weapons, or entries of the type `proficiency` while the rule holds. It changes no choice of a workflow |
| `language` | `entries` | The character knows these languages while the rule holds. It changes no choice of a workflow |
| `initiative-die` | `dice` | Adds dice such as `1d4` to the initiative roll, see [Rules of magic items](#rules-of-magic-items) |
| `other-weapons` | | Disadvantage on attack rolls with every weapon other than the item with this rule, see [Rules of magic items](#rules-of-magic-items) |
| `grants` | `targets`, `attunedWith` | The grants of the entry to these values, such as `resistance.poison`, count only while the character is also attuned to the items in `attunedWith`. The other grants of the entry always count |
| `half-proficiency` | | Half the Proficiency Bonus, rounded down, on skills without proficiency. It counts once |
| `advantage` | `targets` | Advantage that always applies on each target: `initiative`, `save.<ability>`, or `skill.<name>`, such as `skill.sleightOfHand`. The roll uses two dice and names the entry, and a disadvantage at the same time cancels it. On Perception, Investigation, and Insight it also adds 5 to the passive value |
| `save-advantage` | `on` | Advantage that always applies on saving throws that no single roll of the sheet shows: `death`, `concentration`, `spells`, `magic` for spells and other magical effects, and the conditions, such as `poisoned`. It changes no roll. The section "Defenses" names them, from `texts.saveAdvantages` |
| `spell-damage` | `spells`, `amount` | Adds the amount to the damage of these spells, not to healing. `spells` is `{ "by": "tags", "tags" }` for the spells with all of the tags, also with `anyClass`, or `{ "by": "choice", "choice" }` for the spells picked in this choice of the entry |
| `speed` | `movements` | The `climb`, `swim`, `fly`, or `burrow` speed equals the Speed. A higher speed stays |
| `spell-die` | `spells`, `sides` | The damage dice of these spells have this many sides, not those of healing. Of several rules the most sides count |
| `spell-range` | `spells`, `feet`, `minRangeFeet` | Adds the feet to the range of these spells. With `minRangeFeet`, only to spells whose range is at least this long. A spell without `rangeFeet`, such as a Touch or Self spell, never changes |
| `carrying-size` | `steps` | The character counts as this many sizes larger for the carrying capacity, such as 1 for Powerful Build. Gargantuan is the largest size |
| `reach` | `attacks`, `feet`, `during` | Adds the feet to the reach. `attacks` is `{ "by": "unarmed" }` for the Unarmed Strike, or `{ "by": "weapons", "properties" }` for the melee weapons with any of these properties, without `properties` for every melee weapon. With `during: "own-turn"`, the action shows both distances |
| `ability-increase` | `ability`, `amount`, `max` | Adds the amount to the ability score, up to `max`. A score that is already higher stays. |
| `raise-minimum` | `items`, `amount`, `max` | The score that one of these magic items sets, a grant with `mode: "min"` on an ability, is higher by the amount, up to `max`. |
| `weapon` | `weapons`, `proficient`, `attack`, `damage`, `alone` | Attacks with these weapons count as proficient with `proficient: true`, add `attack` to the attack roll, and add `damage` to the damage. A weapon is an id, or a filter `{ "category", "range", "property" }` as in [Armor rules](#armor-rules). A magic weapon counts as its base. With `alone: true`, only while the character holds this weapon in one hand and no other weapon: one equipped weapon in the inventory, without the property `two-handed`. A row with a quantity above 1 counts as that many weapons, as for the extra attack. The two-handed damage of a Versatile weapon does not get it, and a shield does not matter. With `minimumDie`, from 2, a lower number on a damage die of a weapon held in two hands counts as this. The row names the entry, not the extra attack of a Versatile weapon, and `resolveRoll` counts it for a weapon with the property `two-handed`, on the damage that names its weapon and not on the extra dice of a magic weapon |
| `second-weapon` | `range`, `without` | The weapon of the extra attack of the Light property does not need to be Light, see [The extra attack of the Light property](#the-extra-attack-of-the-light-property). `range` is `melee` or `ranged`, for only these weapons, and `without` lists properties that the weapon must not have, such as `["two-handed"]`. Both are optional. The first weapon still has to be Light |
| `unarmed` | `attack`, `damage`, `dice`, `damageType` | The Unarmed Strike has these bonuses, dice, and damage type |
| `unhindered` | | Armor does not reduce the Speed |
| `slot-healing` | `plus` | The healing of a spell that is cast with a spell slot, also a pact slot, gets `plus` and the level of the slot, see [Healing with a slot](#healing-with-a-slot). Of several rules the highest `plus` counts. Only the healing in the `rolls` of a spell gets it, not that in the `damage` of its actions |
| `healing-maximum` | `resources` | Every healing die of a spell counts as its highest number, so the healing is a flat number. So does the healing of an action or a roll that spends one of the `resources`, optional, also as `<resource>.<class>`. An action that heals or deals damage with the same dice then has a roll for each |
| `critical-range` | `lowest` | Attack rolls with weapons and Unarmed Strikes are a critical hit on `lowest`, from 2 to 19, or higher. The roll names the range, and `resolveRoll` counts it when the attack hits or has no target. Of several rules the lowest counts. Spell attacks do not change |
| `check-minimum` | `minimum` | A lower d20 of an ability check with a skill or tool that the character is proficient with counts as `minimum`, from 2 to 20. Half proficiency does not count. The roll names it, and `resolveRoll` counts it. Saving throws, Initiative, plain ability checks, and passive values do not change |

With `spells` `{ "by": "tags" }`, a rule of a class or subclass does not count for a spell that the character casts through another class, see [Spells of several classes](#spells-of-several-classes). With `"anyClass": true`, such as `{ "by": "tags", "tags": ["illusion"], "anyClass": true }`, it counts for the spells of every class, species, and feat.

`spells` can also be `{ "by": "ids", "ids" }` for the spells with one of these ids, `{ "by": "roll", "roll": "attack" }` for the spells with an attack roll, or `{ "by": "class", "class": "dnd-2024:class:wizard" }` for the spells that the character has from this class or its subclass. With `tags`, such as `"tags": ["cantrip"]`, only those of them that have all of the tags. A spell from a feat, a species, or a background is not a spell of the class. `feet` is a maximum as in `data.uses[].max`, such as `{ "kind": "fixed", "amount": 10 }` or `{ "kind": "value", "value": "level", "times": 30 }`. The bonuses of several rules add up.

`amount` of a `bonus` or a `spell-bonus` is a whole number, or as in `spell-damage` `{ "value", "min" }`. `value` is `level`, an ability modifier such as `wisModifier`, `proficiencyBonus`, or a value of the progression. `min` is optional. Every kind can have `option`, `{ "choice", "option" }`: the rule then holds only when this option of a choice of the entry is picked. With `from`, it holds from this level on. With `attunedWith`, a list of ids of other magic items, it holds only while the character is also attuned to each of them. The plugin ignores a rule that it cannot read.

An entry with `data.maxScore` raises an ability score only up to it, with its `assign` choices and with its grants of mode `add`, such as `{ "type": "value", "target": "str", "amount": 4 }`. A score that is already higher stays. The increases count from the lowest maximum to the highest, those of grants without a maximum last, so the order of the entries does not change the score. When all scores of an `assign` choice together have less room than its patterns add, the choice asks only for the points that fit, and for nothing when every score is at the maximum. This does not apply to items.

A content pack that replaces an SRD entry has to bring its `valueRules`. Unlike `armorRules`, the plugin has no table that fills them in.

The damage of a spell has the bonus and the other die only in `describeRolls` with a character, and so has the healing of a spell what `slot-healing` and `healing-maximum` give it. A single damage roll in `resolveRoll` does not name its spell. It does not know the grip of a Versatile weapon either, so `minimumDie` does not count for it.

#### Healing with a slot

A row shows what `slot-healing` adds only where it is right:

| The spell can be cast | The row shows |
|---|---|
| Only with a slot | The healing with the bonus |
| Never with a slot: a cantrip, a spell of an item, one with the role `at-will` or `arcanum`, or one for which the character has no slot | The healing without it |
| With a slot or without one, such as a spell of a feat or a species, or one that an action names in `spell` | Both: the healing, and an alternative with the name of the feature |
| With `data.concentration`, so that it can heal on a later turn | Both |

The level of the slot is the one that the row shows the dice of. With pact slots, a healing spell has a line for each level also when its dice are the same.

### Armor rules

`data.armorRules` of an entry holds what depends on what the character wears and holds. Like the value rules, they count while the entry is in use. Each rule has `kind`, the condition `while`, and optionally `option`.

| Kind | Fields | Effect while the condition is met |
|---|---|---|
| `armor-class` | `base`, `abilities` | A formula for the Armor Class: `base` plus the modifiers of the abilities. The best of the formulas and the worn armor counts, and a shield is added |
| `bonus` | `target`, `amount` | Adds the amount to a derived value, not an ability. `amount` is a whole number, or `{ "value" }` with a derived value |
| `grants` | `targets` | The grants of the entry to these values count only while the condition is met. With `option`, only the grants that this option brings |
| `weapon-style` | `weapons`, `ability`, `die`, `unarmed` | With these weapons, `ability` counts for attack and damage rolls when better, and the die replaces a smaller one. `die` is a derived value or a number of sides above 1. With `unarmed: true`, also for the Unarmed Strike and its save DC. Without the field, what `armor-rules.json` says for the id of the entry counts |
| `unarmed-strike` | `attack`, `damage` | At least one of the two. `attack` is an ability for the attack roll of the Unarmed Strike, when better. It changes neither the damage nor the save DC. `damage`, `{ "die", "ability" }`, is another damage: one die plus the modifier of the ability. It counts when its average is higher than that of the normal damage. With `"ability": "str"`, the better ability of an unarmed `weapon-style` replaces Strength. The flat bonuses and the damage type stay |
| `max-dexterity` | `max` | Up to this much of the Dexterity modifier counts in the Armor Class of Medium armor, instead of 2. `max` is at least 3, and the highest of several counts. Light armor has no limit, and Heavy armor never counts Dexterity |
| `feature` | | Nothing is calculated. The entry counts only while the condition is met |

All fields of `while` must hold, and `{}` always holds:

| Field | Meaning |
|---|---|
| `armor` | A list of `none`, `light`, `medium`, and `heavy` |
| `shield` | `true` or `false` |
| `weapons` | The equipped weapons of the inventory: `"none"`, `"any"` for at least one, or `{ "only": [filters] }` when every weapon matches one filter, which also holds without a weapon. A filter is `{ "category", "range", "property" }` as in `weapon-style`, and `property` is optional. A magic weapon counts as its base |
| `anyOf` | A list of conditions, of which at least one holds. They have no `anyOf` of their own. A shield or a weapon is `{ "anyOf": [{ "shield": true }, { "weapons": "any" }] }` |

`option`, `{ "choice", "option" }`, is as in `valueRules`: without this pick, the rule does not exist.

A rule that is not met is named under "Inactive features" or "Inactive Item Effects", and the rolls and actions of the entry show as not possible. A rule with `option` blocks only the actions with the same `option`, not the rolls of the entry. An action with `partOf` follows the action that it is part of. An `unarmed-strike` rule that is not met is left out while another one of the same entry and option gives an `attack` or `damage` in its place. So an entry can have a small die always and a bigger one only without a shield and a weapon:

```json
{
  "armorRules": [
    { "kind": "unarmed-strike", "damage": { "die": 4, "ability": "str" }, "while": {} },
    {
      "kind": "unarmed-strike",
      "damage": { "die": 10, "ability": "str" },
      "while": { "shield": false, "weapons": "none" }
    }
  ]
}
```

A feature such as an invented Glass Fists has these as its `data`. An entry without `data.armorRules` takes the rules of `armor-rules.json` for its id.

### Senses, defenses, and proficiencies

The sheet reads these from the values and entries of the character:

| What | How an entry gives it |
|---|---|
| A sense | A grant of the value `senses.<sense>` in feet: `darkvision`, `blindsight`, `truesight`, `tremorsense`, or `devilsSight`. With `mode: "set"` it is a range, and the longest range counts. With `mode: "add"`, the default, it adds to the range |
| Resistance | A grant of the value `resistance.<damage type>` with `amount: 1` and `mode: "set"` |
| Resistance to the damage of spells | The same with `resistance.spells` |
| Immunity to damage | The same with `immunity.<damage type>` |
| Immunity to a condition | The same with `conditionImmunity.<condition>`, such as `conditionImmunity.poisoned` |
| A proficiency | An entry of the type `proficiency` with the tag `armor` or `weapon`. A saving throw shows at its ability. Without one of these tags, the sheet does not list the proficiency |
| Advantage on some saving throws | `save-advantage` in `data.valueRules`, see [Bonuses, ranges, and reach](#bonuses-ranges-and-reach) |

The damage types are `acid`, `bludgeoning`, `cold`, `fire`, `force`, `lightning`, `necrotic`, `piercing`, `poison`, `psychic`, `radiant`, `slashing`, and `thunder`. Give a resistance or an immunity only when it always applies. What applies only for a time stays text.

### Conditions

`data.conditionRules` of a `rule` entry holds what a condition changes while it is set on the character. The player sets it in the field of the conditions, which offers the entries of the type `rule` with the tag `condition`, so an entry of a content pack works the same way. When the condition goes, the values are back. The plugin does not know any of these rules by the id of a condition.

| `kind` | What it does |
|---|---|
| `includes` | The character also has the `conditions`, by id. They bring their own included conditions too |
| `d20-tests` | Every ability check with skills and Initiative, every saving throw, and every attack roll is lower by `perLevel` times the level of the condition |
| `speed` | Every speed is lower by `perLevel` feet times the level, and not below 0 |
| `no-speed` | Every speed is 0 |
| `advantage`, `disadvantage` | The rolls in `targets` have it. The reason on the roll is the name of the condition |
| `automatic-failure` | The rolls in `targets` fail without dice |

A target is `initiative`, `save.<ability>`, `skill.<name>` as in the values, `check.all` for every ability check with skills and Initiative, `save.all`, or `attack.all`. A rule of another kind or with a missing field is ignored. A resistance or an immunity that a condition gives is a grant of the value on the entry, as in [Senses, defenses, and proficiencies](#senses-defenses-and-proficiencies). Use the rules above for rolls and speeds, not grants.

```json
"conditionRules": [
  { "kind": "includes", "conditions": ["dnd-2024:rule:incapacitated"] },
  { "kind": "no-speed" },
  { "kind": "automatic-failure", "targets": ["save.str", "save.dex"] }
]
```

- **Inclusion.** A condition that another one brings counts like a condition that the player set, with level 1. The reason names what brings it, such as "Prone (Unconscious)".
- **Counting once.** A condition counts once, however often it is there. Of two conditions that lower D20 Tests or speeds, the larger amount counts, not the sum. Any advantage and any disadvantage on a roll cancel each other.
- **Immunity.** With the value `conditionImmunity.<condition>`, the condition has no effect and brings nothing. An immunity to an included condition removes only that one. The value comes from a grant, also of another condition, or is set by hand.
- **Values set by hand** win over the conditions. A speed that equals the Speed, such as the Climb Speed of a Ranger, follows a Speed set by hand.
- **Passive values** are no rolls, so a lower D20 Test leaves them. Disadvantage on the check lowers them by 5.
- Armor Class, ability modifiers, the Proficiency Bonus, save DCs, and damage stay.

The SRD conditions:

| Condition | Calculated | Stays text, and why |
|---|---|---|
| Blinded | Disadvantage on attack rolls | Checks that need sight fail: the sheet does not know whether a check needs it. Attack rolls against you: they are not rolls of the character |
| Charmed | Nothing | Both effects depend on who charmed you |
| Deafened | Nothing | Checks that need hearing fail: the sheet does not know whether a check needs it |
| Exhaustion | D20 Tests 2 lower and speed 5 feet lower per level | Death at level 6: the sheet does not end a character |
| Frightened | Nothing | Disadvantage and the move depend on where the source of fear is |
| Grappled | Speed 0 | Disadvantage on attack rolls depends on the target. Being moved is not a value |
| Incapacitated | Disadvantage on Initiative | No actions, speech, or Concentration: the sheet does not block them |
| Invisible | Advantage on Initiative and attack rolls | The exception for creatures that see you, and attack rolls against you, depend on others |
| Paralyzed | Incapacitated, speed 0, Strength and Dexterity saving throws fail | Attack rolls against you and critical hits: they are not rolls of the character |
| Petrified | As Paralyzed, plus resistance to every damage type and immunity to Poisoned | Attack rolls against you, and weight and aging, which the sheet does not track |
| Poisoned | Disadvantage on attack rolls and ability checks | |
| Prone | Disadvantage on attack rolls | Attack rolls against you depend on the distance. Crawling and standing up are moves |
| Restrained | Speed 0, Disadvantage on attack rolls and Dexterity saving throws | Attack rolls against you |
| Stunned | Incapacitated, Strength and Dexterity saving throws fail | Attack rolls against you |
| Unconscious | Incapacitated and Prone, speed 0, Strength and Dexterity saving throws fail | Attack rolls against you, critical hits, and dropping what you hold. When it ends, set Prone by hand |

### Choices in stat blocks

Some stat blocks leave a decision to the game master, such as a skill or a language. The app offers these choices next to the stat block (API 1.46), and the plugin works out the result: `statblockChoices` lists them, and `readStatblock` applies the picks. Everything comes from the `data` of the monster, never from its id or name, so a monster of a content pack works the same way.

`data.size` with two or more sizes gives the choice `size`. Every other choice is an item of `data.choices`, and the app shows them in this order after the size:

| Kind | Fields | Options | Effect of the pick |
|---|---|---|---|
| `languages` | `count` | The languages of the SRD that `data.languages` does not name | The names replace "plus one other language" to "plus five other languages" in the text, in German "und eine weitere Sprache" to "und fünf weitere Sprachen". What is not picked yet stays open in the text |
| `skill` | `label`, `advantage`, `replaces` | The skills that `data.skills` does not have | The skill gets the ability modifier plus the Proficiency Bonus of the challenge rating. Perception also raises Passive Perception by the Proficiency Bonus, and by 5 more with `advantage: true` |
| `text` | `label`, `options`, `replaces` | `options`, each with `id`, `label`, and an optional `description` that says in one or two short sentences what the option changes | Only the text changes |

```json
{
  "id": "lamp-color",
  "kind": "text",
  "label": { "en": "Lamp Color", "de": "Lampenfarbe" },
  "options": [
    { "id": "blue", "label": { "en": "Blue", "de": "Blau" }, "description": { "en": "The lamp glows blue.", "de": "Die Lampe leuchtet blau." } },
    { "id": "green", "label": { "en": "Green", "de": "Grün" }, "description": { "en": "The lamp glows green.", "de": "Die Lampe leuchtet grün." } }
  ],
  "replaces": [
    { "text": { "en": "a color of the GM’s choice", "de": "einer Farbe nach Wahl des SL" }, "with": { "en": "{option}", "de": "{option}" } }
  ]
}
```

- Every item has an `id` of its own. `size` is taken. A monster has at most one item of the kind `languages`.
- For two skills, write two items of the kind `skill`. The second one does not offer what the first one took.
- Write a phrase only once per monster. A later item also finds its phrase in what an earlier pick wrote.
- `replaces` names the phrases of the description that leave the choice open, and what stands there after the pick. `{option}` is the name of the picked skill or option. Each phrase has to stand in the description word for word, in every language of the pack, otherwise the text stays open. Nothing reports a missing phrase in a content pack. A line break or a no-break space in the description matches a space, and every occurrence is replaced.
- The language of the result is the one of the phrase that was found, so a pack with only English texts stays English for a German reader.
- For `languages`, the description needs the wording of the table.
- Without a description, the plugin applies the picks to the lines in `data`, such as `languages` and `resistances`.
- The plugin ignores an item that it cannot read, and one without an option left.

A choice that is made in play is not data and stays text, such as a target, the damage type of an attack at the moment it hits, or the place where a dead creature revives. The fixed dice of such damage are a roll all the same, see [Rolls of monsters](#rolls-of-monsters). `src/statblock-choices.test.ts` checks that every other open decision in the SRD stat blocks is offered, and that no open phrase is left once everything is picked.

### Rolls of monsters

An attack or a saving throw of a stat block is a roll in `rolls` of the entry. Two fields in `data` of a roll hold what is only known in play:

| Field | Meaning |
|---|---|
| `types`, at a damage roll without `damageType` | The damage types to choose from, at least two. The roll shows its dice and names them all, such as "2d6 acid, cold or fire". Without `damageType` and `types`, the roll shows only its dice |
| `conditionalAdvantage`, at an attack roll | When the attack has Advantage, as a localized text such as "If the target is Grappled". The roll has the mark "A?" (in German "V?") with this text as the reason. Its dice stay `1d20`, because only the game master knows whether the condition holds |

```json
{
  "id": "bite",
  "type": "attack",
  "stat": "attack",
  "bonus": 5,
  "damage": [
    { "id": "bite-piercing", "type": "damage", "dice": "1d8+3", "damageType": "piercing" },
    { "id": "bite-chosen", "type": "damage", "dice": "2d6", "data": { "types": ["cold", "fire"] } }
  ],
  "data": { "conditionalAdvantage": { "en": "If the lamp is lit", "de": "Wenn die Lampe brennt" } }
}
```

A pick of the game master in `data.choices` changes the text of the stat block, not its rolls, so the roll keeps naming every type. A trait that gives Advantage to several attacks, such as Pack Tactics, stays a trait.

`data.xpInLair` is the XP of a creature in its lair. The stat block shows it beside `xp` while it is higher.

### Values in words

Some creatures are not rated, such as one that a spell calls, and their numbers can depend on the spell. `description` says such a value in words, and `data` leaves the number out:

| Value | `data` | What the stat block shows |
|---|---|---|
| Armor Class | without `ac` | What stands behind `**AC**` or `**RK**`, as "Armor class as text". This text goes before a number |
| Hit Points | without `hp` and `hpDice` | What stands behind `**HP**` or `**TP**` |
| No Challenge Rating | `"xp": 0`, without `cr` | "None (0 XP)". The creature adds nothing to the difficulty of an encounter |
| A Proficiency Bonus that belongs to somebody else | | The sentence that starts with `**PB**` or `**ÜB**` stands above the traits |

A creature with `"cr": 0` and `"xp": 0` keeps its 0 XP, and shows "0 (0 XP)" in place of "0 (10 XP)".

An attack or a saving throw whose bonus, DC, or damage depends on the caster has no `rolls`, because a roll has only fixed numbers. The text says how to roll it. Damage with fixed dice can still be a damage roll with a `label`. For a creature that fights beside the character, the feature that gives it can roll these with the character's numbers, see [Companions](#companions).

A rule with `byLevel` locks a creature without a Challenge Rating.

### The text about a monster

The `description` of a monster can hold a text about the monster after its stat block. A paragraph that is only `---`, with a blank line before and after it, separates the two. The stat block stands before it, the text after it.

```markdown
Medium Construct, Neutral

**Speed** 30 ft.

### Actions

***Lantern Swing.*** The keeper swings its lantern.

---

## The Lantern Keepers

**Habitat** Ruins

### Actions of the Keepers

They light the way for lost travelers.
```

- `readStatblock` does not read the text. It can contain anything, also headings, tables, and labels like those of a stat block.
- Only the first separator counts. The text can contain more of them, but a stat block cannot contain such a paragraph.
- Each language of the `description` needs its own separator.
- The phrases of `replaces` are only looked for before the separator.
- Without a separator, the whole `description` is the stat block.

The animals of the table "Mounts and Other Animals" have `cost` and `carryingCapacity` in their `data`, the latter in pounds. The build writes both into the text after the stat block of the SRD pack. A content pack writes them into the text itself.

### The texts of species options and languages

The plugin says on each option of a species what it does, in the language of the reader. A `description` that a pack writes on an option wins. Otherwise the plugin uses the first of these, and adds what the data says about the Breath Weapon, the spells of later levels, and a replacement after a Long Rest:

1. The paragraph of the species description that starts with the name of the option in bold, such as `**Name.**` or `**Name (addition).**`. In German a colon can end the heading instead of the full stop. The paragraphs after it belong to the text up to the next bold heading, table, or section heading.
2. The grants of the option: Resistance, immunity, senses, speeds, and granted entries by name.

| Field | Meaning |
|---|---|
| `data.breathWeapon.choice` of a species | The choice that decides the damage type of the Breath Weapon. The type is the one the picked option gives Resistance to |
| `data.linkedChoices` of a species | The progression choice with the same option ids gives what the option brings at later levels |
| `data.spokenBy` of a language | One sentence on who speaks the language, in each language of the pack. The sentences of the SRD pack are written for this plugin. They are not SRD text |

A fixed option (in `options`) without a `description`, a paragraph, or a grant that the plugin knows has no text, and `check-options` reports it. Such an option needs a `description`.

When a species choice offers entries (`from`), the text on each entry is the subtitle from `describeOptions`. A skill whose `summary` begins with its ability shows the summary alone, so that its card does not name the ability twice. Only these entry types can have one: `class`, `subclass`, `background`, `species`, `spell`, `skill`, `tool`, `feat`, `language`, `weapon`, and `armor`. The `description` of an entry of another type does not count, and `check-options` reports the entry.

The plugin derives texts only for choices on the species entry itself, in `choices` or `progression`. Fixed options in the choices of a feature that the species grants get no text, and `check-options` does not report them.

### Actions and uses

The tab "Actions" lists the equipped weapons, the Unarmed Strike, the actions of class, species, and feats, the attack spells, the spells that add damage to a hit, and the general actions such as Dash or the Opportunity Attack. Every feature that adds damage to a hit has a row with this damage as a roll and a short condition. There is no list of resources beside it: a limited use is ticked at its action. A general action without a roll is marked as `general`. Weapons, spells, and strikes have a range. `action-rules.json` holds the actions and uses of the SRD by entry id. The SRD entries do not repeat them, so a content pack that replaces an entry does not lose them. The keys of the type `rule` are the general actions, which every character has. The texts of the actions, and those of the weapon masteries in the list under "Features & Traits", are written for this plugin from the SRD 5.2.1, in one or two sentences. They are not SRD text.

An entry of the type `spell` can have actions too. Its action is a row of the spell, with the rolls of the entry and the range and level of the spell. A spell that is only in the spellbook has no such row.

A resource that no action names, such as one of a content pack with only `data.uses` or a `resource` grant, gets a row without a group under the name of its entry. The hit points, Hit Dice, spell slots, pact slots, death saves, and attunement places have places of their own.

The properties of a weapon action are only their names. Its range is a field of its own, and a Versatile weapon has its two-handed damage as an alternative of its attack. A chosen mastery is a mark of the action that points to the entry `dnd-2024:rule:weapon-mastery-<slug>`, where `<slug>` is `data.mastery` of the weapon. The SRD pack has the eight entries with the SRD text. A content pack with a mastery of its own brings an entry of the type `rule` with such an id. Its name is the label of the mark. Without the entry there is no mark, and the properties name the mastery.

An entry of a content pack can bring its own `data.actions` and `data.uses`. Each replaces what the table says for that id. An empty list removes it. The plugin does not read them from a stat block, whose `data.actions` are its own.

| Field | Meaning |
|---|---|
| `data.actions[].id`, `text` | Required. The id is unique within the entry, and the text has each language of the pack |
| `label` | Without it, the name of the entry |
| `group` | `action`, `bonus-action`, or `reaction`. Without it, the action is under "Other" |
| `condition` | A short text on when the action applies, shown beside it. For a spell of level 1 or higher, the plugin puts the level in front. An armor rule that is not met is shown instead |
| `damage` | `{ "count", "die", "bonus", "types", "typeOfChoice", "scaling" }`: damage that the action adds, rolled at the row. `count`, `die` and `bonus` are maxima as below: `count` dice with `die` sides plus `bonus`, or without `die` the flat number `count`. A negative modifier in `bonus` counts, unless it has a `min`. Half a level is a list of `steps`. One type is the type of the roll, several are joined with "or", and without `types` the damage has the type of the weapon, or the one that the text names. `typeOfChoice` is the id of a choice of the entry: the damage has the type that the picked option gives Resistance to with a grant of `resistance.<type>`, as `data.breathWeapon.choice` does. It replaces `types`, and without a pick the damage has no type. It can also be the damage of a failed saving throw. The type `healing` restores Hit Points. `scaling` is the one of `rolls[].data`, see [The tab Spells](#the-tab-spells) |
| `save` | `{ "abilities", "dc", "onSuccess" }`: the saving throw that the action forces, a roll at the row with its DC. `abilities` lists what the target rolls, and with several the target chooses. `dc` is `spellcasting` for the spell save DC of the class, species, or feat that gives the entry, or a list of abilities for 8 plus the highest of their modifiers plus the Proficiency Bonus. Without any spellcasting, `spellcasting` gives no number. `onSuccess` is `half` when a success halves the damage. The app shows the `damage` of the same action at the save. A spell keeps its save in `rolls`, where each class that casts it has its own DC |
| `rolls` | The ids of `rolls` of the entry that belong to this action, see below |
| `withWeapon` | The action is an attack with an equipped weapon by rules of its own, see below |
| `spell` | The id of a spell that the action casts without a spell slot. When the spell has a row of its own, that row gets the `resource` and the `text`, and this action is not listed. The uses are then ticked at the spell under "Actions", not at the feature under "Features & Traits" |
| `resource` | The resource whose uses the action spends, from `data.uses` or from a grant |
| `charges` | `{ "min", "max" }`: how many uses of the `resource` the action expends, with the same number twice when it is fixed. The sheet shows it in front of the `condition`, such as "1–3 charges" |
| `strike` | `attack` or `save`: the action shows this roll of the Unarmed Strike |
| `partOf` | The id of another action of the same entry. This action is not listed: it is a mark of that action, with its label and text, and its strike roll, its save and its damage are rolls of that action. Without that action it is listed on its own. Grapple and Shove are parts of the Unarmed Strike |
| `weaponProperty` | Only for the general actions: the action is there while a weapon with this property is equipped |
| `from`, `option` | The level from which the character has it, and the picked option `{ "choice", "option" }` of the entry that it belongs to |
| `feature` | The id of an entry at which the action and its uses are shown, such as a species trait. When the character does not have it, they are shown at the entry of the action. It has no effect while `spell` puts the action into the row of a spell |
| `anyArmor` | The action stays available when the armor rule of the entry is not met |
| `companion` | `{ "statblock", "armorClass", "hitPoints", "proficiencyBonus" }`: a creature that fights beside the character, see [Companions](#companions) |
| `chosen` | The choices of the player that the `text` speaks of, as `[{ "choice", "entry" }]`, see below |
| `data.uses[]` | `resource`, `max`, optionally `option`, and one of `recharge` and `regains`. `recharge` is the rest that gives all uses back, `short-rest` or `long-rest`. `regains` is a text with the rule for uses that no rest gives back, see [Charges](#charges). `max` is `{ "kind": "fixed", "amount" }`, `{ "kind": "value", "value", "times", "plus", "min" }` with a derived value or `level`, where `plus` is added after `times`, or `{ "kind": "steps", "steps": [{ "at", "amount" }] }` by level, or `{ "kind": "sum", "of" }` with a list of these, which are added up |
| `data.recovers[]` | `resource`, `rest` (`short-rest` or `long-rest`), and `amount`: the part of the resource that comes back after this rest, on top of its `recharge`. Of several rules for one rest, the greatest amount counts. A rule that gives nothing beyond the `recharge` changes nothing |
| `data.chosen[]` | The choices of the player that the row of the entry names, as `[{ "choice", "entry" }]`, see below |
| `data.ownUses[]` | Resources whose uses belong to one class. See [Levels in several classes](#levels-in-several-classes) |

An action whose text speaks of a choice names what was chosen:

```json
"data": { "actions": [
  { "id": "glass-gift", "text": { "en": "Cast the spell you chose." }, "chosen": [{ "choice": "glass-spell" }] }
] }
```

- The description then ends with "Chosen: …." with the names of all picks. Without a pick it ends with "Nothing chosen yet."
- Every open choice with that id counts, also one that a picked option grants. A choice that is not open does not count.
- `entry` is the id of another entry of the character that holds the choice. Without it, it is the entry of the action.
- A chosen entry is also a mark of the action that points to it. An action has at most twenty marks, so with more picks only the first ones are marks. The text names all of them, and the app links names in a text. When `spell` puts the action into the row of a spell, that row gets only the text.
- An option that grants Resistance has the damage type behind its name. A part of another action has the sentence in its mark.
- `[]` says that the choice is made in play, or that the choices of the entry have nothing to do with the action. Nothing is added.
- The name beside the boxes of a use comes from `values` in `pack.json`. Beneath it, the `note` of the use names the same sentence with the picks of the actions that spend the use, each chosen entry as a link. Only actions of an entry that gives the use count, with `data.uses` or a grant of the resource. So the boxes of Magic Initiate name its spell. Those of Wild Shape, which the class gives, have no note, and do not name the land of Nature’s Sanctuary.

A trait or feature can depend on a choice without an action, such as the damage type of an ancestry. The entry then states `data.chosen`, in the same form, and the `note` of its row names the picks with the same sentence:

```json
"data": { "chosen": [{ "entry": "dnd-2024:species:dragonborn", "choice": "draconic-ancestry" }] }
```

A note has at most 1000 characters. A longer one names the picks without links, cut at the limit.

An action has to state `chosen` when its entry has a choice and the action has no `option`, when its `option` brings a further choice, or when its `text` or `condition` has "chose", "chosen", "picked", "selected", or "gewählt". `LOREWYRM_CONTENT_PACK=<pack> npm run check-options` checks this for a content pack, and that every choice that a `chosen` of an action or an entry names exists and is of the type `pick`, `assign`, or `table`. It cannot see that a text depends on the choice of another entry, or that an action with `option` speaks of the option without naming it.

An action with a saving throw, here with effects to choose from:

```json
"data": { "actions": [
  { "id": "glass-burst", "text": { "en": "…" } },
  { "id": "shard", "partOf": "glass-burst", "label": { "en": "Shard" }, "text": { "en": "…" },
    "save": { "abilities": ["dex"], "dc": ["int"], "onSuccess": "half" },
    "damage": { "count": { "kind": "fixed", "amount": 2 }, "die": { "kind": "fixed", "amount": 6 }, "types": ["piercing"] } }
] }
```

### Levels in several classes

`entryLevels` of the workflow `level-up` in `pack.json` says that each level of the character belongs to a class. The class is the pick `level-up#class`, or `level-up@<n>#class` of a finished level. The step Class of the level-up offers this pick. A level without a pick belongs to the first class, so a character with one class needs none. The level of a class is counted from these picks and never stored. `src/class-levels.ts` does this, with the same declaration as the pack.

`src/class-choice.ts` makes the step:

- With one class the pick is optional, and the class goes on without it. With several classes the pick is required, and the last class is suggested. Until it is made, the other steps offer nothing.
- A new class needs `data.multiclass.prerequisites` of the new class and of every class that the character has, with the scores before the level-up. A class that the character has needs nothing. A class without `prerequisites` is always allowed.
- The step locks a class with the reason. It knows the classes of the SRD from `src/candidates.json`, those of a content pack from [the lists of the app](#the-table-of-the-srd-and-the-lists-of-the-app), and the classes that the character has.
- A roll for hit points counts only for its die: `level-up#hit-points-roll` for the die of the first class, and `level-up#hit-points-roll-d<n>` for another one.
- Creation and Change choices check these prerequisites again in the step Abilities, see [The level of a choice](#the-level-of-a-choice).
- In Change choices the first class is fixed as soon as a level names its class, also when it names the first one: the level would keep it as a second class. The class of a finished level cannot change.

A choice never asks for more than is free. When fewer options are left than its count, it asks for those, and when none is left, for nothing, such as the second Fighting Style of a Champion who has every style. It counts the entries of the content packs from [the lists of the app](#the-table-of-the-srd-and-the-lists-of-the-app), so it asks for the whole count until the app has sent the list. These are the exceptions:

- A choice that picks from what another choice gives, such as Expertise, asks for its whole count while that other choice is not complete.
- An option that only a prerequisite locks counts as free, because a later step can still meet it.
- An entry with `data.prerequisiteNote` whose own choice has nothing to pick is refused instead, see [Rules that lock options](#rules-that-lock-options).
- In Change choices, a choice of a finished character that was short before and did not change stops nothing, for example after a new content pack brings a further option.

With several classes, a choice without any option left is optional in every case. A further class gives fewer proficiencies, so a Wizard of level 2 may have no skill that Scholar could improve.

With several classes, the label of a choice that comes through a class names it, such as `Feat (Fighter)`. The free languages do not, because they are one choice.

| What | Follows |
|---|---|
| Features, subclass, choices, uses, values of the class table, and `level` in what comes through a class | the level of this class |
| Proficiency Bonus, experience, cantrip damage, and `level` in feats, items, and species | the level of the character |
| Hit points | the full die at level 1 of the character, then the die of the class of each level |
| Replacing an earlier pick with a new level | the class of the new level, or every level for a feat |
| Saving throws, weapon and armor training | everything of the first class, and of a later class only its `data.multiclass` |

Hit Dice of one kind are the resource `hitDice` with the sides `hitDie.sides`. With several kinds, each has its own resource, such as `hitDice.d8` with `hitDie.d8`. The app has a row in the short rest for a d6, d8, d10, and d12. So the spent Hit Dice of a character count from zero when its second kind is added.

When two classes have a resource or a column of the class table with the same name, the higher one counts. Uses that the rules give to one class, as "this class's Channel Divinity" does, stay apart: `data.ownUses` of the feature names the resource, and the class that gets it second has it as `<resource>.<class>`, such as `channelDivinity.paladin`. `pack.json` needs a label for this key.

The `entryLevels` of `level-up` list feats under `characterLevel`, so the app also counts the `level` of the choices and progression steps of a feat by the level of the character, also when a class gives the feat. A choice that a feat brings at a later level is asked in the level-up to it. A character of level 20 makes a choice that it missed, for example after a content pack added it, in Change choices: the step of the choice offers it as open.

#### Spells of several classes

A class with columns `spellSlots.level<n>` in its progression has the feature Spellcasting, also when these columns come from its subclass. With one such class, the character has the slots of its columns. With two or more, the levels of these classes are added up, and the slots come from `multiclassSpellSlots` in `src/tables.ts`. `data.casterLevels` of the class or subclass with the columns says how its levels count:

| `data.casterLevels` | Levels that count | In the SRD |
|---|---|---|
| `full` | all | Bard, Cleric, Druid, Sorcerer, Wizard |
| `half` | half of the levels, rounded up | Paladin, Ranger |
| `third` | a third of the levels, rounded down | |

The levels of all classes with `half` are added before they are halved, and so are those with `third`. Every class or subclass with such columns needs the field. The schema does not ask for it, because older packs do not have it. Without it, a character with one spellcasting class is as before. With several, the character has no slots, and the tab Spells names the entry that lacks the field.

Pact Magic stays the resource `pactSlots` and does not count here. Each spell level shows both kinds of slots, and either kind can be spent on any spell. The plugin does not check which slot pays for which spell. The rolls of a spell show the dice of both, see [The level at which a spell is cast](#the-level-at-which-a-spell-is-cast).

What a class can choose follows this class alone, as if the character had no other: its number of cantrips and prepared spells, its `maxSpellLevel`, and which spells it already has. Two classes can both choose the same spell. The label of such a choice names the class.

A spell belongs to the class that gives it and has the ability of this class. A rule in `data.valueRules` of a class that selects spells by `tags` without `anyClass`, or by `choice`, does not count for a spell that the character casts through another class. One that selects them by `ids` or by `roll` counts for all of them. When two classes have the same spell, the app shows one row for it, because its table has one row per entry. The plugin gives this row a line per class, with the name of the class, and the tab Actions has a row per class. Spells of a species or feat keep the ability of the species or feat. A spell that is only in the spellbook of a class gets no line for this class when another class has it prepared.

`spellSaveDc` and `spellAttack` are those of the first class that casts spells. Each class with another ability has its own values, `spellSaveDc.<ability>` and `spellAttack.<ability>`. `pack.json` has a section for Intelligence, Wisdom, and Charisma. A class of a content pack with another ability casts with the right values, but the sheet has no section for it.

#### Several saving throws of a spell

A spell that asks for several saving throws has a roll for each, with a `label` that says what it is against, such as "Frigid Air" of Wall of Ice. A damage roll names the saving throw it belongs to in `data.save`, by the `id` of that roll. Each saving throw then shows only its own damage, and a damage that names none stands alone, such as the acid of Storm of Vengeance. When no damage of a spell names a saving throw, the app shows all damage at each of them.

#### Attack rolls of an action

An attack that does not depend on the equipment, such as a spell attack of a feature or a weapon that the feature creates, is a roll in `rolls` of the entry. It has the fields of any other roll: `stat` with `spellAttack`, an ability, or `spellcasting` for the spellcasting ability of the entry, `proficient`, `data.finesse`, and in its `damage` also `data.addModifier` and `data.scaling`. `data.actions[].rolls` says which action shows it. An entry can so have several actions with an attack each. A roll that only actions name is there while the character has one of these actions, so a roll of an option that is not picked is not on the sheet. The rolls that no action names stand at the first action, so a roll that is there by mistake points to a wrong id in `rolls`: nothing else reports it.

An attack with a weapon that the character holds is `withWeapon`. The action has the attack roll of each equipped weapon that fits, named after the weapon and the action. The row shows the ranges of these weapons, or the range of the spell, and with only one weapon also its properties. Everything else of the weapon stays, such as its magic bonus. The row of the weapon itself does not change.

| Field | Meaning |
|---|---|
| `weapons` | Required. Ids of weapons or filters `{ "category", "range", "property" }`. An id also stands for the magic items based on it |
| `ability` | The ability of the attack and damage rolls instead of the one of the weapon: `str` to `cha`, or `spellcasting` |
| `orOwnAbility` | The ability of the weapon stays when its modifier is not lower. For a rule that says "can use" |
| `proficiency` | `given`: the attack has the Proficiency Bonus with every weapon that fits. `needed`: only weapons with which the character is proficient fit |
| `damage` | The same as `damage` of an action, but it replaces the damage dice of the weapon and, with `types`, its type. The ability modifier and the bonuses of the weapon come on top |
| `orTypes` | Damage types that the attack can have instead of its own, joined with "or" |

The damage that a value rule adds to a spell counts only when the attack is part of the spell, so when the spell has `data.weaponAttack`.

#### Companions

A feature can give a creature that fights beside the character, with numbers that follow from the character. The player picks it as a monster with `grantAs` `companion`. One action per companion says its numbers, with `option` for the pick:

```json
{
  "id": "dnd-2024:feature:brass-lamplighter-kindled-helper",
  "type": "feature",
  "schemaVersion": 1,
  "name": { "en": "Kindled Helper", "de": "Entzündeter Helfer" },
  "description": { "en": "You kindle a helper from your lamp.", "de": "Du entzündest aus deiner Lampe einen Helfer." },
  "summary": { "en": "A helper with numbers that follow yours.", "de": "Ein Helfer, dessen Werte deinen folgen." },
  "choices": [
    {
      "id": "kindled-helper",
      "type": "pick",
      "count": 1,
      "label": { "en": "Kindled Helper", "de": "Entzündeter Helfer" },
      "from": { "ids": ["dnd-2024:monster:brass-newt", "dnd-2024:monster:glass-snail"] },
      "grantAs": "companion"
    }
  ],
  "rolls": [
    {
      "id": "brass-newt-attack",
      "type": "attack",
      "stat": "spellAttack",
      "label": { "en": "Ember Bite", "de": "Glutbiss" },
      "damage": [
        { "id": "brass-newt-attack-damage", "type": "damage", "dice": "2d10+1", "stat": "int", "data": { "types": ["acid", "poison", "thunder"] } }
      ]
    },
    {
      "id": "glass-snail-attack",
      "type": "attack",
      "stat": "spellAttack",
      "label": { "en": "Shell Ram", "de": "Schalenstoß" },
      "damage": [{ "id": "glass-snail-attack-damage", "type": "damage", "dice": "1d12+4", "stat": "int", "damageType": "bludgeoning" }]
    }
  ],
  "data": {
    "choiceRules": [{ "choice": "kindled-helper", "change": "long-rest" }],
    "actions": [
      {
        "id": "brass-newt",
        "label": { "en": "Brass Newt", "de": "Messingmolch" },
        "group": "bonus-action",
        "text": { "en": "Command your Brass Newt to take an action.", "de": "Befiehl deinem Messingmolch eine Aktion." },
        "option": { "choice": "kindled-helper", "option": "dnd-2024:monster:brass-newt" },
        "rolls": ["brass-newt-attack"],
        "companion": {
          "statblock": "dnd-2024:monster:brass-newt",
          "armorClass": { "kind": "value", "value": "intModifier", "plus": 9 },
          "hitPoints": { "kind": "value", "value": "level", "times": 7, "plus": 11 },
          "proficiencyBonus": true
        }
      },
      {
        "id": "glass-snail",
        "label": { "en": "Glass Snail", "de": "Glasschnecke" },
        "group": "bonus-action",
        "text": { "en": "Command your Glass Snail to take an action.", "de": "Befiehl deiner Glasschnecke eine Aktion." },
        "option": { "choice": "kindled-helper", "option": "dnd-2024:monster:glass-snail" },
        "rolls": ["glass-snail-attack"],
        "save": { "abilities": ["str"], "dc": "spellcasting" },
        "companion": {
          "statblock": "dnd-2024:monster:glass-snail",
          "armorClass": { "kind": "value", "value": "intModifier", "plus": 16 },
          "hitPoints": { "kind": "value", "value": "level", "times": 6, "plus": 17 },
          "proficiencyBonus": true
        }
      }
    ]
  }
}
```

The row of the action shows the numbers, such as "AC 12, HP 32, PB +2", and opens the stat block while the character has the monster.

| Number | Where it comes from |
|---|---|
| Armor Class, Hit Point maximum | `armorClass` and `hitPoints`, maxima as in `data.uses[].max`. `level` is the level in the class that gives the entry. A negative modifier counts, unless it has a `min`. A number that is left out is not shown |
| Proficiency Bonus | That of the character, with `proficiencyBonus: true` |
| Attack | The roll in `rolls` of the entry with `stat` `spellAttack`: the spell attack of the class that gives the entry |
| Damage | Its `damage`: the fixed number in `dice`, plus the modifier of `stat` |
| Save DC | `save` of the action |

- The attack belongs here and not in `rolls` of the stat block, because a roll of a stat block has only fixed numbers.
- The companion is another creature. Conditions, Exhaustion, and untrained armor of the character do not change the attack that the sheet shows. A spell attack set by hand counts. An armor rule of the entry that is not met still blocks it.
- A damage type that is chosen at the summoning is named with all types in `data.types`. It is not stored.
- An action with `spell` or `partOf` has no row of its own, so it does not show the numbers. An entry of the type `spell` cannot give a companion.
- Current Hit Points of the companion are not tracked.

#### What stays text

The sheet cannot show these, so they stay in the text of the entry.

| What | Why |
|---|---|
| An action that spends several resources | An action of the plugin API has one resource. Several uses or a chosen number are `charges`: the sheet names them, and the player ticks them off |
| Uses that something else than a rest gives back: another resource, a spell slot, a spell, or Initiative | It is decided in play. `regains` can say it at the uses |
| A die that is spent only on a success | It is decided in play |
| Advantage on ability checks for one purpose, such as ending a grapple, and on saving throws against one kind of creature or effect | No roll of the sheet knows the purpose |
| A weapon bonus only for thrown attacks | The sheet has one roll for a weapon, thrown or not |
| A multiple of the damage of the attack | The damage is only known after the roll |
| One more die of the weapon that was used | The sheet does not know which weapon hit, or in which grip |
| A bonus to the attacks with a weapon for some time, such as Sacred Weapon | It would repeat the row of every weapon, also on the printed sheet, which has no room for that |
| A magic Ranged weapon as a pact weapon | The filters of `withWeapon` do not know whether a weapon is magic, so Pact of the Blade takes only Melee weapons |
| Dice that reduce damage or give Temporary Hit Points | `damage` is damage or healing |
| Damage or healing that follows the slot of another spell, such as Overchannel and Blessed Healer | A roll knows only the slot of its own spell |
| The damage type that is chosen when an attack hits | A damage roll has one type. A monster names the types in `data.types` of the roll, see [Rolls of monsters](#rolls-of-monsters) |
| Advantage on an attack while a condition holds | The plugin does not know the target of an attack. The roll shows the condition and keeps its dice, see [Rolls of monsters](#rolls-of-monsters) |
| A higher spell slot that raises one of two damages by choice | A roll knows the level of the slot, but not the choice made at the casting |
| The doubled dice of a critical hit below a 20, such as with Improved Critical | A roll description has no field for the range of a critical hit, so the app does not know it. The attack roll names the range, and the player doubles the dice |
| A smallest number of a die: the d20 of Reliable Talent and the damage dice of Great Weapon Fighting | `dice` of a roll description has no notation for it. The roll or the weapon names it, and the player counts it |
| A check with a tool, for Reliable Talent | The sheet has no roll for a tool. A requested roll with a tool as `skill` follows the rule |
| The range of a spell in the table of the tab Spells | The app reads it from the entry. The tab Actions shows the range with its bonuses, for the spells that have a row there |
| Disciple of Life on healing without a roll of its own, such as Goodberry and Mass Heal | There is no roll that could carry the bonus |

The range of a single spell needs no new rule: `spell-range` with `{ "by": "ids" }`.

### The extra attack of the Light property

A character with two suitable weapons equipped has a row for the extra attack with each weapon that can be the second one, with its attack roll and its damage. The damage has the ability modifier only when it is negative, or with the feat Two-Weapon Fighting. Every other bonus of the weapon counts. A Versatile weapon has only its one-handed damage there.

- The second weapon has to be Light, or allowed by a value rule of the kind `second-weapon`. Another equipped weapon has to be Light. Two pieces of one weapon count as two weapons when the inventory holds them as equipped.
- The row is a bonus action. With the chosen mastery Nick of this weapon, it is an action with the note "Once per turn".
- The rows replace the general action "Extra Attack (Light)", which stays while only one Light weapon is equipped.
- The row is a suggestion. The plugin does not check whether the character has taken the Attack action, or which weapon it was.

The described rolls are named `<weapon>-extra-attack-<roll>`, so the printed sheet lists them among the attacks, with the note "Bonus Action" or "Once per turn".

### Groups of the features

The tab "Features & Traits" shows the features and feats in groups: the class with its subclass, the species, and the feats. An entry belongs to the nearest entry of the type `class`, `species`, or `feat` that leads to it, and a feat is always with the feats. An entry that none of them leads to, such as an addition of the game master, has no group. Within a group, the entries are ordered by the level that gives them. A feature without a `description` is not listed, and neither is one with `data.prerequisiteOnly: true`. The SRD has three of those: Spellcasting, Pact Magic, and Fighting Style. Prerequisites ask for them, and each class has its own feature with the text for the player.

A choice stands under the entry that its field `feature` names. It is a field of the choice in the plugin API, not of `data`. Without it, the choice stands under its own entry, and a choice of a repeatable entry under that entry.

### The tab Spells

The tab shows a table of the spells per level, from "Cantrips" to "Level 9", with the slots of the level at its heading. The pact slots stand at the level of `pactSlotLevel`. A spell that is only in the spellbook is in the list "Spellbook" below. Everything comes from the data of the entries, so a spell of a content pack needs:

| Field | Meaning |
|---|---|
| `data.level` | 0 for a cantrip, else 1 to 9. A spell without it is in no group |
| `data.concentration`, `data.ritual` | A mark at the spell that points to the rule of the SRD |
| `rolls` | The hit or DC and the damage or healing of the row. Healing has the `damageType` `healing` |
| `rolls[].data.scaling` | `cantrip` adds `dice` at each character level in `levels`, `slot` for each slot level above `baseLevel`, and `slot-levels` at each slot level in `levels`, such as 5 and 7. Every damage roll of the entry needs its own. A bonus that grows has dice with one side, such as `1d1`. `cantrip-attacks` with `levels`, on an attack roll, adds an attack at each level. The label of the roll then names the number |

The app names the origin of a spell from the stored picks. A choice in `data.linkedChoices` stores none, so the plugin gives such a spell the role `from-species`, `from-subclass`, and so on, and `roleLabels` in `pack.json` has the word for it.

#### The level at which a spell is cast

The app has no choice of a spell slot on the sheet: a click rolls the dice that the row shows. A spell shows the dice of its own level, except for a character with pact slots, whose slots all have the level `pactSlotLevel`. Such a character has a line for each way to cast the spell:

| Way | Level |
|---|---|
| With a pact slot | `pactSlotLevel`, when it is not below the level of the spell |
| With another slot, beside another class that casts spells | The lowest one that the spell fits in |
| Without a slot, for a spell of a species or feat, and for one that an action names in `spell` | That of the spell. The ways with a slot are there too |
| Only without a slot, for a spell of an item or with the role `at-will` or `arcanum` | That of the spell |

The level stands at the damage, or with several lines at the name of the attack or save, such as "Fireball (Level 5)". It is left out only when the character has no other slots than pact slots and the one line has the level of the spell. Levels at which all dice of the spell and its actions are the same are one line. A spell without `slot` or `slot-levels` in its `scaling` stays as it is, so one that only gets more rays or targets has no level. A healing spell has these lines too while a rule of the kind `slot-healing` holds, see [Healing with a slot](#healing-with-a-slot).

The values above the tables are the spellcasting modifier, the spell attack, which can be rolled, and the save DC. A spell has the ability that was picked at the entry that gives it, or that this entry names. Without one it has that of the nearest entry on the way to the class that has a picked or a named ability, else that of the class. Of several sources the best counts, but each class casts on its own, see [Spells of several classes](#spells-of-several-classes).

An ability is picked in the choice `spellcasting-ability`. An entry with `data.spellcastingAbilityChoice`, such as a feat that raises an ability, names another choice of its own: a `pick` whose option is an ability, or an `assign`, where the raised ability counts. As long as nothing is picked, it is as without the field. The save DC of the own rolls of an entry, such as of a feat with a saving throw, uses this ability too.

An entry names an ability in `data.spellcastingAbility`: a class, a subclass, a feature, or a species. That of a species counts only for the spells that the species and its traits give, not for those of a feat that is picked at the species. The values above the tables take the class, else such a subclass or feature, else a picked ability.

### Choices that change after a rest

A finished character can change some picks after a rest. The app shows a pencil on them. The plugin reads them from `data.choiceRules` of the entry with the choice and from `data.listChanges`, for every kind of pick, and does not know any of them by the id of an entry. A rule in `data.choiceRules` has these fields:

| Field | Meaning |
|---|---|
| `change` | `long-rest`: after a Long Rest. `short-rest`: after a Short Rest or a Long Rest. `level` and `new-picks`: at a level-up, see below. `turn` gives nothing |
| `changeCount` | The most new picks per rest, counted for all choices of the same list together. Without it, all picks may change after a rest, and one at a level-up |
| `initial` | The id of an entry that a character has here before the first change. A character without a selection gets it at a migration |

A rule with `option` is about one option and gives no pencil. The other fields of a rule lock options, see [Rules that lock options](#rules-that-lock-options). A choice of spells on an entry of the type `class` or `subclass` gets one only when it names its `list`: without it, each choice would be changed on its own, and `changeCount` would count for each one. A choice that sets `changes` or `changeAt` itself keeps its own.

An entry can also allow a change of a list that another entry offers, such as a feature that lets a Wizard swap a prepared spell after a Short Rest. It names the list in `data.listChanges`, with `list`, `change`, and `changeCount` as above. This counts for every choice of the list while the character has the entry, and the pencil names the entry. The rules of the choice and of all such entries give one change per rest: the one without `changeCount`, else the one with the highest.

### Picks that change at a level-up

A level-up offers a choice from before again when its rule has `"change": "level"`, or `"new-picks"` at a level that brings a new choice of the same list or entry. It stands under its own key, with the current picks, and its label says that it is an earlier pick. The number of new picks is counted over the choices of a list, else of a feature or feat. The spell choices of a class or subclass without a list count together when they have the same `grantAs`, so a level allows one swap of the prepared spells and one of the cantrips. Any other choice of a class or subclass counts alone. `options` locks the other options with limits, and `validateStep` reports `too-many-changes`. A list replaces its picks from where its newest choice picks, such as the Magical Secrets of a Bard. A choice that needs a role is also offered again when the pick that gave the role is replaced, and a choice of a repeatable entry when the entry is taken once more or less.

This needs `kept` in the request. The picks in it are never refused for a rule, so a finished character stays valid. A selection in `kept` whose entry the character did not have before the level does not count: the choice is offered as a new one.

### Rules that lock options

| Field | The option is locked when |
|---|---|
| `requiresRole` | the character does not hold it with this role. `spellbook` is where the choice picks from, so other spells are not offered. When the choice picks spells with the tag of a class, a spell that a feature, subclass, or invocation of this class gives with the role counts too, also without the tag, such as a cantrip from Pact of the Tome |
| `lacksRole` | the character holds it with this role from another choice or list |
| `requiresRoll` | it has no roll of this type. A spell with `data.weaponAttack`, which attacks with a weapon, counts as one with an attack roll and a damage roll |
| `minRangeFeet` | its range is shorter |
| `castingTime` | it has another casting time |
| `maxSpellLevel` | its level is higher than the character can cast |
| `byLevel` | a creature has a higher Challenge Rating or a Fly Speed than the level allows |

Another entry can replace the limits of `byLevel`, such as a subclass that allows stronger creatures than its class. It names the list of the choices in `data.listLimits`:

```json
{
  "id": "dnd-2024:subclass:glass-circle",
  "type": "subclass",
  "name": { "en": "Glass Circle" },
  "data": {
    "class": "druid",
    "listLimits": [{ "list": "druid-known-forms", "byLevel": { "5": { "maxChallengeRating": "3" } } }]
  }
}
```

- It counts for every choice of the list that has `byLevel` itself, while the character has the entry. A choice without `byLevel` stays as it is.
- The levels are those of the entry that offers the choice, such as the Druid level of a multiclass character.
- The highest level reached replaces the limits that it names. A limit that it leaves out stays as the rule of the choice has it.
- Below its first level, the rule of the choice counts alone.
- Of several entries for one list, the least strict value of each limit counts: the highest rating, and `"flySpeed": true` before `false`.

`ifAlready` in a rule of a choice with `grantAs: "proficiency"` offers the skills that the character is already proficient in too. With `"expertise"`, the pick of such a skill gives Expertise in it, as long as another source gives the skill with the role `proficiency` or `expertise`. A proficiency from a `proficiency` rule in `data.valueRules`, such as that of an item, does not count. Any other value only offers the skill again.

An entry that lists `prerequisites` is locked in the same way while the character does not meet them, with a reason such as "From level 9, needs Pact of the Tome.". `describeOptions` states the requirement of every feat and feature, so an entry of a content pack shows it too. A lock of a prerequisite alone never blocks a choice. The class comes before the ability scores, so a prerequisite of a score locks nothing until the scores and the bonus of the background are assigned. `validateStep` reports such a pick at any time. The ability scores for the prerequisites of a feat are those without the increases of this feat and of the other feats that the character gets at the same level, and without everything from a later level. So a feat does not meet its prerequisite with its own increase. A feat that a stored character already has stays, unless a change in Change choices takes away the score that it needs.

`data.prerequisiteNote` holds a prerequisite that `prerequisites` cannot express, such as a cantrip that deals damage, as a phrase in the words of the book. The entry is locked while a required choice of its own asks for something that the character has to hold and does not, and the reason holds the level, the note, and the step to choose in first. `validateStep` refuses a new pick of it with `prerequisite-unmet`. The step Class comes before the step Spells, so a new Warlock picks the cantrip and then goes back to the invocation. The steps can be done in any order.

#### The level of a choice

Creation and Change choices judge each choice at the level of the character that it belongs to, as the level-up did. Later levels do not count for it:

- A feat is measured by the level, the ability scores, and the entries of its level. So an Epic Boon fits into the slot of level 19, and not into that of level 4.
- A choice of spells with the tag `leveled` offers the spell levels that the class had slots for. The choices of the spellbook of a Wizard therefore form one field for each highest spell level, and a spell of one field is not offered in another.
- A choice with `requiresRole`, such as Expertise, takes only what the character had with this role by then.

The current level counts for a choice that can change later, because nothing tells when the player made the pick. These are the choices with a rule that has `change`, those of an entry that such a choice gives, such as the cantrip of an invocation, and those that pick from what such a choice gives. `src/own-level.ts` finds the level.

A pick in `kept` that meets the rules only at the current level stays, because earlier versions offered it. It is refused when a change takes away what it had at its own level.

The step Abilities also checks the prerequisites for several classes again. Each level that began a further class needs `data.multiclass.prerequisites` of this class and of those before it, with the scores before this level. A score that the player set on the sheet breaks nothing. A finished character who already broke a prerequisite gets no message while the change leaves it as it was.

### Repeatable entries

An entry with `data.repeatable: true` is offered again, marked with where the character has it from. It counts once for each pick, and once for everything that grants it. Its values count each time.

A choice of the type `pick` is asked once for all times that come from different places. It stays under `<entry>#<choice>`, and its count is multiplied by the times, so Skilled taken twice asks for six skills or tools. All of them are different, also fixed options. The text of the choice names every origin. The API finds what is picked only under such a key of the entry itself, so the app could neither ask the choices of a picked feat nor name its origin under any other key. When a level takes the entry once more, the level-up offers the choice again with the earlier picks.

- Write an ability increase as a choice of the type `assign`. An increase written as fixed options could not raise the same ability twice.
- An entry with the choice `spellcasting-ability`, or the one that `data.spellcastingAbilityChoice` names, is not repeatable, whatever its data says. The spells of all times are in one choice, so they could not have different abilities. It is marked as owned with its origin. Magic Initiate is one entry for each spell list, and each counts once.

Any other choice, such as the scores of Ability Score Improvement, is asked for each time. One time has it under the key of the entry: the grant if there is one, else the earliest pick without a selection of its own. Every other pick has it under `<owner>#<pick>-<choice>`. When that pick is a choice of more than one entry or belongs to a repeatable entry, the id of the entry stands between them, with `-` for `:`, because two entries can have a choice with the same id. These keys are stored with the character and must not change.

The same entry can be picked several times in one choice, such as Agonizing Blast for both invocations of level 2 (API 1.61). `options` marks such an entry with `repeatable`, and `src/repeat-states.ts` does it. These rules hold for these picks:

- The choices of the first pick keep their keys. Those of each further pick end with its number, such as `<entry>#cantrip@2`. So each pick in one choice has a choice of its own, with the count of one time. A first pick in another choice shares the key without a number, as described above.
- The keys that the plugin makes up, `<owner>#<pick>-<choice>`, get the same number. `options` names them in `choices` of the option. When the player clears one pick, the app moves the answers of the later ones up with them.
- While another choice has the entry too, both share the key without a number, and the app keeps that one. Clearing a pick then drops the answers of the last number, and the player corrects them in the shared choice.
- Each time asks for something else, as in the SRD. What another pick of the entry holds is locked. For the same reason, a choice that belongs to a repeatable entry, such as the feat of Lessons of the First Ones, takes no entry twice.

While fewer options are left than one more time needs, the entry is locked with a reason: every option is used, or there is none that fits yet. In one choice, a limit says how many times are possible.

A locked option is shown with the reason. `migrate` notes the picks of a stored character that a rule refuses in `data.keptPicks`, and they stay valid. When the request has `kept`, only the picks in `kept` do, so a pick that the player replaced does not come back. A kept pick is refused when the player took away what it needed, such as the cantrip of an invocation or the skill of an Expertise. The build fails on a rule that `schema/data.schema.json` does not name.

### The table of the SRD and the lists of the app

A lock names the ids that a rule does not allow. The plugin gets them from two places:

- The SRD ids that a rule can lock, with the facts that the rules compare, are in the generated `src/candidates.json`. A test fails when it does not match `srd/entries/`. After a change there, run `npx vitest run tools/compendium/candidates -u`.
- `manifest.json` sets `offeredEntries`, so the app sends the ids that it offers at each choice in `request.offered` (API 1.55). The plugin reads only the entries of these ids that the table lacks, which are those of content packs. Reading all of them needs more memory than [the server allows](#the-memory-limit-of-the-server).

So an entry of a content pack is locked, counted at a level-up, and keeps a choice open in the same way as an SRD entry. A limit remains: an entry of a content pack that replaces an SRD entry keeps the facts of the SRD in `options` until it is picked. Once it is picked, `options` and `validateStep` both use the entry of the pack. So an entry that a content pack makes easier to take stays locked by the prerequisites of the SRD.

### Lists

Choices with the same `list`, a field of the choice in the plugin API, are shown as one list, such as the weapon masteries of several levels. The app joins them only when their offers are equal, and only in a step that does not pick an entry: Ability Scores, Spells, and the steps of a level-up. So the choices of a list that are offered together in a step offer the same, with the exception below, and `validateStep` refuses a pick that another choice of the list has. Where the app joins them, a pick of the field is not marked as owned, because the app drops such a mark. In the steps Class, Background, and Species the app shows each choice on its own, so the picks of the others are marked there. An earlier pick that a level-up offers again stands alone and is left out of the new choices. The first choice of a list gives it its name. The list names of the SRD start with the class, such as `fighter-weapon-mastery`.

The two choices of Spell Mastery share the list `wizard-spell-mastery` although they offer spells of different levels. The app shows them as two fields and counts the changes after a rest over the whole list (API 1.53), so a Long Rest replaces one of the two spells.

Before version 1.12.0, two choices of a list could hold the same pick. The migration notes such ids in `data.doublePicks` of the character. They stay allowed, and every other double pick is refused, except of a repeatable entry.

A choice that changes after a rest can start to give a spell that another choice already holds, such as a land that brings a prepared spell. The held pick then stays valid, but the spell is not offered to a choice that does not have it. Two choices that both change after a rest cannot pick the same spell, with the exception below.

A choice whose rule has `"requiresRole": "spellbook"`, such as Spell Mastery or Signature Spells, may take a spell that another choice holds with another `grantAs`, such as a prepared one. The pick that holds the spell stays valid, whatever its level and whether it changes, but the spell is not offered to other choices. It may also take a spell that another source already gives with the same `grantAs`, such as a spell that a feat or subclass always prepares, and the feature then counts for that spell too. A spell that another choice with this rule already holds is still refused, and so is a double pick within one choice or list.

The same holds for a spell that arrives at a later level than the choice that holds it, such as a prepared spell of level 1 that the subclass always prepares from level 3. A source arrives at the level of its progression step or, for a choice in `choices` of an entry, at the `level` of the choice, but not before the entry that has it. When several sources give that entry, the earliest counts. Any other source of the same or an earlier level refuses the pick, so of two choices that share no list the later one is refused. A pick that itself changes after a rest gets this exception too.

### Species traits

Each trait of an SRD species is an entry of the type `feature` in `srd/entries/feature.json`, with the slug of the species in `data.species`, and with `data.level` when it comes later than level 1. The species grants it with `as: "species-trait"`, at a later level through its `progression`. On the printed sheet, this role puts a trait under the species traits and keeps it out of the class features. Choices, values, speeds, actions, and uses stay on the species, and point to their trait with `feature`.

The text of a trait stands twice, in the species and in the trait. The check `trait` of `npm run check:srd` requires that the paragraphs of the traits of a species are exactly the paragraphs of its text after the introduction, in both languages, and that each name equals its heading.

### What a content pack brings for this tab

A content pack that replaces an SRD entry loses nothing without the following. To get the same tab, it brings:

- `feature` and `list` on its choices. The spell choices of a class or subclass need `list` to get a pencil. Name the lists of the SRD, such as `wizard-prepared-spells`, so that the SRD features count for them.
- `change` and `changeCount` in `data.choiceRules`.
- `data.standardArray` and `data.primaryAbilities` on a class. A class of a pack replaces the whole SRD class, and the plugin does not fall back to the SRD table. Without `data.standardArray`, neither the scores nor the raise of the background are suggested, and the primary abilities are still marked. Without `data.primaryAbilities`, nothing is marked.
- `data.spellcastingFocuses` on a class, and `data.spellcastingFocus` on its focus items, see [Spellcasting Focus](#spellcasting-focus).
- `data.listChanges` on a feature that lets the character change more.
- `data.listLimits` on an entry that raises the limits of a choice. See [Rules that lock options](#rules-that-lock-options).
- The entries of the species traits, and their grants with `as: "species-trait"`.
- `feature` on its `data.actions`, and `data.recovers`, when it has its own.

A species in the older form, which grants the cantrip of an option and says with `option` and `replace` in `data.choiceRules` that it can be replaced, still gets the text of the option, but no pencil. In the newer form, the option opens a nested choice whose rule has `change` and `initial`. A character that was created with the older form has no stored pick. It gets one only at a migration, so a pack that moves to the newer form needs a release of this plugin after it.

### The steps of the choices

`create` and `change-choices` have the steps Class, Background, Species, Ability Scores, Equipment, Spells, and Details. A choice stands in the step of what brings it: the class and its features, the background, or the species. Four kinds stand elsewhere:

- The raise of ability scores of a background is in Ability Scores.
- Spells and the spellcasting ability are in Spells.
- Equipment is in Equipment.
- The languages of the character are in Species.

A choice that depends on proficiencies, such as Expertise, offers what the character has at that moment and gives the reason for each locked option. The preview beside the steps lists saving throws, skills, and proficiencies.

A choice that offers skills groups them by ability, a choice of only tools follows the [order of the list of tools](#order-of-entries), and a choice that gives proficiency or expertise lists what the character already has, with the origin. A choice of spells of a class, a subclass, or their features says in its description which ability casts them, by the same rule as [the tab Spells](#the-tab-spells). The spells of a feat and of a species have their own choice of the ability, or name it there.

The alignment is a required choice of the step Details, stored as `create#alignment`. The nine options and their texts are in `src/alignments.ts`. A finished character without an alignment stays valid. The migration moves one of the nine ids from `data.details.alignment` into the choice and leaves a typed text where it is.

### Suggestions

`options` suggests picks, and the player takes them over with one button. A class suggests with these fields:

| Field | Suggestion |
|---|---|
| `data.standardArray` | The six scores of the standard array, from the table "Standard Array by Class". With point buy the same scores, with rolled scores the rolled numbers in the same order of abilities. The raise of the background goes to the highest of them. All six abilities are needed, else there is no suggestion |
| `data.primaryAbilities` | These abilities are marked as important |

An owner of a choice with `initial` in its rule, such as the High Elf, suggests that pick for a new character.

### The background tab

The tab "Background" shows what the background gives the character: the raised ability scores, the feat, the two skills, and the tool, also a picked one. Below, it shows the alignment, the further details of the person, the size category of the species, and the texts for personality, appearance, and backstory. A line is missing while its pick is open.

A background of a content pack needs nothing that is only for this tab. A line comes from the following, and without it only that line is missing:

- Ability scores: a choice of the type `assign` on the background.
- Feat: a feat that the background grants, or that a choice of the background picks.
- Skills and tool: a grant with `as: "proficiency"`, or a pick with `grantAs: "proficiency"`. The role `expertise` counts too. Equipment has no such role and is not listed.

### The notes tab

The tab "Notes" has the groups General, Organizations, Allies, and Enemies, each a text of its own. All are optional.

General is the bind `notes`, the one text that characters already had, so it stands there unchanged. The other groups are bound as `notes.organizations`, `notes.allies`, and `notes.enemies`. These ids are stored with the character and must not change.

Notes change no value and are not printed.

### Poisons, traps, and other types without a character

These entries belong to no character. They stand in the compendium and the book, and four of the types also in an [encounter](#hazards-in-an-encounter). The plugin gives their types a name and a schema, so that the SRD and content packs write them the same way. A type in the second list has no entry in the SRD, but the plugin still sets its name and its fields for content packs.

| Type | Entries | Fields of `data` |
|---|---|---|
| `item` with the tag `poison` | Poisons. The basic poison of the equipment chapter has the tag too, but stands with the gear, and the SRD names no `poisonType` for it | `cost`, `poisonType` (`contact`, `ingested`, `inhaled`, or `injury`), `conditions`, `conditionDuration` |
| `trap` | Traps | `threats`, `trigger`, `duration`, `depth`, `area`, `projectiles`, `object`, `higherLevels`, `conditions`, `conditionDuration` |
| `contagion` | Magical contagions | `creatureTypes`, `incubation`, `conditions`, `endedBy` |
| `curse` | Curses that are no item | `duration`, `conditions`, `endedBy` |
| `environmental-effect` | Environmental effects | `temperature`, `depth`, `altitude`, `saveInterval`, `difficultyIncrease`, `weightTolerance`, `conditions` |
| `vehicle` | Ships. A vehicle that an animal draws is an `item`, because a character can own it by weight and price | `kind` (`land`, `water`, or `air`), `cost`, `speedMph`, `crew`, `passengers`, `cargoTons`, `ac`, `hp`, `damageThreshold` |
| `table` | The rolled tables, see [Random tables](#random-tables) | `category`, `magicItem`, `spell` |

| Type only in content packs | Fields of `data` |
|---|---|
| `hazard` | The same as a trap, all optional. An `object` can have `vulnerabilities`, a list of damage types like `immunities`. |
| `siege-equipment` | `size`, `ac`, `hp`, `damageThreshold`, `immunities`, `cost`, `range`. The compendium shows the price, `ac`, `hp`, `damageThreshold` and the two distances of `range`. How to load, aim, and fire it can be `actions` |
| `blessing`, `charm` | `duration`, `charges`, `spells`. Uses that come back after a rest are `uses` |
| `bastion-facility` | `level`, `kind`, `cost`, `squares`, `buildDays`, `hirelings`, `activities`, `copies`, `sizes`, `orders`. The compendium shows `level`, `activities`, the price, `squares` and `hirelings`. The pack names its `activities`, see [Own properties and orders](#own-properties-and-orders). A character can build it in a [bastion](#bastions) |
| `bastion-rules` | The rules of a [bastion](#bastions): `level`, `turnDays`, `note`, `kinds`, `orders`, `events` |

A magical environment effect or a disease that a content pack brings uses `environmental-effect` or `contagion`, and the hazards of the rules glossary stay entries of the type `rule`.

- The saving throws, the damage, and the checks of an entry are its `rolls`, not fields of `data`. In the entry and in the compendium, a roll has the values of the lowest levels. `higherLevels` has what replaces them in an encounter, in steps of `minLevel` and `maxLevel`.
- `threats` says for which levels a trap is a `nuisance` or `deadly`. The build derives `severity` and `levels` from it, by which the compendium filters. A content pack writes these two itself, such as `"severity": ["deadly"]` and `"levels": ["1-4"]`.
- `trigger` and `duration` of a trap are texts in each language of the pack. The description also names them, because the app cannot read a text in several languages as a fact.
- The German SRD says that the effects of Cackle Fever and Sewer Plague last 1d4 days. The English SRD says that they start 1d4 days after the infection. `incubation` and the summaries follow the English text.
- A time span is `{ "amount", "unit" }` or `{ "dice", "unit" }`. Lengths are in feet, weights in pounds, and temperatures in degrees Fahrenheit.
- `conditions` are references to rules, and `endedBy` and `spells` to spells.

#### Hazards in an encounter

A game master can add entries of the types `trap`, `hazard`, `environmental-effect`, and `siege-equipment` to an encounter (API 1.60), also those of content packs. `hazards` in `pack.json` names the types, and `src/hazards.ts` answers what an entry is for one party. They give no XP and do not count towards the difficulty.

- **Ranges of levels.** They come from `threats`, or from `levels` when there are no `threats`, and from the rows of `higherLevels`. When the first of them is a row that starts above level 1, a range for the values of the entry comes before it. Ranges never overlap: each ends before the next one starts. An entry with fewer than two ranges offers no choice.
- **The range that counts** is the last one that starts at or below the level of the party, or the first one for a party below all of them. The level of the party is the average of its characters, rounded, and level 1 without characters. A range that the game master chooses counts instead.
- **Rolls.** `difficulty` of a row replaces the DC of every saving throw and of the check with the id `escape`. All other checks keep their DC. Each `damage` of a row replaces the dice of a damage roll with the same `damageType`, in their order, also in an attack. The whole dice are replaced, with a bonus in them, and a row cannot have one. Damage without such a roll becomes a roll of its own.
- **Data.** `depth` and `area` come from the row, `severity` and `levels` from the range. The hit points for the fight are `object.hp`, and `hp` of siege equipment.
- **Text.** The description shows the values of the range up to its heading "At Higher Levels" or "Auf höheren Stufen": the levels in the first line when there is one threat, `11 (2d10)`, `DC 13`, `10-foot-deep`, and `15-foot Cone`, and in German `11 (2W10)`, `SG-13`, `drei Meter tief`, and `Kegel von 4,5 Metern`. The average comes from the table under the heading if it names one, and is otherwise rounded down. A DC changes directly before a saving throw, and elsewhere when it is that of the check `escape`. A value that could belong to two rolls, of which only one changes, stays as it is.
- **Facts.** The app shows the lines `**Label:** value` at the head of a description in place of the facts of `entryViews`. When a description has such lines, the plugin adds Armor Class, hit points, damage threshold, depth, and area of effect to them.

Siege equipment and environmental effects are the same at every level.

### Bastions

A character owns a bastion through the holding of the app (API 1.56). The SRD has no bastions, so this repository has no rule and no number for them: without a content pack that brings the rules, no character has a bastion. The app keeps the bastion and its turns, `src/bastion.ts` only answers what is possible.

The rules are one entry of the type `bastion-rules`. The facilities do not refer to it. Both only use the same slugs, so the facilities of another pack fit too. If a character may use several such entries, the first one counts.

```json
{ "type": "bastion-rules", "data": {
  "level": 3, "turnDays": 10,
  "kinds": [{ "id": "tidal", "name": { "en": "Tidal Facilities" }, "counts": [{ "level": 3, "max": 1 }, { "level": 8, "max": 2 }],
    "sizes": [
      { "id": "nook", "name": { "en": "Nook" }, "squares": 6, "cost": { "amount": 40, "currency": "gp" }, "days": 10 },
      { "id": "hall", "name": { "en": "Hall" }, "squares": 20, "cost": { "amount": 90, "currency": "gp" }, "days": 25,
        "enlarge": { "cost": { "amount": 60, "currency": "gp" }, "days": 20 } }] }],
  "orders": [{ "id": "polish-glass", "name": { "en": "Polish Glass" }, "yields": [{ "money": "2d4", "times": 10, "currency": "gp" }] }],
  "events": ["dnd-2024:table:tide-news"]
} }
```

| Field of the rules | Meaning |
|---|---|
| `level` | The character level from which there is a bastion. With several classes it is the sum of their levels |
| `turnDays` | The days of one turn |
| `note` | A text that the app shows when the player adds a facility |
| `kinds` | The families of facilities. `counts` says how many the bastion may have from which level: the entry with the highest `level` that the character has reached counts, and below the first one it is 0. Without `counts` there is no limit. `copies` is how often it may have the same facility, 1 without it |
| `sizes` of a kind | From the smallest to the largest. `cost` and `days` are for a new facility, without them it is free or there at once. `enlarge` is for the step from the size before, and without it there is no such step |
| `orders` | What a facility does. Without `days` an order takes one turn. `level` is the character level that it needs. `yields` are an `entry` with a `count`, `money` with `times` and a `currency`, or a `text` |
| `events` | The [random tables](#random-tables) of the events of a turn, as whole ids |

A facility names its `kind`. The app does not offer a facility without a `kind`, or with one that the rules do not have.

- **Sizes.** `sizes` lists the sizes of the kind that it can have, each with its own `cost`, `days`, and `enlarge` if they differ from the rules. Without `sizes` it can have every size whose `squares` are not above its own `squares`. A facility that comes in only one size needs `sizes` with that one, such as `"sizes": [{ "id": "hall" }]`: with `squares` alone the smaller ones are offered too. `cost` and `buildDays` of the facility are the price and the time of its smallest size. A facility that leaves out a size in between needs its own `enlarge`, because the one of the rules starts at the size left out.
- **Orders.** Each slug of `activities` is an order of the rules. The facility changes one with an entry of the same `id` in `orders`, or offers several variants of it with other ids and the slug in `activity`. A variant takes from the order of the rules what it does not say itself. `sizes` limits it to these sizes. An order needs a name from the rules or the facility, because the plugin cannot read the names in `facets`. Without one it is left out.
- **Requirements.** The facility is locked, with the reason, below its `level` and while the character does not meet the `prerequisites` of the entry. `data.prerequisiteNote` is for what no field can express. The bastion shows it with the hint that nobody checks it, and it locks nothing.

A facility with `prerequisites` costs the server about 0.25 MB at level 20 and one without them 0.15 MB, on top of 10 MB for the first one with `prerequisites`. So 60 facilities that all have some need 25 MB, see [The memory limit of the server](#the-memory-limit-of-the-server).

Money in this data has a whole `amount` and one of the currencies `cp`, `sp`, `ep`, `gp`, and `pp`. The schema describes the fields. Check the pack against it: `lorewyrm pack validate` does not, and one wrong value, such as an unknown currency, makes the app refuse the whole bastion. The schema cannot check whether a `kind`, a size, or an order exists in the rules: the plugin leaves out what refers to nothing. `fixtures/content-packs/dnd-2024-bastions` holds an invented pack with all of it.

### Random tables

Every table of the SRD that is rolled is an entry of the type `table` in `srd/entries/table.json`, so the game master can roll it in the compendium, in the book, and for a fight (API 1.54). A table that is a choice of the character stays in that choice. In the SRD that is only Standard Languages.

- `rollTable` holds `dice` and `rows`. A row has `when`, a total or a range, and `results`. A row says what the row of the SRD says, as plain text without Markdown. Where a row is an entry of the pack, such as a monster, a species, or a generated [magic variant](#magic-variants), the result is that `entry`, with a `count` for several of them, so it goes into the loot with one click. The rowboat of the Robe of Useful Items stays text, because the row gives its length.
- The ranges are those of the English SRD. The German SRD sorts several tables by the German words, so its numbers differ, and the 13-card column of the Mysterious Deck has misprints. One `when` counts for both languages, and the German text of a row is matched by its meaning.
- A roll that a row names, such as `Roll 1d4 to determine`, stays in the text of the row. It is a sentence, not a table. The same goes for the list of results in the trait Gibbering of the Gibbering Mouther: it stays in the text of the monster.
- The book offers Roll only for a table whose entry its section links. So the die in the head of each table is a hand-written link, in both languages, in the chapter files and in the descriptions of the items and spells: `| [1d100](entry:dnd-2024:table:trinkets) | Trinket |`. A table printed in halves links only the first die. Teleportation Outcome links the familiarity of each rolled row.
- `category` says what the table decides: `treasure`, `creature`, `event`, `effect`, `place`, or `property`. The SRD has no table of `event`. `magicItem` and `spell` name the entry whose text prints the table.

A content pack writes its tables the same way, with the type `table`, a `rollTable`, and a `category`. It can use a category of its own and labels it in the facet `category` of the type `table` in its manifest.

`src/random-tables.test.ts` compares the tables with the printed ones in both languages. For the tables that the German SRD prints with other numbers, it compares the German rows without their numbers.

### Relationships

The compendium shows on an entry what it belongs to, and what belongs to it (API 1.39). `facets` in `pack.json` name the type that a field refers to, and `entryViews` list the relationships of a type. A reference is a slug or a whole id `<system>:<type>:<slug>`.

| Field of `data` | On the entry | On the entry that is named | In the SRD pack |
|---|---|---|---|
| `class` of a subclass | Class | Subclasses | maintained |
| `alwaysPrepared` of a subclass | Always prepared spells | Always prepared by | derived: the spells that the subclass or a feature that it grants gives with `as: always-prepared`, also in options of choices, so Circle of the Land lists the spells of every land |
| `class` of a feature | Class | Features | maintained |
| `subclass` of a feature | Subclass | Features | maintained |
| `species` of a feature | Species | Traits | maintained |
| `level` of a feature | Level | | maintained |
| `school`, `level` of a spell | School, Level | | maintained |
| `classes` of a spell | Classes | Spells | maintained |
| `category` of a feat | Category | | maintained |
| `prerequisites` of a feat | Prerequisite | | derived from `prerequisites` of the entry |
| `feat` of a background | Feat | Backgrounds | derived: the granted feat |
| `skills`, `tools` of a background | Skill Proficiencies, Tool Proficiency | Backgrounds | derived: the skills and tools granted with `as: proficiency`, not a chosen one |
| `masteryRule` of a weapon | Mastery | Weapons | derived: `weapon-mastery-<mastery>` |
| `ammunition` of a weapon | Ammunition | Weapons | maintained |
| `base` of an item | Kind | Variants | maintained |
| `poisonType` of an item | Poison type | | maintained |
| `conditions` of an item, a trap, a hazard, an environmental effect, a contagion, a curse | Conditions | Poisons, Traps, Hazards, Environmental Effects, Magical Contagions, Curses | maintained |
| `severity`, `levels` of a trap, a hazard | Severity, Levels | | derived from the `threats` of a trap. The SRD has no hazard of this type |
| `creatureTypes` of a contagion | Creature types | | maintained |
| `endedBy` of a contagion, a curse | Ended by | Ends magical contagions, Ends curses | maintained |
| `spells` of a blessing, a charm | Spells | Blessings, Charms | none in the SRD |
| `kind` of a vehicle | Kind | | maintained |
| `level` of a bastion facility | Level | | none in the SRD |
| `activities` of a bastion facility | Orders | | none in the SRD |
| `category` of a table | Category | | maintained |
| `magicItem`, `spell` of a table | Magic Item, Spell | Random Tables | maintained |
| `attunementClasses` of a magic item | Attunement by | Magic items | derived: the classes in `attunementBy` |
| `base` of a magic item | Variant of | Variants | generated, see [Magic variants](#magic-variants) |
| `baseWeapon`, `baseArmor`, `baseAmmunition` of a magic item | Weapon, Armor, Ammunition | Magic variants | generated |
| `ability` of a skill, a tool, a proficiency | Ability | | maintained |
| `category` of a rule | Category | | maintained |

Monsters and languages have no relationship, and armor only shows the other side: nothing in their data refers to another entry by its id, monsters name gear and skills only as text, and the compendium shows their attributes already. Classes and species only show the other side.

The keys of `prerequisites` are `level-<n>`, `<slug>-feature` for a feature, `<ability>-<min>`, and `<ability>-or-<ability>-<min>`. Other prerequisites have no key.

The build also changes this in the SRD pack. The book keeps the maintained text.

- A feature with `level` gets the tag `level-<n>`, by which the list of features is grouped.
- The first line in italics of the description of a spell and of a feat is left out, because the relationships say the same.
- The name in bold italics at the start of the description of a curse is left out, because it is the title of the entry.
- A trap gets `severity` and `levels` from its `threats`.
- The description of a class and a subclass gets a table of its features by level at the end, with a link to each. The features of the subclasses stand only at the subclass. The rows of a class are those of its class table in the book, so they also name the subclass, an Ability Score Improvement, the Epic Boon, and a feature that comes again, such as a second Expertise. The section of the class in the book has the slug of the class. The build stops when the table of the book lacks a feature at its level. The rows of a subclass come from its feature entries.
- A background gets `display.abilities`, the abilities of its `assign` choice as flags, which the compendium shows as Ability Scores.

A content pack gets none of this from the build. It writes the fields into its entries itself, and also:

- the tag `level-<n>` on a feature with a level
- no line in italics with the category at the start of the description of a spell or a feat
- `display.abilities` on a background
- the table of the features by level in the description of a class or a subclass, if the reader should see the levels there. The relationship Features names or counts the features without their level
- labels for keys of `prerequisites` of its own, in `facets` of its manifest
- in the description of a background, the same labels in bold as the SRD, such as `**Skill Proficiencies:**`, so that the app does not show a line twice

The schema requires `level`, `school` and `classes` of a spell, `class` of a subclass, `category` of a feat, and `skills` of a background. A background also needs `feat`, unless the feat is chosen, and the schema cannot check that. A feature with a level needs a class, a subclass or a species, and a feature of a subclass needs `class`, so that the filter by class finds it. It has no level when it is an option to choose.

### The printed sheet

`sheet.print` in `pack.json` has two pages, arranged like the character sheet of 2024. The second page holds the spells next to equipment and languages, so a spellcaster needs no third page. The app never prints more pages than the layout has.

Class features, species traits, and feats print their `summary` after the name. A species trait is printed only when it is an entry with the role `species-trait`, see [Species traits](#species-traits), so a species of a content pack without such entries has an empty block. The explanations of the chosen weapon masteries stand below the attacks. The advantages on saving throws have a labelled line below the languages on the second page. The traits, feats, and items that give them stand on the first page.

When a list does not fit its block, the app uses empty space of the blocks above and below, then a smaller text, and only then shortens the short texts. So the blocks have the heights that a character of level 10 needs. At level 20, some classes with many features or feats get shortened texts, more often in German. So does a character of level 10 whose armor prints hints below the class features, such as a missing training. A part with a `height` in `pack.json` never gets more than that, so give it the room that its longest text needs.

`npm run check:print` checks this for characters of level 10 and 20 of every class, with eight magic items more than they start with, and at level 10 also in plate armor with a shield, and with six of the magic items worn. Four characters of level 10 with two classes are checked too. They have more features than one class, so their texts may be shortened. What the magic items change stands below the proficiencies. It needs Chrome or Chromium, or `CHROME_PATH` set to its program. CI runs it with the Chrome of the runner. It writes the sheets as PDF to `tools/print/obj/`. It fails when a block has no room for its content, when a text of a level 10 character without armor hints is shortened, or when a sheet does not have two pages.

The npm packages do not contain the print view of the app. The check follows the rules in the section "Print" of the README of `@lorewyrm/plugin-api`, with its own fonts, margins, and spacing. It shows whether the blocks have the right sizes, not how the app draws them. Print a character in the app to see that.

### Order of entries

The lists of entries follow the tables and headings of the SRD. `entryViews.<type>.groups` and `sort` in `pack.json` say it once for every list of the app: the choices of the steps, adding an item, the compendium, and the shop. A content pack only brings `tags` and `data`:

| Type | Groups, by the tags | Order inside a group |
|---|---|---|
| `weapon` | `simple` or `martial` with `melee` or `ranged` | Alphabetical |
| `armor` | `light`, `medium`, `heavy`, `shield` | `data.baseArmorClass`, then `data.cost.amount` |
| `tool` | `artisan-tools`, `other-tools`, `gaming-set`, `musical-instrument` | Alphabetical |
| `item` | `gear`, `ammunition`, `tack`, `poison` | Alphabetical |
| `spell` | `cantrip`, `level-1` to `level-9` | Alphabetical |
| `feat` | `origin`, `general`, `fighting-style`, `epic-boon` | Alphabetical |
| `language` | `standard`, `rare` | `data.tableOrder`, which only Common has, then alphabetical |
| `magic-item` | The nine categories | Alphabetical |

An entry without the tags of a group stands at the end of the list. A weapon of a content pack needs both tags, `simple` or `martial` and `melee` or `ranged`: with only one it stands there and has no kind. `sort` compares `data.cost.amount` as a plain number, without the currency, so a content pack gives the price of armor in GP. Alphabetical means the names in the language of the user. Groups have one order in every language, that of the English SRD, also where the German tables order the groups by their German names.

`entryTypes` in `pack.json` names every type, in the order of the chapters of the SRD, such as for the tabs of the shop. The shop and the loot keep an order of types of their own. The types of the [list above](#poisons-traps-and-other-types-without-a-character), which the app does not know, have an `icon`. The others have none, so the app shows its own.

`src/book-order.test.ts` compares these views with the tables and headings of `srd/book/`.

### A higher start level

A character who is created above level 1 (`character.startLevel`, API 1.57, up to level 20 with `maxStartLevel`) gets what the table Starting Equipment at Higher Levels of the SRD names. `src/higher-start.ts` holds the table, and a test compares it with the book.

- `deriveStats` sets `values.experience` to the XP of the start level. A value that the player edited on the sheet wins.
- From level 5, the equipment step asks for the result of 1d10 with the choice `create#starting-gold`, a table that the player rolls on or picks a row of. The fixed amount is in the shop at once, the amount of the row as soon as it is stored. Both are in the purse of `deriveStats`.
- For each rarity of the row, the step asks for the magic items with the choice `create#magic-items-<rarity>`. It offers every entry of the type `magic-item` with the tag of the rarity, also of content packs. The entries that stand for [magic variants](#magic-variants) are left out. Those of the SRD are in the generated `src/collective-items.json`. Those of a content pack are the entries that an offered item names in `data.base`. To find them, the step reads the offered items that are not in the generated `src/magic-item-ids.json`, which has the ids of the SRD items. It reads at most 400 of them, because each counts towards [the memory limit of the server](#the-memory-limit-of-the-server). Of more items it reads evenly spread ones, so it can miss an entry with few variants. A test fails when one of the two files does not match `srd/entries/`. After a change there, run `npx vitest run tools/compendium/collective-items -u`.
- The picked items join the starting inventory. Picked armor and shields are worn instead of those of a package or bought ones. An item that requires attunement works once the player attunes to it.
- The rule option `starting-magic-items` is on by default. A game master who switches it off gives no magic items. A character keeps the items that it already had. The gold does not depend on the option.
- Up to the start level, the character takes exactly the number of the table. A finished one can have fewer.
- Like a purchase, a changed pick also reaches an inventory that the app has stored, see [The shop](#the-shop).

### The shop

In the step `equipment` of `create` and `change-choices`, the player spends the money of the character on weapons, armor, tools, and gear. The hook `options` returns the shop, and `deriveStats` builds the purse with the same function, there also with the `currency` grants of items that only the inventory brings.

- The budget is every `currency` grant of the character, such as the coins of the packages of class and background, and the gold of a [higher start level](#a-higher-start-level).
- An entry of one of these types is sold when it has `data.cost`, and every element of `data.bundles` is an offer of its own. Entries of the type `magic-item` are not sold. The *Potion of Healing* and the two *Spell Scrolls* of the gear table are, because they have entries of the type `item`. An entry without `cost` is not sold either: the Spellbook, which has none in the SRD, and an item with `varies`, such as the Holy Symbol, whose forms are entries of their own with a price. The shop does not offer mounts, ships, food, and services: they are monsters, vehicles, or have no entry. It sells saddles, feed, and the vehicles that an animal draws. `src/shop.ts` names the sample poisons of the gameplay toolbox, which are not sold, because the SRD leaves it to the game master where a character gets them. A poison of a content pack is sold when it has `cost`.
- An entry of a content pack with a price that the shop must not sell has `data.unsoldPrice` in place of `cost`, with the same `amount` and `currency`. The app shows it as the price of a weapon, armor, a tool, or an item. In the inventory it stands among the notes, because the column for the price reads only `cost`. An entry with `unsoldPrice` cannot have `cost` or `bundles`.
- A weapon mastery choice offers every weapon that fits its type and tags, with `cost`, with `unsoldPrice`, or without a price. Where a character gets such a weapon is up to the game master.
- A purchase is stored as an entry of the character with the role `purchased`, without its price. It joins the starting inventory, and gives no proficiency.
- The starting inventory holds until the app stores the inventory, which it does on the first change on the sheet. The plugin never changes a stored one. When the player changes the choices of a finished character, the app compares the starting inventory before and after, and applies the difference to the stored one. So a purchase, a return, and another starting package reach it.
- In the starting inventory, bought armor and shields are worn instead of those of a package. Armor that a character has with the role `equipped` stays worn. Bought weapons are equipped.
- The app and the server check that the money suffices.
- A value that the player edited on the sheet wins, so an edited coin value hides what purchases take from that coin, and the budget of the shop does not read it.

The step gives no equipment for free next to the shop: `options` offers no entries for it. Its `entries` filter only keeps armor and weapons that a character of an earlier version equipped there, so that they can be seen and removed.

### Crafting

A player asks the app what it takes to craft an item. The hook `crafting` in `src/crafting.ts` answers with the material, the days, the helpers, and each requirement with whether the character meets it. The app takes the money and counts the days. An entry without a recipe cannot be crafted.

- **Nonmagical items.** Half of `cost`, or of `unsoldPrice`, rounded down to a CP, and one day per 10 GP of the whole price, rounded up. For `bundles`, one recipe makes the first bundle, and the note names the others. An item without a price, such as the Spellbook, has no recipe.
- **Tools.** The character needs proficiency with a tool whose `data.crafts` fits the item, and that tool in the inventory. When several fit, the ones with proficiency count. An item that no tool names is possible: the requirement says that the game master determines the tool, and nothing checks it.
- **Spell Scrolls.** `data.scrollLevel` chooses the row of the table. A cantrip, a prepared spell, or one that is always prepared counts. A spell that is only in the spellbook does not. The recipe has no helpers, because the SRD names none.
- **Who crafts it.** An item with `craftedBy` asks first whether the character is one of those who can craft it, in front of the other requirements of the recipe.
- **Magic items.** `data.rarity` chooses the row of the table. The character needs Arcana, a tool of the category, and every spell in `data.casts`. A magic weapon or armor needs a tool that also makes its base. If none of the category does, such as for a shield, the game master determines the tool. An item with an open base, such as a Flame Tongue, needs proficiency with one of the tools of the category. The whole price of the base is part of the cost, and the note names the lower cost for a character who crafts the base. An Artifact and a collective entry with several rarities have no recipe.
- **Consumables.** A potion, a scroll that is no Spell Scroll, and an item with `consumable` need half the cost and half the days, rounded down.
- **Helpers.** One other character can help when the work takes more than a day. The note says that the game master can allow more.

| Field of `data` | Entry | Meaning |
|---|---|---|
| `crafts` | `tool` | Filters for the nonmagical items that the tool makes, in the form of the [plugin API](https://www.npmjs.com/package/@lorewyrm/plugin-api) with `types`, `tags`, `anyTags`, `ids`, and `exceptIds`. An item that names one of the `ids` as its `base` fits too |
| `craftsMagic` | `tool` | The categories of magic items that it makes, such as `ring` |
| `crafting` | every type that can be crafted | A fixed `cost` and `days` in place of the general rule, such as for the Potion of Healing |
| `scrollLevel` | every type that can be crafted | The level of the spell on a Spell Scroll, 0 for a cantrip |
| `craftedBy` | every type that can be crafted | Who can craft it, when not every character can: `creatures`, a text in each language that follows "Crafted only by:", and `ids`, the entries such as a species or a feature of which the character needs one. Without `ids`, or with an empty list, nobody at the table can. The variants of a collective entry take it over |
| `consumable` | `magic-item` | `true` halves cost and time. Potions and scrolls do not need it |
| `pieces` | `magic-item` | How many pieces one recipe makes, 1 without it |
| `casts` | `magic-item` | The ids of the spells that the item lets its user cast |
| `baseItem` | `magic-item` | The id of the nonmagical item that the item incorporates. Weapons, armor, and ammunition have `baseWeapon`, `baseArmor`, and `baseAmmunition` |

An SRD item has a `baseItem` only when its text calls it by the name of the equipment in both languages and neither material nor size contradict, such as a Horn of Blasting, which is a Horn. A staff that is a Quarterstaff has a `baseWeapon`, which the build adds, see [Spellcasting Focus](#spellcasting-focus).

The host finds entries only by id, so `src/crafting.ts` lists the tools of the SRD. A tool of a content pack counts once the character is proficient with it or carries it. A tool or item of a content pack that replaces one of the SRD keeps the fields that it does not bring. To drop one, name it in `omits`, such as `"omits": ["data.crafts"]`. `src/crafting.test.ts` compares the data of the tools with their text and the terms with the tables of the book.

### The inventory

The tab "Inventory" shows the kind, the weight, the price, and short notes of an item. The app reads them from the entry, through `entryViews` in `pack.json`, so an entry of a content pack has to bring them itself. A replaced SRD entry does not inherit them.

Above the items stands the carried weight of the carrying capacity. The app adds up the weights of the rows. Coins and items without `weight` do not count, and neither do bullets, because the SRD sells two kinds with different weights. The plugin calculates the capacity as `values.carryingCapacity`: the Strength score times 15 pounds for a Small or Medium character, 7.5 for Tiny, 30 for Large, 60 for Huge, and 120 for Gargantuan, rounded down. A species without a size counts as Medium. All weights in the data are pounds, and the app converts them.

An equipment pack names its parts in `contents`, a field of the entry in the plugin API (1.36), and the app offers "Unpack" at it. The starting inventory of a character holds the parts instead of the pack, times the number of packs, added to the same item from class and background. It goes one level deep, like "Unpack": a part that is a pack stays one item. A pack with a part that the plugin does not find stays one item too. A bought pack is unpacked the same way. An inventory that the app has stored is never changed. An entry of a content pack with `contents` works the same way, and one that replaces an SRD pack needs `contents` of its own.

The SRD pack has an entry of the type `rule` with the SRD text for each weapon property, `dnd-2024:rule:weapon-property-<slug>`, and one for the range. The book shows them in the chapter on equipment.

The app shows the kind, the price, and the notes only for an entry with `data`, at least `{}`. The build adds an empty `data` to the items of the SRD pack that have none. A content pack has to write it itself.

The kind comes from the tags:

| Type | Tags, one of them |
|---|---|
| `armor` | `light`, `medium`, `heavy`, `shield` |
| `weapon` | `simple` or `martial`, and `melee` or `ranged` |
| `item` | `gear`, `ammunition`, `tack`, `poison` |
| `tool` | `artisan-tools`, `musical-instrument`, `gaming-set`, `other-tools` |
| `magic-item` | `armor`, `potion`, `ring`, `rod`, `scroll`, `staff`, `wand`, `weapon`, `wondrous-item` |

| Field of `data` | Meaning |
|---|---|
| `cost` | The price as `{ "amount", "currency" }` with `cp`, `sp`, `ep`, `gp`, or `pp`. The shop sells for it |
| `unsoldPrice` | A price in the same form that the shop does not sell for, of a weapon, armor, a tool or an item. Without it and without `cost`, no price is shown |
| `weight` | The weight of one piece in pounds, as a number. Without it, no weight is shown |
| `baseArmorClass`, `armorClassBonus`, `strength`, `stealthDisadvantage` | The notes of armor |
| `range` | The notes of a weapon: normal and long range |
| `display.damage` | The damage of a weapon as a flag of dice and type, such as `{ "1d8-slashing": true }`. The view has labels for every damage type of the SRD with `1` or with one to four dice of d4, d6, d8, d10 or d12. Other damage can be given as a text |
| `display.properties`, `display.mastery` | The same as `properties` and `mastery` of a weapon, as flags such as `{ "light": true }`. The app cannot show a list. A property or mastery without a label in the view can be given as a text, which is shown as it is. The text of a property appears only in the rows of the inventory and the shop. The page of the weapon reads `properties`, see [Own properties and orders](#own-properties-and-orders) |
| `display.versatileDice` | `versatileDice` as a flag, so that German shows `1W10`. The view has labels for one to four dice of d4, d6, d8, d10 or d12. Other dice can be given as a text |
| `display.rarities` | Only for an item with several rarities or with `rarity-varies`: all of them as flags |
| `display.spellcastingFocus` | `spellcastingFocus` as flags, see [Spellcasting Focus](#spellcasting-focus) |
| `attunement` | `true` if the item requires attunement |
| `attunementBy` | Who can attune, when not every creature can. As flags, the keys are ids of classes, species, or items, or `spellcaster`, and one that the character meets is enough. A text is shown as it is |

The view has labels for `attunementBy` keys of the classes of the SRD, `spellcaster`, the Dwarf, and the Belt of Dwarvenkind.

The plugin locks attunement while the character meets none of the keys:

- The id of a class, species, or other entry that is not an item is met if the character has that entry from something other than an item.
- The id of an item is met while another item of that id in the inventory requires attunement and is attuned.
- `spellcaster` is met by a class or subclass with `spellcastingAbility` that the character has, or by a spell that a trait or feature lets the character cast. A spell from an item, or one that is only written in a spellbook, does not count. A subclass of a content pack that casts spells needs `spellcastingAbility`, unless its features grant spells that the character can cast.

A text, or an object without a key set to `true`, gives no lock.

The build derives `display` and the fields of the [relationships](#relationships) of the SRD pack from the entries in `srd/entries/`, so they do not hold them. A content pack writes them into its entries, derived from the other fields.

#### Own properties and orders

A content pack names a weapon property or a bastion order of its own in `facets` of its manifest, and lists the slug in `data.properties` or `data.activities`:

```json
{ "type": "weapon", "key": "properties", "label": { "en": "Properties", "de": "Eigenschaften" }, "values": { "tide-bound": { "en": "Tide-Bound", "de": "Gezeitengebunden" } } }
```

The plugin labels the SRD properties. A magic weapon needs the same facet with the type `magic-item`. An order has no label from the plugin. A [bastion](#bastions) needs the name of an order also in `bastion-rules` or in the facility.

The page of an entry shows these names. A slug without a name is shown as it is. When the description of the entry begins with facts of its own, such as `**Properties:** Tide-Bound`, the page shows those in place of the properties and of all facts from `entryViews`. The relationships, and so the orders, stay. The app also takes a paragraph in bold for such a fact when it follows a short first paragraph, such as `**Tide-Bound.** It floats.` The cards of the choices and the tab "Actions" do not know the names of the pack and show the slug of an own property. A row of the inventory or the shop shows only the properties that the view labels, so an own property is missing there. A text in `display.properties` is shown in the row as it is, in one language.

### Magic items

A magic item changes values only while it works: it is equipped and, with `attunement: true` in its `data`, also attuned. Its effects are data of the item. The plugin does not know any magic item by its id, so an item of a content pack works the same way.

| Effect | How the item gives it |
|---|---|
| An ability score of at least a number, such as "your Strength is 19" | A grant of the value of the ability, such as `str`, with `mode: "min"`. It does not lower a higher score |
| A higher ability score with a limit | `ability-increase` in `data.valueRules` |
| A bonus to Armor Class, saving throws, skills, spells, or the Proficiency Bonus | `bonus` in `data.valueRules`. Of the variants of one item, which have the same `base`, only the highest counts, because a character cannot attune to two copies of an item |
| Advantage that always applies | `advantage` in `data.valueRules`, or `save-advantage` for saving throws that no roll shows |
| A proficiency or a language that ends with the use of the item | `proficiency` or `language` in `data.valueRules`. Do not use a grant of the entry: it would stay when the item is taken off |
| A bonus to the save DC or the spell attack for the spells of one class | `spell-bonus` in `data.valueRules` |
| A die for initiative | `initiative-die` in `data.valueRules` |
| Disadvantage on attack rolls with other weapons | `other-weapons` in `data.valueRules` |
| An effect that needs attunement to another item too | `attunedWith` at the rule in `data.valueRules`. For a grant, a rule of the kind `grants` |
| A sense, a speed, a resistance, or an immunity | A grant of the value, as in [Senses, defenses, and proficiencies](#senses-defenses-and-proficiencies) |
| Armor Class only without armor or shield, or a formula for it | `data.armorRules`. Of all formulas that are allowed, the best counts |
| Armor or a shield that everyone is trained with | `data.trained: true` |
| Charges, and what they are spent on | `uses` and `actions`, see [Charges](#charges) |

An effect that holds only after an activation or in a certain situation stays text. When the game master chooses the kind of an item, such as the damage type of a Ring of Resistance, the effect is in the variant of each kind, and the collective entry has only the text.

An item that is equipped but not attuned keeps what it has from `baseWeapon` or `baseArmor`, so it is still a weapon or armor. A magic item with the category `rod`, `staff`, or `wand` also keeps its `spellcastingFocus`. The plugin leaves out everything else.

A character can attune to three items. A grant of the resource `attunement` with a higher `max` on an entry that is not an item raises this number, such as Use Magic Device of the Thief. An attuned item takes a place even when it is not equipped. Two copies of an item count once. When more items are attuned than there are places, the first ones in the inventory work. A number that the player set by hand for `attunement.max` counts instead.

The sheet names the source of each change in the section "Magic Item Effects", from `texts.itemEffects`. A value that the player set by hand is not in it. The section "Inactive Item Effects" in the tab "Inventory", from `texts.inactiveItems`, names each equipped item whose calculated effects do not count, with the reason.

#### Charges

An item with charges has a counter in the tab "Actions", at each action that spends them. The counter and the actions are there only while the item works. Up to ten charges are boxes, more are a number that the player can type.

The charges of the SRD items are in `action-rules.json` by the id of the item, as for every other limited use. A magic item that the table does not name takes what the table says for its collective entry in `data.base`, each of `actions`, `uses`, and `recovers` on its own. A content pack that replaces a variant has to keep `data.base`, or the charges are gone. An item of a content pack brings the same as `data`:

```json
"data": {
  "attunement": true,
  "uses": [{
    "resource": "charges.fogBell",
    "max": { "kind": "fixed", "amount": 7 },
    "regains": { "en": "Regains 1d6 + 1 charges daily at dawn.", "de": "…" }
  }],
  "actions": [{
    "id": "ring", "group": "action", "resource": "charges.fogBell", "charges": { "min": 1, "max": 3 },
    "text": { "en": "Fog fills a 10-foot Cube for each charge.", "de": "…" }
  }]
}
```

- **Regaining charges.** The app gives uses back only after a rest, and only a fixed number. Charges that come back at dawn or with a roll have `regains` in place of `recharge`: no rest changes them, the rule stands at the counter, and the player sets the counter by hand. Charges that never come back say so in `regains`. Without either of the two, or with both, the use is not read.
- **A rolled number of charges.** `max` is the highest number that the roll can give, and `regains` says that the player ticks off the ones that are missing.
- **Equal items.** Each copy has a counter of its own. Copies are counted per `resource` over the whole inventory, in its order, equipped or not. So two variants of one collective entry have a counter each too. The first copy has the key `<resource>`, the next ones `<resource>.copy2`, `<resource>.copy3`, and so on. With two copies in use, also of two variants, their number stands behind the names of the actions that spend charges. When the player gives a copy away, adds one before it, or sorts the inventory, a copy can take another place and with it another counter, because the app has no lasting id for a copy. This also holds for items with `recharge`, so a pack that has such items names the keys of the copies too.
- **Names.** The app takes the name of a counter from `values`. `pack.json` has one for the first four copies of each SRD item. A content pack names its own keys in `manifest.values`, also those of further copies. Without a name the sheet shows the key. A key has at most 64 characters, so leave room for the number of the copy. A copy whose key is longer shares the counter of the first one.

`npm test` finds an SRD item whose text names charges and that has no counter.

#### Rules of magic items

These rules of an invented Fog Drum need attunement to the drum. The resistance and the language also need attunement to its Fog Sticks:

```json
{
  "grants": [{ "type": "value", "target": "resistance.poison", "amount": 1, "mode": "set" }],
  "data": {
    "attunement": true,
    "valueRules": [
      { "kind": "initiative-die", "dice": "1d4" },
      { "kind": "proficiency", "entries": ["dnd-2024:tool:drum"] },
      { "kind": "language", "entries": ["dnd-2024:language:giant"], "attunedWith": ["dnd-2024:magic-item:fog-sticks"] },
      { "kind": "grants", "targets": ["resistance.poison"], "attunedWith": ["dnd-2024:magic-item:fog-sticks"] }
    ]
  }
}
```

- **Two items.** `attunedWith` names an item or the collective entry of its variants, never the item itself. The other item needs a place for attunement, but it does not have to be equipped. Write the rule on one of the two items, or it counts twice. While the other item is missing, the section "Inactive Item Effects" names it.
- **A die for initiative.** The app rolls one kind of dice per button. So the roll `initiative` keeps `1d20` in `dice`, its `text` and its mark show the extra die, and the tab "Actions" has a button for the die. The player adds the two results. `resolveRoll` rolls both and returns the sum. The dice of several items add up. Of the variants of one item, only the best die counts.
- **Other weapons.** The rule holds while the character is attuned to the item, even when the item is not equipped, because then another weapon is in use. An item without attunement has to be equipped. An Unarmed Strike and a spell attack are not attacks with a weapon. An attack that a spell or a feature makes with an equipped weapon is one. A request of `resolveRoll` does not say which weapon it belongs to, so two weapons with the same base and the same bonus count as the same there.
- **Spells of a class.** A spell that the character has from two classes has a line for each of them, with its ability and only its bonuses. A page in the spellbook does not count when another class prepared the spell. When only one class and a feat or a species give the same spell, the sheet shows the way with the higher save DC or attack bonus.
- **Proficiency.** What the character is proficient with anyway, or a language that they know, is not named as an effect of the item.

### Spellcasting Focus

An item says what it is a Spellcasting Focus for, and a class says which kinds it can use:

| Field of `data` | On | Meaning |
|---|---|---|
| `spellcastingFocus` | `item`, `tool`, `weapon`, `armor`, `magic-item` | A list. Each value is a kind or the whole id of a class whose spells the item serves. The kinds of the SRD are `arcane`, `druidic`, `holy`, and `instrument`. The Spellbook and the Hat of Many Spells name `dnd-2024:class:wizard` |
| `spellcastingFocuses` | `class`, `subclass`, `feature` | The kinds that the class can use: `instrument` for the Bard, `holy` for the Cleric and the Paladin, `druidic` for the Druid and the Ranger, `arcane` for the Sorcerer, the Warlock, and the Wizard |
| `baseWeapon` | `item`, `magic-item` | The whole id of the weapon that the item also is, such as `dnd-2024:weapon:quarterstaff` |

A kind of a content pack works as soon as an item and a class name it. A subclass or feature counts for its class.

A character has an item as a focus while it is in the inventory, also when it is not equipped. An item that requires attunement counts only while attuned, except a magic item with the category `rod`, `staff`, or `wand`, which is also a nonmagical focus. The section "Spellcasting Focus" in the tab "Inventory", from `texts.spellcastingFocus`, names each such item with the classes that it serves. It links to `dnd-2024:rule:spellcasting-focus`, which the plugin adds to `entries` of the sheet with the role `spellcasting-focus`. The attack of an equipped focus has a mark with the same rule. The plugin does not check whether a spell can be cast without a focus or its Material components.

An `item` with `baseWeapon` counts as that weapon: it can be equipped, attacks with it, and has the proficiency, the mastery, and the rules of it. In `srd/entries/` only the two focus staves name it, and the build adds the data, tags, and rolls of the weapon. The price, weight, and name stay those of the item. A content pack writes them into its entry, as for a [magic variant](#magic-variants): `baseWeapon`, `baseCategory`, `properties`, `mastery`, `versatileDice`, the rolls, and the tags. An entry of a book with the id of an SRD entry gets what it lacks of them from the SRD pack, so `baseWeapon` is enough there.

The build gives each magic item with the category `rod`, `staff`, or `wand` the `spellcastingFocus` `["arcane"]`, and a staff without a `data.magic.base` of its own the Quarterstaff as its base without a bonus. A content pack writes both into its items.

The row of the inventory shows the kind of focus from `display.spellcastingFocus`, the same list as flags. The views of `item`, `tool`, and `magic-item` in `pack.json` label the kinds of the SRD, and a content pack can give a text instead. The view of `item` labels the damage, property, mastery, and Versatile die of the Quarterstaff. For another weapon a content pack gives a text.

### The facts in the text of an item

The page of an item shows the facts at the head of its `description`, and the popover the first four of them with the summary. The app does not read `entryViews` for the popover. So the build puts a paragraph of facts before the description of every item in the SRD pack, one `**Label:** value` per line. The entries in `srd/entries/` and the book do not have it.

| Type | Facts |
|---|---|
| `weapon` | Category, damage, properties with range, ammunition, and Versatile die, mastery, weight, price |
| `armor` | Category, Armor Class, Strength, Stealth, weight, price |
| `item` | Weight, price. A poison also has its type, which replaces the line in italics. An item with `baseWeapon` has the facts of a magic weapon without a bonus |
| `tool` | Ability, weight, price. They replace the first line of the SRD text |
| `magic-item` | Type, rarity, attunement, and the weight if it is known. A [magic variant](#magic-variants) then has the facts of its base with the bonus, and the price. They replace the line in italics. The build stops when it cannot read that line, or when the line and `data.attunement` differ |

A dash stands for a value that the SRD does not have. A magic weapon or armor without a `weight` gets the one of the items that its `subtype` names, if all of them weigh the same.

A magic weapon that can be one of several weapons ends with a table of them, with links to their entries. The build reads them from `subtype`, and stops when it names an unknown item. A collective entry such as "Weapon, +1, +2, or +3" has no table, because it leads to its variants.

These fields of `data` in `srd/entries/` are only for the facts:

| Field | Meaning |
|---|---|
| `bundles` | How ammunition is sold: `count`, `weight`, and `cost` of a bundle, and `for` if there are several. `weight` of the entry is then that of one piece |
| `varies` | `true` if the weight and the price depend on the kind, such as for an Arcane Focus |

A content pack writes the facts into its descriptions itself.

### Magic variants

"Weapon, +1, +2, or +3" of the SRD stands for many items. A magic weapon, armor, shield, or ammunition in `srd/entries/` is such a collective entry when its `rarity` is a list and it has a `subtype`. The build writes an entry of the type `magic-item` for each item that the `subtype` names and each bonus, such as `dnd-2024:magic-item:dagger-1` for "Dagger +1". `tools/compendium/magic-variants.ts` does this, so the variants are not in `srd/entries/`. The first rarity of the list belongs to +1, the second to +2, and so on. The build stops when a variant would get the id of another entry.

A variant is `unlisted` (API 1.43): the compendium leaves it out of the list of all magic items, but search, filters, links, and the picker of the inventory find it. The collective entry leads to its variants.

A variant holds all its data itself and names its base only for what the character has from the base:

| Field of `data` | Meaning |
|---|---|
| `base` | The collective entry |
| `baseWeapon`, `baseArmor`, `baseAmmunition` | One of them, the whole id of the base. With `baseWeapon` the item counts as a weapon, with `baseArmor` as armor or a shield, which takes the place of other armor |
| `baseCategory` | The `category` of the base, because `category` of a magic item is that of the magic item |
| `bonus` | The bonus to attack and damage of a weapon or ammunition. The Armor Class of armor and shields already holds it |
| `properties`, `mastery`, `range`, `versatileDice`, `ammunition`, `baseArmorClass`, `armorClassBonus`, `strength`, `stealthDisadvantage`, `weight` | As for the base |
| `consumable`, `pieces` | As in the collective entry, see [Crafting](#crafting) |
| `cost` | The value of the rarity in the SRD plus the price of the base, in GP. Ammunition has none: the text names the price of ten, half the value of the rarity |

The rolls of a magic weapon have the bonus, and `data.weapon` in them is the id of the base. So proficiency and Martial Arts count as for the base, and so does a weapon mastery that was chosen for the base.

Ammunition of Slaying has a variant for each piece of ammunition and each creature type, such as `dnd-2024:magic-item:ammunition-of-slaying-arrow-dragons`. It has `baseAmmunition` and no `bonus`, so the schema does not ask for one: magic ammunition that has a bonus in its text but lacks it in its data is not reported.

Magic ammunition counts while it is equipped: the plugin adds the highest `bonus` to attack and damage of every equipped weapon whose `ammunition` is its base, on top of the bonus of the weapon, and marks the ammunition at the attack. The plugin does not count the pieces. An item of a content pack with these fields works the same way.

The other magic items in `srd/entries/` hold their effects as described in [Magic items](#magic-items). What the build needs to complete them is in `data.magic`, which is not in the pack. `tools/compendium/magic-kinds.ts` reads it:

| Field of `data.magic` | Meaning |
|---|---|
| `bonus` | The bonus to attack and damage of a weapon, or to the Armor Class of armor and shields |
| `extraDamage` | Damage that every hit adds, as a list of `dice` and `damageType`. Without `damageType` it is that of the weapon |
| `damageType`, `properties`, `range` | What differs from the base: another damage type, properties on top, another range |
| `without` | Fields of the base that the item does not have, such as `stealthDisadvantage`. Without `ammunition`, magic ammunition adds nothing |
| `proficientWith` | Ids of other weapons. Proficiency with one of them is enough |
| `base` | The id of the base, when the `subtype` does not name it |
| `kindsWithoutBase` | `true` when an item with bases also has a variant of each kind without a base, such as `dnd-2024:magic-item:ammunition-of-slaying-dragons`. Stored characters have these ids from the time before the variants with a base |
| `kinds` | The forms of an item with their own rarity or values, such as those of the Belt of Giant Strength, each with `slug`, `label`, `rarity`, `summary`, its own `grants` or `valueRules`, and optionally `name`, `rolls`, and `data`. `data` holds other fields of the kind, such as the spells that it `casts`. `rolls` replaces the rolls of the item, `[]` for none; without it the kind has them |

An item with one possible base stays one entry and gets the data of the base. For an item with several, such as "Weapon (Glaive, Greatsword, Longsword, or Scimitar)", the build writes a variant for each base, such as `dnd-2024:magic-item:vorpal-sword-longsword`.

An item has `kinds` when each of its forms is an item with its own rarity or values. A table that lists the result of a use, or charges, spells, patches, or beads, gives no kinds. The build writes a variant for each kind, such as `dnd-2024:magic-item:belt-of-giant-strength-hill`, and for an item with bases one for each kind of each base, such as `dnd-2024:magic-item:armor-of-resistance-chain-mail-fire`. The build stops when an item whose `rarity` is a list or `rarity-varies` has neither `kinds` nor a `subtype` that names its bases.

The variant of a kind keeps the paragraphs of the text that no heading gives to another kind. A heading is the `label` or the `name` of a kind in bold. A heading with fewer stars below it belongs to it, and a bold title above a table that is not of a kind ends it.

All these variants are `unlisted`, name the collective entry in `base`, and carry its effects. The collective entry of an item with `kinds` has none of the effects of its kinds, because it does not say which kind it is.

### Languages

Every character knows Common and chooses 2 languages. The free choices of its entries add to this number. The choice of everyone has the key `create#languages`, and each free choice keeps its own key and names its entry as `feature`, so it stands at that entry. They have no `list`: the app joins a list only in a step that does not pick an entry, and the languages are picked in the step Species.

The rules count the picks of all of them together. So each choice carries the locks, the reasons, and the questions for the whole, with the picks of the others counted, and it does not offer what another one holds.

A language entry says with a tag which table it is in:

| Tag | Meaning |
|---|---|
| `standard` | A standard language |
| `rare` | A rare language. The player needs a free choice or the rule option for it |
| neither | A player cannot pick it. The game master can give it |

An entry of any type can give languages in two ways:

| Way | How to write it | Effect |
|---|---|---|
| Free choice | A `pick` with `types: ["language"]` and no `grantAs` | It raises the number by its `count` and allows that many rare languages. It is a choice of its own in the step Species |
| Fixed language | A grant of an entry of the type `language` | The character knows it. It uses no pick and allows no rare language |

A free choice can name its languages with `ids`, `tags`, `anyTags`, or `exceptIds`. Then only these languages can fill its picks. With `ids`, its `count` goes down to the number of named languages that the player can still pick: a language without a tag, or one that the character already has from elsewhere, does not count. With `optional: true`, the player can skip its picks.

A `pick` with `grantAs`, with `options`, or with other types besides `language` stays an ordinary choice. It does not change the number. A choice of only languages without `anyTags` offers only languages with one of the two tags. A choice with other types, or with its own `anyTags`, may still show a language of a pack that has neither tag, but the server refuses it.

The rule option `rare-languages` is off by default. When the game master switches it on, each character can choose one rare language more if it fits the story. The number of languages stays the same. The app asks before such a pick. The exception exists once per character, over all levels.

The game master can also give a language to a finished character, or take it away. This is an addition of the kind `language`. It uses no pick.

Languages stay with the game master. The one kind that the player of the character can add to is `spellbook`, see [Spells added to the spellbook](#spells-added-to-the-spellbook).

Earlier versions stored all picks under `create#languages`. `migrate` hands the picks above 2 out to the choices that take them, rare ones first, and to the choices that need a pick before the ones that can stay open. A pick that no field can offer, such as Common, stays where it is.

A rare language of a content pack is locked and asks its question like one of the SRD, because the app sends the ids that it offers.

A content pack also follows these conventions:

- A spell pick with the tag `leveled` is limited by the value `maxSpellLevel` of the progression.
- A class or subclass with columns `spellSlots.level<n>` in its progression has `data.casterLevels`, see [Spells of several classes](#spells-of-several-classes).
- A progression step of a column choice holds only the increase.
- `level` in `progression`, `prerequisites`, and the rules in `data` is the level in the class in a class, a subclass, and every feature that comes through them, and the character level everywhere else, also in a feat that a class gives. See [Levels in several classes](#levels-in-several-classes).
- An entry without `data.armorRules` takes the rules of `armor-rules.json` for its id.
- An entry without `data.actions` or `data.uses` takes those of `action-rules.json` for its id.
- A weapon says `melee` or `ranged` in its tags. A melee weapon reaches 5 ft., with the property `reach` 10 ft. `data.range` is its normal and long range.
- A spell has `data.rangeFeet` when its range is a distance. Without it, the action shows `data.range`.
- A spell or feature of a pack that changes a range or the reach brings `data.valueRules`, see "Bonuses, ranges, and reach".
- A weapon with a mastery that the SRD does not have needs the entry `dnd-2024:rule:weapon-mastery-<slug>`, see "Actions and uses".

### Known spells

Each spell choice lists the spells that the character already has and that it could offer, with their origin. So a cantrip never stands at the prepared spells, and a spell of another class list is not shown. They do not count towards a choice. A content pack needs nothing extra for this:

- A spell is listed when an entry grants it or an earlier pick chose it, and only with a role, which is `as` of a grant or `grantAs` of a pick.
- A choice also lists the spells picked at another choice of the same step, unless both share a `list`.
- The origin is the nearest entry of the type `species`, `class`, `subclass`, `feat`, or `background` that leads to the spell. Without one it is the character sheet.
- The `from` of the choice decides, also with `maxSpellLevel` and the rules in `data.choiceRules`. So the tags of a spell must fit its `data.level`: `cantrip` for 0, else `leveled` and `level-<n>`.
- A spell that comes at a later level is not listed before that level.
- Choices with the same `list` show a spell once, at the first choice that could offer it.
- A choice that picks from the spells of a role, such as the prepared spells from the `spellbook`, does not list the spells of that role. They are its options.
- A step without a spell choice lists all spells of the character above its first choice, such as `spellcasting-ability`.
- A granted spell that a spell choice does not offer for this reason is shown there, locked.
- A granted spell that no spell choice of the step could offer, such as Thaumaturgy for a Tiefling Paladin, is not shown in that step. The step of its source and the sheet show it.

### Spells added to the spellbook

A Wizard can copy a spell that they found into the spellbook. The player of the character, and the game master, add it to a finished character as an entry of the kind `spellbook` (API 1.62, `ownerMayAdd`). The kind allows every spell with the tags `wizard` and `leveled`, also of a content pack. Its filter is fixed, so the app offers it to every character and shows every spell level. Cost, time, and the check of the copying are not part of the plugin.

- With a spellbook, the added spell belongs to the entry that has the book, so it has the class and the spellcasting ability of the Wizard. Every choice that picks from the spellbook takes it, with the usual limits, such as the spell level.
- It uses no pick. A later pick of the spellbook shows it as already known and refuses it. A pick that was made before stays valid, and the spell then counts once.
- When the player removes it again, a choice that still holds it reports an issue.
- Without a spellbook, the entry changes no value and no choice. The sheet still lists the spell, and it has its rolls.
- The entry gives nothing else. `grants` and `choices` of an added spell do not count.

### Choices of feats

A choice of a feat stands where the character gets the feat. It is in the step of the background, species, or class that brings the feat, and directly after the pick when the feat is picked in that step. At a level-up it is in the step Features. Its spells and its spellcasting ability stand in the step Spells, in both workflows, and its equipment in the step Equipment. A feat that the game master added, or that no background, species, or class brings, keeps the steps of other choices.

The plugin explains each of these choices: the feat and where it comes from, what it gives, and how much to choose. What it gives is the first of these:

1. The `description` of the choice.
2. The paragraph of the feat description that starts with the label of the choice in bold, such as `**Name.**`.
3. A sentence for the choice `spellcasting-ability`, or for `grantAs` of `proficiency`, `cantrip`, or `always-prepared`.
4. The description of the feat without its first line in italics.

A text without closing punctuation gets a full stop. The text is cut at 2000 characters, and how much to choose is kept.

A choice that offers skills shows them in groups by ability, and tools that it offers next to them by kind. The groups are made of the skills and tools of the SRD, so a skill or tool of a pack has a group only when the choice names it in `ids` or after the character picks it. Without a group it stands at the end. A choice of only tools has the [groups of the list of tools](#order-of-entries), which hold the tools of a pack too.

A choice with `grantAs: "proficiency"` lists what the character already has of the entries that its `from` describes, with the origin. With `ids`, these are only the named entries. A choice with only fixed `options` lists nothing.

## Release

A change of the package reaches the server only with a new version. To release:

1. Raise the version in `manifest.json`, `package.json`, and `package-lock.json`. `npm version <x.y.z> --no-git-tag-version` changes the last two.
2. Run `npm run snapshots`, and commit the new folder in `migrations/fixtures/`. It writes the characters of the release before, migrated with the built plugin. It never overwrites a file, and it writes nothing when a golden case or a migration fails.
3. Merge to `main`.

The workflow `release.yml` runs on every push to `main`. It ends without doing anything when the tag `dnd-2024@<version>` exists. Otherwise it does these steps, and a failed step stops all that follow:

1. The checks of the pull request: typecheck, build, tests, SRD check, and engine check.
2. It builds the package, writes it to a zip, and checks that production has the API version of the plugin and no higher version of the plugin.
3. It uploads the zip as a dry run, which also migrates what the server stores on trial.
4. It uploads the zip to production and checks that the server lists the version.
5. It makes the tag and the GitHub release with the same zip and `data.schema.json`.

A change of only the schema also needs a new version. Without one it is not published.

The upload needs the repository secret `LOREWYRM_PUBLISHER_SECRET`.

### When the run is red

The log is public, so it shows only ids, versions, statuses, and counts. For a failed golden case, it also shows the file and the name of the case, but not the expected and actual values. It counts the other lines of the CLI as hidden. To see them, sign in with your own account and run a dry run:

```sh
npm run build
npx lorewyrm upload . --target production --dry-run
```

After a temporary problem, such as a gateway timeout, re-run the failed jobs. A version that is already in production is reported as `unchanged`, so the tag and the release are still made. If the release step left a draft release behind, delete it by hand.

If GitHub refuses the tag because a newer commit on `main` changed a workflow file, re-running the job does not help. The run of the newer commit makes the tag and the release.

If the plugin has to change, merge the fix. After a successful upload, the fix needs a higher version, because the server rejects other content under the same version. There is no way back to an older version: release the old code as a higher version.

## Structure

| Path | Content |
|---|---|
| `manifest.json` | Id, version, and API version of the plugin |
| `src/` | The code, with `src/system.ts` as the entry point, and the unit tests |
| `pack.json` | Sheet, workflows, theme, and the other declarations of the pack. It holds no entries |
| `schema/data.schema.json` | The JSON Schema of the `data` of entries |
| `srd/entries/` | The entries, one file per type, such as `srd/entries/rule.json` for the rules |
| `srd/book/` | The chapters of the book, one folder per language, and the exceptions of the links |
| `srd/sources/` | The English and German SRD PDFs, their `source.yaml` files, and the SRD name lists |
| `srd/exceptions.yaml` | Known differences between the entries, the name lists, and the PDFs, each with a reason |
| `tools/srd/` | The Python check behind `npm run check:srd` and its tests |
| `tools/engine/` | The check of the memory limit behind `npm run check:engine` |
| `tools/print/` | The check of the printed sheet behind `npm run check:print` |
| `tools/compendium/` | The script that writes the SRD pack, the facts of the items, the assembly and the links of the book, and their tests |
| `tools/release/` | The scripts of the release and their tests |
| `compendium/` | The generated SRD pack. It is not in Git |
| `armor-rules.json` | Armor rules of features and feats. The entries hold the same rules, and a test compares the two |
| `action-rules.json` | Actions and limited uses of the SRD entries, and the general actions |
| `golden.json` | Cases with an input and the expected result |
| `migrations/fixtures/<version>/` | Finished characters of earlier releases |
| `fixtures/` | Test data |

## Edit an SRD entry

The files `srd/entries/*.json` are the maintained source of the entries. You edit them by hand.

1. Edit the entry in the file of its type. Keep one entry per line, and keep the lines sorted by id.
2. Change the English and the German text together.
3. Do not change the id of an entry. Stored characters refer to it. The one reason for a new id is in [Entries with another name in the books](#entries-with-another-name-in-the-books).
4. Run `npm run build`, `npm test`, and `npm run check:srd`.

If an entry and the PDF differ, the PDF wins. Correct the entry.

### The texts of entries and options

Every entry has a `description` and a `summary` in English and German, and so has every fixed option of a choice (in `options`, also of a nested choice). An option of a species needs no `description`, because the plugin writes its text, see [The texts of species options and languages](#the-texts-of-species-options-and-languages).

| Text | Where it comes from |
|---|---|
| `description` of an entry with a section in the SRD | The SRD text, word for word. The book takes it from the entry with `{{entry <id>}}` or `{{text <id>}}`. The SRD pack leaves out the first line in italics of a spell and a feat and the name at the start of a curse, and adds a table to a class and a subclass, see [Relationships](#relationships). To an animal that can be bought it adds the price and the carrying capacity, see [The text about a monster](#the-text-about-a-monster) |
| `description` of an entry that the SRD has only as a row of a table or a list, such as weapons, armor, ships, skills, and languages | Written for this plugin. A paragraph without a label says in own words what the table says. A paragraph with a label in bold, such as `**Finesse.**`, quotes the rule of the SRD |
| `description` of an option | The part of the text of its entry that describes the option, or written for this plugin when the SRD has only one sentence or a table for all options |
| `description` of a random table | Written for this plugin, because the SRD has the table only inside another text. It says what the table decides and when it is rolled |
| `summary` | Written for this plugin. It is plain text in one line, with at most 300 characters |

The descriptions that are written for this plugin, and all summaries, are not SRD text. They say only what the SRD says.

`npm run check:srd` reports these problems:

| Check | Problem |
|---|---|
| `missing` | An entry or an option has no `description` or no `summary` in a language |
| `summary` | A summary is too long, has Markdown or a line break, has a number that the description and the `data` in that language do not have, or names other dice than in the other language |
| `own` | A description is not a text of the book, or that of an option is not a part of the text of its entry. A text that is written for this plugin needs an exception with the reason, so a `{{text <id>}}` that is lost does not go unnoticed |
| `save` | The saving throws in the `rolls` of a spell differ from its text in a language. For each ability it compares whether the text asks for a saving throw and whether a success leaves half the damage. A saving throw that somebody has Advantage on does not count, and neither does one of a stat block. Several saving throws of one ability are compared as one, with half damage if one of them has it; `src/spell-saves.test.ts` lists the single saving throws of the spells with several. A `data.save` that is not the id of a saving throw of the spell is reported too |
| `statblock` | The German text of a monster has other numbers than the English one: dice with their average, bonuses, DCs, distances, Armor Class, Passive Perception, Initiative, challenge rating, XP, damage without dice, Recharge, uses per day, Legendary Action uses, spell levels, or a row of the ability table. Ten feet count as three metres. A misprint of one PDF shows here. It counts the numbers of the whole stat block, so two that are swapped are not found, and neither are numbers without such a mark, such as a duration |
| `book` | A sentence in a labelled paragraph of such a description is not in the book, or the label is not written like `**Label.**` or `**Label:**` |
| `data` | The description of a weapon or of armor differs from its `data`: category, damage, Versatile die, range, ammunition, properties, mastery, Armor Class, Strength, Stealth, and cost. The first price of the material of a spell differs from `components.materialCostGp`. In every other description that is written for this plugin, the cost and the ability of a tool or a skill are compared, if the `data` has them. The description of an option does not name the money or a spell that the option gives. The `weight`, `bundles`, or `varies` of an item differs from a place that names its weight: a table with a weight, also in the description of another entry, the line of a tool, or a sentence of its own description. Both languages are compared, one kilogram as two pounds. An item without such a place must have no weight. The `data` and the `rolls` of a poison, a trap, a contagion, a curse, and an environmental effect differ from the description, or those of a ship from its row in the table or its description: saving throws, checks, damage, conditions, and every other field, in both languages. The price of a poison is compared with its heading in the PDF. A new field that is not compared is reported |

The check reads the facts of weapons and armor from fixed wordings, so write a new one like the others. Weights in sentences also need a known wording, see `WRITTEN` in `tools/srd/weights.py`. The check compares only the facts in the table. It does not notice any other wrong statement or number in own words, such as how much Speed heavy armor costs. Compare these with the PDF yourself.

### The rule of a value

Each value in `values` of `pack.json` names in `entry` the entry that explains it, so the app can link the name of the value on the sheet. The uses of a feature lead to the feature or feat. A value names one entry, and a word leads to the same entry as a value with that label.

A value that no entry explains, such as a coin, has no `entry`. Its reason goes into `reasonsWithoutEntry` in `src/value-entries.test.ts`, which fails for a value with neither or with both.

### Word forms and short names

A text on the sheet links the name of an entry. An entry gives further forms of its name in `wordForms`, and short names for lists in `listForms` (API 1.37). The package [`@lorewyrm/plugin-api`](https://www.npmjs.com/package/@lorewyrm/plugin-api) describes how the app matches them.

- `wordForms` hold inflections and compounds, such as `Rettungswürfe` and `Stärkemodifikator`. They link in every text, also in the articles of a campaign. So leave out a form that is an ordinary word there, such as `Feuerschaden`, `Blitzschaden`, and `Verbündete`.
- `listForms` hold the terms that only count in a list, such as `Leicht` in the properties of a weapon, `G` in the components of a spell, and `Bannmagie` below the name of a spell. A list form wins over an entry with the same name, so the school Divination does not lead to the spell.
- A form belongs to one entry only.

One entry can explain a group of terms, such as `rule:damage-types`, `rule:schools-of-magic`, and `rule:magic-item-rarity`. `src/word-forms.test.ts` checks that the properties, masteries, components, rarities, schools, types of poison, severities of traps, and categories of feats lead to an entry.

These terms of the lists and views have no short name, because an entry with another name already explains them or the SRD has no text for them:

| Term | Why |
|---|---|
| The six abilities | `rule:ability-score-and-modifier` explains them, and their names are ordinary words |
| Small, Medium | `rule:size` explains them |
| Simple weapon, Martial weapon | `rule:weapon` explains them |
| Creature types | `rule:creature-type` explains them |
| The categories of magic items | `rule:magic-item-category` explains them. They stand only in headings, and Armor and Weapons are ordinary words of a list |
| Fighting Style | The feature of the Fighter has this name |
| Price, weight, the kinds of vehicles, "Rarity varies" | The SRD has no rule that explains them |

### Entries with another name in the books

The SRD gives some spells and items another name than the books. The id of such an entry follows the name in the book, so the entry of a content pack takes its place and the item is not listed twice. The `name` and the texts stay those of the SRD, and nothing but the id shows the other name.

If an entry was released with an id that follows the SRD name, give it the id of the book, and add the old id to its `replaces`. The app then leads stored references to the new id. Never remove an id from `replaces`. The test `src/renamed-entries.test.ts` lists all of them.

### What the SRD has without an entry

Every chapter of the SRD was read for content that is worth an entry. This stays only in the book:

| Content of the SRD | Why it has no entry |
|---|---|
| Conditions, hazards, actions, and areas of effect of the rules glossary, weapon properties, masteries, and the terms that the lists and views show, such as the components and schools of spells | They are entries of the type `rule` |
| Mounts | They are monsters, and the table of mounts links to them |
| Barding | A rule for the price and the weight of any armor, not a thing of its own |
| Stabling, lifestyle expenses, lodging, hirelings, and spellcasting services | Services with a price. Nobody carries them, and their table says everything about them |
| Food and drink | The SRD gives them only a price, without a weight or a rule |
| The things in the Trinkets table, and the tables of character creation that are a choice of the character | The things are rows of a random table without rules, the table itself is an entry of the type `table`. Standard Languages is the choice of languages |
| Travel terrain, and the samples for fear and mental stress | Rows of a table that the paragraph around it explains. The samples are situations, not effects with a name of their own |
| How to build a curse, a poison, a trap, or an encounter, and the rules of magic items | Guidance for the game master. The book has it, and the entries link to nothing in it |
| Gifts and charms of a god or a being, siege equipment, and [bastions](#bastions) | The SRD does not have them. Their types are there for content packs |

### Stat blocks in spells and items

A stat block that the SRD prints in a spell or a magic item is also an entry of the type `monster`:

- The id follows the English name above the stat block.
- The spell or item keeps the whole text. The name in its prose leads to the monster with a link written by hand, such as `**[Lantern Spirit](entry:dnd-2024:monster:lantern-spirit)**`, because the build only links names in the book.
- The `description` is the text below the name, word for word. `npm run check:srd` compares the text of the spell or item with the PDF, and finds the monster there, so the monster needs no name in the lists and no exception.
- [Values in words](#values-in-words) says what `data` leaves out.

`src/embedded-statblocks.test.ts` fails when a stat block in the text of another entry has no monster, has another text, or is not linked.

### Exceptions

Add an exception to `srd/exceptions.yaml` only when the difference has to stay, for example when the PDF reader puts the table of one item into the text of the next. Each exception has these fields:

| Field | Content |
|---|---|
| `check` | The check that reports the difference, such as `list`, `text`, `name`, `heading`, or `own` |
| `entry`, `name`, or `pattern` | Exactly one of them: the entry id, the name when there is no entry, or a regular expression for the whole id or name. A name is `<list>/<name>` for the name lists and `<type>/<heading>` for a PDF heading. A class feature has its class or subclass and level in between, such as `feature/<class>/<level>/<name>`. An option is `<id of the entry>#<choice>.<option>` |
| `lang` | `en` or `de`, if the difference is in one language |
| `reason` | Why the difference stays |
| `extra` | For `text`, `heading`, `pairing`, `data`, `book`, `save`, and `statblock`: copied from the message of the check. For `text`, what the PDF has and the entry does not. For `heading`, the heading in the PDF |
| `missing` | For `text`, `heading`, `pairing`, `data`, `book`, `save`, and `statblock`: copied from the message of the check. For `text`, what the entry has and the PDF does not. For `heading`, the name of the entry |

The fields `extra` and `missing` pin the exact difference, so another change to the same entry still fails. An exception that is no longer needed also fails.

An entry finds its text in the PDF by its name. When the PDF contradicts itself and the entry keeps a name that is not its heading, the check reports a `name` problem. Add a `heading` exception for it, not one for `name`: `extra` is the heading of the PDF, and the check then still compares the text below it with the entry. The book check needs two more exceptions for the section, one for the heading that is missing and one for the name in its place.

## Edit the SRD book

The pack also holds the SRD as a book, in English and German, for the shelf and the reader of the app. The files `srd/book/en/<nn>-<chapter>.md` and `srd/book/de/<nn>-<chapter>.md` are its maintained source. The number gives the order, and the rest of the name is the id of the chapter. Both folders have the same files.

```markdown
# Gadgets

## Cogs {#cogs}

A cog turns.

### Small Cogs

{{entry dnd-2024:item:small-cog}}

#### Level 1: Large Cog

{{text dnd-2024:item:large-cog}}
```

| Line | Meaning |
|---|---|
| `# Title` | The title of the chapter. A chapter has one |
| `## Title {#id}` | A section with its id. Links lead to it, also from outside the pack, so do not change an id. Text before the first section becomes the section `introduction` |
| `###` to `######` | Headings in the text. The build lifts them by one level |
| `{{entry <id>}}` | The name of the entry as a heading, and its description |
| `{{text <id>}}` | Only the description of the entry, for places where the heading of the PDF is not the name of the entry |

An `{{entry}}` stands one level below the heading above it. If a `{{text}}` stands directly below that heading, the heading belongs to that entry, and the next `{{entry}}` stands beside it, on the same level.

A directive stands alone on its line. The build stops at an error and names the file and the line.

Never write the description of an entry into these files. Edit the entry, and the book follows. Only the text that no entry has is written here, such as class tables, spell lists, and equipment tables.

Both languages have the same sections in the same order. Inside a section, each language lists its entries in the order of its own PDF. This makes one difference to the German PDF: the German classes stand in the English order, because the pack format has one order of sections for both languages.

### Links in the book

The build makes the links, in the chapters and in the descriptions of the entries. `tools/compendium/book-links.ts` holds the rules:

- An `entry:` link for spells and magic items in italics, monsters in bold, conditions, the names in spell lists, equipment tables, and the table of ships, and the items in equipment lines. In German, a condition is linked only next to "Zustand" or in a list of conditions.
- A `section:` link, or an `entry:` link to a rule or an environmental effect, for a quoted title after "see" or "siehe".

A link that you write by hand stays as it is. `srd/book/aliases.json` holds the exceptions per language:

| Field | Content |
|---|---|
| `names` | Inflected and plural forms, each with the id of its entry |
| `plain` | Titles after "see" that stay plain text, each with a reason |
| `chapters` | Titles that mean the chapter although a rule has the same name, each with a reason |

A title after "see" that leads nowhere stops the build, and so does an alias that nothing uses. `npm test` fails when the name of a monster in bold, or of a spell or magic item in italics, has no link outside its own entry, also in the plural or inflected. Add the form to `names`.

### Check the book

`npm run check:srd` compares the built book with both PDFs: the chapters, the order and the levels of the headings, the words of the text, the cells of the tables, and that every description of an entry is there, apart from those that are [written for this plugin](#the-texts-of-entries-and-options). It reports the chapter or the section, and the language. An exception in `srd/exceptions.yaml` has the check `book`, the place from the message as its `name`, and the fields `extra` and `missing`.

In the descriptions of the entries, the check also compares the paragraphs and the list items with the pages.

It also reports a name of a spell, a magic item, or a monster that the PDF sets in italics or in bold and that has no `entry:` link at the same heading of the book, in the plural and in inflected forms too. To repair it, set the name in `*…*` or `**…**` as on the page, and add an inflected form that then has no link to `names` in `srd/book/aliases.json`.

The check does not see everything. It compares the table cells of a chapter as a set, and it does not compare the paragraphs of the chapter files, so look at the page when you change a table, a list, or a paragraph break.

## Rule for contributions: never book text

This repository is public. It may contain text from the SRD 5.2.1 only. Do not add text, names, lists, or images from the rule books. The rule also applies to tests, commits, pull requests, and logs. Use invented content in tests.

The summaries, and the descriptions of entries that the SRD has only in a table, are written for this plugin. They too may say only what the SRD says.

## Licences

The code is licensed under the MIT License, see [LICENSE](LICENSE). The content in `srd/` is licensed under CC BY 4.0, see [srd/LICENSE.md](srd/LICENSE.md). Entries, texts, and test data elsewhere in the repository that come from the SRD 5.2.1 fall under the same attribution.

The icons of conditions that `pack.json` gives as path data are drawn for this repository and fall under its MIT License. The icons that it names are built into the app and are not part of this repository.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
