---
name: verify
description: Drives the built dnd-2024 rule plugin for Lorewyrm the way the app does - creates characters step by step, levels them up, puts armor on and off, sets damage and conditions, lists their actions and changes weapon masteries, reads stat blocks and the rule book, rates fights, rolls dice, and keeps rendered sheets, pictures of the sheet and of the workflow steps in the app, and transcripts as evidence. Use after a change in src/, pack.json, srd/, armor-rules.json, action-rules.json or manifest.json, when asked to verify, try, run, demo or smoke test the plugin, and before you say that a rule, a choice or a class works.
---

# Verify the plugin dnd-2024

This repository has no app to start. Its product is the package in `dist/`, which the Lorewyrm app loads and calls. `scripts/verify.mjs` builds the
package, loads it with its SRD pack into the script host of `@lorewyrm/plugin-api`, and walks the workflows as a player does: only options that a step offers can be
chosen, a workflow only ends when no step reports a problem, and the sheet is rendered from the layout in `pack.json`. `shot` also takes pictures of the
sheet of the app, and `surface` plays the drive again in the workflow steps of the app.

Run everything from the root of the repository. In a fresh clone or worktree run `npm ci` first.

```sh
V=.claude/skills/verify/scripts/verify.mjs
$V launch                      # about a second
$V doctor
$V journey create-character    # a feature of the map, or: journey all
$V do try create 'goto class' 'select "Wizard"' 'goto spells'
$V cleanup
```

Start with the map: [`features/README.md`](features/README.md) says which journey a changed file needs. Run those, then drive what is new in your
change with `do`, and add it to the map.

This does not replace `npm run typecheck`, `npm run build` and `npm test`. They check cases one by one. This proves that a player gets through.

## Launch

`launch` runs `npm run build` and copies `dist/` to `.verify/run/`. All steps drive this copy. Only `shot` and `surface` come from a new build of the
working tree. `launch` is ready when it prints `Ready: dnd-2024 <version>, …`. There is no process, port, account or seed data. An existing instance is refused.

After every change in the sources run `cleanup` and `launch` again. `do` and `journey` refuse a build that is older than the sources. `shot` fails and
deletes its pictures when the sources or `compendium/` no longer match the launched build.

**Isolation.** Every checkout has one instance, and worktrees run side by side. In one checkout do not launch while `npm test` or another build runs, all of
them write `dist/`. While a `shot` or `surface` runs, do not edit the sources and do not start another build.

## Doctor

`doctor` changes nothing and exits with 1 when a check fails: the build is as new as the sources, the plugin answers in the script host with the version
of `manifest.json` and has the entries of the SRD pack, and the folder of the evidence exists. Run it first when anything looks off.

## Drive

- `journey <feature>… | all` runs the `steps` blocks of the map, each feature on empty state.
  With pictures `all` takes about a quarter of an hour. Different features can run side by side, at most three calls at once.
- `do <name> '<step>'…` runs single steps, each one argument in single quotes. The character stays under `<name>` for the next call; `create` starts over.
- `--help` lists all steps.

Find your way with `goto <step>`: it prints the cards, the choices with their keys, and the options. A name in double quotes is exact, `/…/` is a regular
expression. When two choices have the same label, name one by the end of its key, such as `"class:fighter#equipment"`.

```sh
$V do try create 'goto class' 'select "Fighter"' 'goto class' 'issue missing'
$V do try 'choose "Fighting Style" "Defense"' 'see "Defense"'
```

Rule options, game master additions, `change-choices`, content packs and characters of earlier versions have steps of their own, see `--help`.
So does the inventory: `add` and `add-own` put items in, `equip` and `attune` switch them per row, and `refuses-attune` shows that the app says no.
The shop of the equipment step: `buy`, `give-back`, and `refuses-buy`.

When a step is missing, add it to `scripts/verify.mjs` and its help. Do not write a second driver.

## Evidence

Everything goes to `.verify/evidence/<start>/<name>/`, which git ignores and `cleanup` keeps: `transcript.txt` with every step and its output, and for each
`shot <name>` the sheet in English and German, the character, its stats, and the folder `<name>.pictures/`, and for each `surface <name>` the folder
`<name>.surface/`.

A proof

- takes the way of the player: `goto`, `select`, `choose`, `finish`. Never write a character by hand, and never call functions of `src/` instead.
- shows the action and the state after it, on the sheet with `see` and in the stats with `value`.
- shows the refusal too: `issue` for a wrong choice, `withholds` for an option that must not be offered.
- expects numbers that you worked out from the rules, not numbers copied from the output.
- covers the ways in the map. Name those you left out.

Read the rendered sheets when texts or `pack.json` changed. Report the folder of the evidence.

## Pictures

`shot <name> [<tab>…]` shows the character of the drive in the sheet of the app, with `lorewyrm plugin preview`, and takes pictures of it: narrow, medium and
wide, in English and German. Each repeated `shot` of a name replaces them. It builds the plugin from the sources and needs Chrome or Chromium.

**When.** A proof needs pictures after a change of the sheet (`sheet` in `pack.json`), of texts, or of data that the plugin returns for the surface, such as
stats, actions, rolls, labels and descriptions. Open every picture that you rely on and look at it. A picture that nobody looked at proves nothing.

**Tabs.** Name the tabs that show what you changed: `actions`, `spells`, `inventory`, `features`, `background` or `notes`, as in `shot fighter actions features`.
The header of the sheet is on every picture. Without a tab, `shot` takes every tab that the character has.
Abilities, senses and proficiencies stand beside every tab on wide pictures. On narrow and medium ones they are the tab `_start`, so name it with one
of the others: `shot sage _start features`.
The tab of a [bastion](features/bastions.md) is not in these pictures.

**What to look for.** Cut or overlapping text, bad line breaks, missing text or English text in German, empty sections, unreadable colors, and the values
that you expect. A very tall picture is scaled down when it is opened. Name fewer tabs, or cut the picture into parts in a temporary folder, until the text
is readable.

**Without Chrome** the step passes, and the transcript and the summary of `journey` say `MISSING`. `surface` then plays and compares nothing. Before you
report a picture as missing, look for a Chromium that is already on the machine in another place, such as the cache of Playwright, and run again with
`CHROME_PATH` set to its program. If there is none, name the missing pictures in the proof.

**As root**, such as in a container, Chromium only starts with `--no-sandbox`. Without it `shot` and `surface` fail with "ended unexpectedly". Set `CHROME_PATH` to a
script that starts it with this option.

The preview does not call `options`: it shows no pencils, and only the picks of choices on an entry of the character itself, so prove the others with `features`.

The pictures show the sheet of the installed version of `@lorewyrm/cli`, which can differ from the deployed app. With a content pack of a book they hold book
text: never put them into a commit, a pull request or a log.

## The workflow surface

`surface <name> [<step>…]` takes what the drive did since the last `create`, writes it as a flow of the CLI, plays it with `lorewyrm plugin preview` in
the workflow surface of the app and compares the two characters. Steps that change a finished character outside of a workflow, such as `give`, `add` or
`load`, start the flow again with the character as it is then.

```sh
$V do druid create 'goto class' 'select "Druid"' … finish 'surface druid class spells'
```

Without steps it takes pictures of every step that was open, `change` names the dialog of a choice changed after a rest. `<name>.surface/` holds
`<name>.flow`, `character.json` of the app, `expected.json` of the script host and the pictures, `<workflow>-<step>` or `change` in narrow, medium and wide, German and
English.

**When.** A proof needs it after a change of steps, choices, texts or groups of creation, level-up or the change of choices. Open every picture that you
rely on and look at it, a produced picture proves nothing. On a step look for: it is clear what to choose and how much, the explanations are there, every
option can be read and used, and the German picture is German.

**What it proves.** The app takes every recorded pick, refuses what `locked` names, and ends with the same character. A difference fails the step and names
each path with both values. Find out what the app does and let the driver do the same, do not compare less. Only what a player can do is played: `send`,
`refuses`, `issue` and numbers that the app does not offer leave no line.

**What it cannot play.** A character that `create <level>` puts on a higher level at once, while `create start=<level>` plays every level, rule options away from their default, and a `change` while `play` has set damage or
conditions, because the rest of the app restores them. The same goes for a step that changes
the character outside of a workflow while one is open, such as `add` or `play`, and for `change-choices` that brings items into an inventory that was changed
on the sheet. `surface` then fails with the reason. A content pack is only known with the step `pack`, which also takes a local folder outside the repository,
as `pack "/path/to/folder"`. Pictures and messages then hold book text: never put them into a commit, a pull request or a log.

## Cleanup

`cleanup` deletes `.verify/run/` and keeps `.verify/evidence/`. Run it at the end and after every failed attempt. `dist/` stays, it is the normal output of
the build.

## Not covered

- **The app:** permissions, saving, and the server that checks a character. The pictures cover the look of the sheet, of creation, level-up and the change
  after a rest, not the compendium, stat blocks or the book. The driver repeats what the app does with the plugin, `surface` checks that for what a journey
  plays, not for every widget. To see such a change on the server, upload the plugin to a local Lorewyrm (`npx lorewyrm plugin dev --target local`). That
  needs a running server and a sign-in by the user, so ask first.
- **What the app keeps while playing:** rests. The step `play` sets damage, used resources and conditions as the app stores them, so it shows how the sheet
  looks with them, not how the app changes them.
- **The JavaScript engine of the server.** The script host here runs in Node. `npm run check:engine` measures the steps in that engine.
