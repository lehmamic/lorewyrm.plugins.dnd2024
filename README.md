# D&D 2024 for Lorewyrm

This is the rule plugin `dnd-2024` for [Lorewyrm](https://github.com/lehmamic/lorewyrm). It holds the entries of the System Reference Document 5.2.1 in English and German, and the code that creates characters, levels them up, derives their stats, and resolves their rolls. A few magic items of the SRD and all its monsters that are not beasts are still missing.

The plugin is built and tested with [`@lorewyrm/plugin-api`](https://www.npmjs.com/package/@lorewyrm/plugin-api) and [`@lorewyrm/cli`](https://www.npmjs.com/package/@lorewyrm/cli) from npm.

## Build and check

You need Node 24, the version that CI uses.

```sh
npm ci
npm run typecheck
npm run build
npm test
```

| Command | What it does |
|---|---|
| `npm run typecheck` | Checks the types of `src/` |
| `npm run build` | Checks the manifest, the entries, the tabs and preview sections that the pack names, the theme, and the schema of the golden cases. Writes the package to `dist/` |
| `npm test` | Builds, runs the cases in `golden.json`, migrates the characters in `migrations/fixtures/`, and runs the unit tests, which also check the other references in `pack.json`, such as values, resources, rolls, entry ids, and data paths |

GitHub Actions runs `npm ci` and the other three commands on every pull request. It also rejects a pull request that changes, renames, or deletes a file in `migrations/fixtures/` that is already on the base branch.

To check that the plugin offers every class and option of a content pack, pass the folder of the pack:

```sh
npx lorewyrm pack check-options <pack> --plugin .
```

The folder `fixtures/content-packs/dnd-2024-classes` holds a sample pack with invented content. `npm test` uses it.

## Structure

| Path | Content |
|---|---|
| `manifest.json` | Id, version, and API version of the plugin |
| `src/` | The code, with `src/system.ts` as the entry point, and the unit tests |
| `pack.json` | Rule entries, sheet, workflows, theme, and the other declarations of the pack |
| `srd/` | The other entries, taken from the SRD 5.2.1. The build adds them to the pack |
| `armor-rules.json` | Armor rules of features and feats. The entries hold the same rules, and a test compares the two |
| `golden.json` | Cases with an input and the expected result |
| `migrations/fixtures/<version>/` | Finished characters of earlier releases |
| `fixtures/` | Test data |

## Rule for contributions: never book text

This repository is public. It may contain text from the SRD 5.2.1 only. Do not add text, names, lists, or images from the rule books. The rule also applies to tests, commits, pull requests, and logs. Use invented content in tests.

## Licences

The code is licensed under the MIT License, see [LICENSE](LICENSE). The content in `srd/` is licensed under CC BY 4.0, see [srd/LICENSE.md](srd/LICENSE.md). Entries, texts, and test data elsewhere in the repository that come from the SRD 5.2.1 fall under the same attribution.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
