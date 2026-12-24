# D&D 2024 for Lorewyrm

This is the rule plugin `dnd-2024` for [Lorewyrm](https://github.com/lehmamic/lorewyrm). It holds the SRD 5.2.1 (System Reference Document) in English and German, with the known gaps in `srd/exceptions.yaml`, and the code that creates characters, levels them up, derives their stats, and resolves their rolls.

The plugin is built and tested with [`@lorewyrm/plugin-api`](https://www.npmjs.com/package/@lorewyrm/plugin-api) and [`@lorewyrm/cli`](https://www.npmjs.com/package/@lorewyrm/cli) from npm.

## Build and check

You need Node 24, the version that CI uses. `npm run check:srd` also needs [`uv`](https://docs.astral.sh/uv/).

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run check:srd
```

| Command | What it does |
|---|---|
| `npm run typecheck` | Checks the types of `src/`, `tools/compendium/`, and `tools/release/` |
| `npm run build` | Writes the SRD pack to `compendium/`, then checks the manifest, the SRD pack, the tabs and preview sections that the pack names, the theme, and the schema of the golden cases. Writes the package to `dist/` |
| `npm test` | Builds, runs the cases in `golden.json` against the built package, migrates the characters in `migrations/fixtures/`, and runs the unit tests, which also check the other references in `pack.json`, such as values, resources, rolls, entry ids, and data paths |
| `npm run snapshots` | Builds, then writes the characters of the version in `manifest.json` to `migrations/fixtures/` |
| `npm run check:srd` | Runs the tests of `tools/srd/`, then compares the entries in `srd/entries/` with the name lists and both SRD PDFs |

GitHub Actions runs `npm ci`, `typecheck`, `build`, `test`, and `check:srd` on every pull request. It also rejects a pull request that changes, renames, or deletes a file in `migrations/fixtures/` that is already on the base branch.

To check that the plugin offers every class and option of a content pack, pass the folder of the pack:

```sh
npx lorewyrm pack check-options <pack> --plugin .
```

The folder `fixtures/content-packs/dnd-2024-classes` holds a sample pack with invented content. `npm test` uses it.

## The package

The package in `dist/` holds two packs:

| Path | Content |
|---|---|
| `dist/pack.json` | The pack of the plugin. It holds no entries |
| `dist/compendium/dnd-2024-srd/pack.json` | The content pack with all SRD entries. Its only source is `srd-5-2-1`, and its version is the version of the plugin |

The SRD pack is generated, so run `npm run build` before you upload `dist/`. A build with `npx lorewyrm` alone leaves the SRD out in a fresh clone, and it keeps an old pack after you edit an entry.

These commands of the CLI do not work yet: `npx lorewyrm plugin test`, `plugin release`, and `plugin dev` fail with `Unknown entry`, and `inspect` reports the golden cases as failed. The CLI does not give the entries of `compendium/` to the golden cases and the migrations. `npm test` runs both checks instead, and `npm run snapshots` writes the snapshots of a new version.

## Release

A change of the package reaches the server only with a new version. To release:

1. Raise the version in `manifest.json`, `package.json`, and `package-lock.json`. `npm version <x.y.z> --no-git-tag-version` changes the last two.
2. Run `npm run snapshots`, and commit the new folder in `migrations/fixtures/`. It writes the characters of the release before, migrated with the built plugin. It never overwrites a file, and it writes nothing when a golden case or a migration fails.
3. Merge to `main`.

The workflow `release.yml` runs on every push to `main`. It ends without doing anything when the tag `dnd-2024@<version>` exists. Otherwise it does these steps, and a failed step stops all that follow:

1. The checks of the pull request: typecheck, build, tests, and SRD check.
2. It builds the package, writes it to a zip, and checks that production has the API version of the plugin and no higher version of the plugin.
3. It uploads the zip as a dry run, which also migrates what the server stores on trial.
4. It uploads the zip to production and checks that the server lists the version.
5. It makes the tag and the GitHub release with the same zip.

The upload needs the repository secret `LOREWYRM_PUBLISHER_SECRET`.

### When the run is red

The log is public, so it shows only ids, versions, statuses, and counts. It counts the other lines of the CLI as hidden. To see them, sign in with your own account and run a dry run:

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
| `srd/entries/` | The entries, one file per type, such as `srd/entries/rule.json` for the rules |
| `srd/sources/` | The English and German SRD PDFs, their `source.yaml` files, and the SRD name lists |
| `srd/exceptions.yaml` | Known differences between the entries, the name lists, and the PDFs, each with a reason |
| `tools/srd/` | The Python check behind `npm run check:srd` and its tests |
| `tools/compendium/` | The script that writes the SRD pack |
| `tools/release/` | The scripts of the release and their tests |
| `compendium/` | The generated SRD pack. It is not in Git |
| `armor-rules.json` | Armor rules of features and feats. The entries hold the same rules, and a test compares the two |
| `golden.json` | Cases with an input and the expected result |
| `migrations/fixtures/<version>/` | Finished characters of earlier releases |
| `fixtures/` | Test data |

## Edit an SRD entry

The files `srd/entries/*.json` are the maintained source of the entries. You edit them by hand.

1. Edit the entry in the file of its type. Keep one entry per line, and keep the lines sorted by id.
2. Change the English and the German text together.
3. Do not change the id of an entry. Stored characters refer to it.
4. Run `npm run build`, `npm test`, and `npm run check:srd`.

If an entry and the PDF differ, the PDF wins. Correct the entry.

Add an exception to `srd/exceptions.yaml` only when the difference has to stay, for example when the PDF reader puts the table of one item into the text of the next. Each exception has these fields:

| Field | Content |
|---|---|
| `check` | The check that reports the difference, such as `list`, `text`, or `name` |
| `entry`, `name`, or `pattern` | Exactly one of them: the entry id, the name when there is no entry, or a regular expression for the whole id or name. A name is `<list>/<name>` for the name lists and `<type>/<heading>` for a PDF heading. A class feature has its class or subclass and level in between, such as `feature/<class>/<level>/<name>` |
| `lang` | `en` or `de`, if the difference is in one language |
| `reason` | Why the difference stays |
| `extra` | For `text`, `pairing`, and `data`: copied from the message of the check. For `text`, what the PDF has and the entry does not |
| `missing` | For `text`, `pairing`, and `data`: copied from the message of the check. For `text`, what the entry has and the PDF does not |

The fields `extra` and `missing` pin the exact difference, so another change to the same entry still fails. An exception that is no longer needed also fails.

## Rule for contributions: never book text

This repository is public. It may contain text from the SRD 5.2.1 only. Do not add text, names, lists, or images from the rule books. The rule also applies to tests, commits, pull requests, and logs. Use invented content in tests.

## Licences

The code is licensed under the MIT License, see [LICENSE](LICENSE). The content in `srd/` is licensed under CC BY 4.0, see [srd/LICENSE.md](srd/LICENSE.md). Entries, texts, and test data elsewhere in the repository that come from the SRD 5.2.1 fall under the same attribution.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
