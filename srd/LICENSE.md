# License of the SRD data

The entries in `entries/*.json` and the name lists in `sources/` come from the SRD 5.2.1. The entries are the maintained source: edit them by hand and check them with `npm run check:srd`. The PDFs in `sources/` are the unchanged SRD 5.2.1 in English and German, and each `source.yaml` gives the URL and checksum.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

For the entries, the text was split into entries and the rules were added as data. The build copies them into the content pack `compendium/dnd-2024-srd/pack.json`.
