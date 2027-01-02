# Agent notes

Rule plugin `dnd-2024` (D&D 2024 with the SRD 5.2.1) for Lorewyrm, built against `@lorewyrm/plugin-api` and `@lorewyrm/cli` from npm. `README.md` describes the structure.

## Checks

| Command | What it proves |
|---|---|
| `npm run typecheck` | The types of `src/`, `tools/compendium/`, `tools/engine/`, `tools/print/`, and `tools/release/` are correct |
| `npm run build` | The SRD pack is written to `compendium/`, the references of the book lead somewhere, manifest, both packs, and golden cases match their schemas, the tabs and preview sections that the sheet and the workflows name exist, and the theme has enough contrast |
| `npm test` | The golden cases give the expected results, the migration fixtures still migrate, every other reference in `pack.json` resolves, such as values, resources, rolls, entry ids, and data paths, the SRD entries match `schema/data.schema.json`, the schema describes every `data` field that the plugin reads, and the other unit tests pass |
| `npm run check:srd` | The entries in `srd/entries/` match the SRD name lists and both PDFs, every entry and fixed option has a description and a summary that agree with its data, and the book of the pack matches both PDFs. It needs `uv` |
| `npm run check:engine` | Every step of the workflows and `deriveStats` stay within 16 MB per call in the engine of the server, for characters of every class and every combination of two and three classes. The sheets that the README lists stay within 28 MB. It needs the .NET 10 SDK and takes about eight minutes |
| `npm run check:print` | The printed sheet has room for characters of every class. It needs Chrome or Chromium. Run it after a change of `sheet.print` or of a `summary` |
| `npx lorewyrm pack check-options <pack> --plugin .` | The plugin offers every class and option of a content pack |

Run the first five before you open a pull request.

`src/pack-references.test.ts` and `src/print-layout.test.ts` compare the references with what the plugin returns for the characters in `src/test/known.ts`. Entry types are filters that content packs can extend, so a wrong type in the equipment step of a workflow is not found.

`npx lorewyrm plugin test .` and `inspect` run the golden cases with the entries of `compendium/`. `npm run snapshots` writes the snapshots of a new version.

Run `npm run build` before you upload `dist/`. The SRD pack is generated, so a build with `npx lorewyrm` alone leaves it out or keeps an old one.

The unit tests read `dist/`. After a change, run `npm run build` before you call `vitest` on its own.

`src/every-class.test.ts` compares the level 20 characters with `src/test/level-20-characters.snap.json`. If a change to them is intended, run `npx vitest run every-class -u`.

## Rules

- Never add book text, names, lists, or images, also not in tests, commits, pull requests, and logs. The repository is public. Only SRD 5.2.1 content may be in it.
- Use invented content for tests.
- Do not depend on a checkout of the app repository. Everything comes from npm or from this repository.
- `srd/entries/*.json` is the maintained source of the entries. Edit it by hand and run `npm run check:srd`.
- `srd/book/<lang>/*.md` is the maintained source of the book. Never write the description of an entry there, use `{{entry <id>}}` or `{{text <id>}}`. `README.md` describes the format.
- Change the English and the German chapter together. Do not change section ids: links lead to them.
- `npm run check:srd` compares the table cells of a chapter as a set, and the paragraphs only in the descriptions of the entries. Look at the PDF page when you change a table, a list, or a paragraph break of the book.
- Keep one entry per line, sorted by id, with English and German text.
- Give every entry and every fixed option a `description` and a `summary` in both languages. `README.md` says which texts are SRD text, word for word, and which are written for the plugin.
- If an entry and the SRD PDF differ, the PDF wins.
- Add an exception to `srd/exceptions.yaml` only for a difference that has to stay. `README.md` lists the fields.
- Do not change entry ids. Stored characters refer to them. The one exception is an entry that has another name in the books: its id follows the book, the former id goes into `replaces`, and it stays there. `README.md` describes it.
- Never edit the character snapshots in `migrations/fixtures/` of a released version.
- `manifest.json` and `package.json` have the same version.
- A change of the package in `dist/` needs a new version. Without one it is not released, and nothing reports it.
- `schema/data.schema.json` describes what the plugin reads from the `data` of entries, and `README.md` says what it does not check. A change of what the code reads needs a change of the schema. A change of only the schema also needs a new version, or it is not published.
- Releases run only in `release.yml`. Do not upload to production or push a release tag by hand.
- The log of the repository is public. Never print the output of an upload without the filter in `tools/release/`.
- `api` in `manifest.json` is the API version that the plugin needs from the server. A newer `@lorewyrm/plugin-api` package alone is no reason to raise it.
- The server stops a call that allocates more than 64 MB, and Node does not show it. That is a reserve: the plugin aims at 16 MB per call. After a change in what a step or the sheet calculates, run `npm run check:engine`. Fix the plugin, do not raise the limit of the check or list more sheets.
- The version of Jint in `tools/engine/engine-check.csproj` is the one of the server. `README.md` says how to raise it.
- Armor rules are in `armor-rules.json` and in the entries. Change both.
- Actions and limited uses of the SRD are only in `action-rules.json`. SRD entries do not repeat them.
- No comments in code unless they are needed.
- A commit message is one line in lower case.
