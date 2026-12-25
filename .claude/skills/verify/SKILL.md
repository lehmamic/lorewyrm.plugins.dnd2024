---
name: verify
description: Drives the built dnd-2024 rule plugin for Lorewyrm the way the app does - creates characters step by step, levels them up, puts armor on and off, lists their actions and changes weapon masteries, reads stat blocks and the rule book, rates fights, rolls dice, and keeps rendered sheets and transcripts as evidence. Use after a change in src/, pack.json, srd/, armor-rules.json, action-rules.json or manifest.json, when asked to verify, try, run, demo or smoke test the plugin, and before you say that a rule, a choice or a class works.
---

# Verify the plugin dnd-2024

This repository has no app to start. Its product is the package in `dist/`, which the Lorewyrm app loads and calls. `scripts/verify.mjs` builds the
package, loads it with its SRD pack into the script host of `@lorewyrm/plugin-api`, and walks the workflows as a player does: only options that a step offers can be
chosen, a workflow only ends when no step reports a problem, and the sheet is rendered from the layout in `pack.json`.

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

`launch` runs `npm run build` and copies `dist/` to `.verify/run/`, so a later build does not change what you drive. It is ready when it prints
`Ready: dnd-2024 <version>, …`. There is no process, port, account or seed data. An existing instance is refused.

After every change in the sources run `cleanup` and `launch` again. `do` and `journey` refuse a build that is older than the sources.

**Isolation.** Every checkout has one instance, and worktrees run side by side. In one checkout do not launch while `npm test` or another build runs, all of
them write `dist/`.

## Doctor

`doctor` changes nothing and exits with 1 when a check fails: the build is as new as the sources, the plugin answers in the script host with the version
of `manifest.json` and has the entries of the SRD pack, and the folder of the evidence exists. Run it first when anything looks off.

## Drive

- `journey <feature>… | all` runs the `steps` blocks of the map, each feature on empty state.
- `do <name> '<step>'…` runs single steps, each one argument in single quotes. The character stays under `<name>` for the next call; `create` starts over.
- `--help` lists all steps.

Find your way with `goto <step>`: it prints the cards, the choices with their keys, and the options. A name in double quotes is exact, `/…/` is a regular
expression. When two choices have the same label, name one by the end of its key, such as `"class:fighter#equipment"`.

```sh
$V do try create 'goto class' 'select "Fighter"' 'goto class' 'issue missing'
$V do try 'choose "Fighting Style" "Defense"' 'see "Defense"'
```

Rule options, game master additions, `change-choices`, content packs and characters of earlier versions have steps of their own, see `--help`.

When a step is missing, add it to `scripts/verify.mjs` and its help. Do not write a second driver.

## Evidence

Everything goes to `.verify/evidence/<start>/<name>/`, which git ignores and `cleanup` keeps: `transcript.txt` with every step and its output, and for each
`shot <name>` the sheet in English and German, the character, and its stats.

A proof

- takes the way of the player: `goto`, `select`, `choose`, `finish`. Never write a character by hand, and never call functions of `src/` instead.
- shows the action and the state after it, on the sheet with `see` and in the stats with `value`.
- shows the refusal too: `issue` for a wrong choice, `withholds` for an option that must not be offered.
- expects numbers that you worked out from the rules, not numbers copied from the output.
- covers the ways in the map. Name those you left out.

Read the rendered sheets when texts or `pack.json` changed. Report the folder of the evidence.

## Cleanup

`cleanup` deletes `.verify/run/` and keeps `.verify/evidence/`. Run it at the end and after every failed attempt. `dist/` stays, it is the normal output of
the build.

## Not covered

- **The app:** its pages, styles, storage, permissions and the server that checks a character. The driver repeats what the app does with the plugin. It has
  been compared with the journeys of the app for a fighter and a monk, not with every widget. To see a change in the app, upload the plugin to a local
  Lorewyrm (`npx lorewyrm plugin dev --target local`). That needs a running server and a sign-in by the user, so ask first.
- **What the app keeps while playing:** damage, used resources, conditions and rests.
- **The JavaScript engine of the server.** The script host here runs in Node. `npm run check:engine` measures the steps in that engine.
