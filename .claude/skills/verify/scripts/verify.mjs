#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

const root = join(import.meta.dirname, '../../../..');
const runFolder = join(root, '.verify/run');
const instanceFile = join(runFolder, 'instance.json');
const featuresFolder = join(import.meta.dirname, '../features');
const buildInputs = [
  'manifest.json',
  'pack.json',
  'golden.json',
  'armor-rules.json',
  'action-rules.json',
  'package.json',
  'package-lock.json',
  'src',
  'srd/entries',
  'srd/book',
  'tools/compendium',
];
const equippedTypes = ['armor', 'weapon', 'magic-item'];
const restartingSteps = ['give', 'take', 'write', 'erase', 'add', 'add-own', 'unpack', 'equip', 'unequip', 'attune', 'unattune', 'play', 'override', 'note', 'load'];
const characterName = 'Verify Tester';

const help = `Usage: node .claude/skills/verify/scripts/verify.mjs <command>

  launch                     Builds the plugin and keeps a copy of the build in .verify/run/
  doctor                     Says whether that copy is worth driving, changes nothing
  do <name> '<step>'…        Runs single steps, the character called <name> stays for the next call
  journey <feature>… | all   Runs the steps blocks of features/<feature>.md, each on empty state
  cleanup                    Deletes .verify/run/, keeps .verify/evidence/

Steps: names in double quotes are exact, /…/ is a regular expression. A choice is named by its label, or by the end of its key ("class:fighter#equipment").

  locale en|de                          Language of the labels, messages and the sheet
  create [level] [start=<level>]        New character, workflow create, of level 1 or a higher one. With start, the creation goes
                                        up to that level: finish the steps of level 1, then level-up until it is reached
  goto <step>                           Opens a step and prints what it offers
  fill "<field>" "<text>"               Writes a text field of the open step, or picks its option by name, "" empties it
  hidden <step>                         The workflow has this step but does not show it
  select "<entry>"                      Takes a card of the step (class, background, species), replaces the one before
  only-card "<entry>" "<why>"           The step has no other card, for this reason. Opens the list of cards on the surface
  choose "<choice>" "<option>"…         Picks options or entries, refuses what the app locks or has not asked about. An option that
                                        the app offers several times is named once for each pick
  unpick "<choice>" "<option>" [pick]   Clears one pick of an option that is picked several times, counted from 1. The answers of
                                        the later picks move up, as in the app. The choices of the second pick end with (2)
  confirm "<choice>" "<option>"         Answers yes to the question of an option, for the choose that follows
  send "<choice>" "<option>"…           Stores picks past the locks of the app, to show the check of the server
  locked "<choice>" "<option>" ["<why>"] The app locks the option, with this reason
  unlocked "<choice>" "<option>"…       The app does not lock these
  refuses "<choice>" "<option>"…        choose with these picks fails, because one is locked or asks first
  assign "<choice>" str=15 dex=14…      Assigns numbers, also for point buy
  dice "<choice>" 6 …                   Enters the numbers that were rolled
  suggest "<choice>"…                   Takes over what the app suggests for these choices, with its one button
  offers "<choice>" "<option>"…         The choice offers these
  withholds "<choice>" "<option>"…      The choice does not offer these
  knows "<choice>" ["<spell> (<origin>)"]…
                                        The choice lists exactly these as already known, none without names
  issue <code> ["<message>"]            The open step reports this problem
  clean                                 The open step reports no problem
  buy "<item>" [times]                  Presses Add in the shop of the open step, once per piece or bundle. A bundle is named as
                                        the shop names it, such as "Arrow, 20" or "Bullet, 20 Sling"
  refuses-buy "<item>"                  Fails unless the money does not suffice or the shop does not sell it
  give-back "<item>"                    Takes back what was bought of it
  finish                                Ends the workflow, fails when a step has a problem
  level-up                              Next level, workflow level-up. Its first step class asks which class gains the level
  change-choices                        Opens the steps of create again on a finished character
  rule <id> on|off                      The game master switches a rule option of the campaign
  give "<entry>" | take "<entry>"       The game master gives a finished character an entry, or takes it away
  cannot-give "<entry>"                 No addition kind of the pack allows this entry
  write "<entry>" | erase "<entry>"     The player adds an entry of a kind that allows the owner, or removes one of their own
  cannot-write "<entry>"                No addition kind of the pack lets the player add this entry
  pack <folder>                         Also knows the entries of this content pack, such as fixtures/content-packs/<id>. They
                                        replace entries of the plugin with the same id. Put an absolute folder in quotes
  load <file>                           Finished character of an earlier version, migrated by the plugin, such as
                                        migrations/fixtures/1.4.0/rogue-level-4.json
  gains "<entry>"…                      The open step lists these as gained
  changeable                            Lists the choices of a finished character that can be changed, what was picked, and the rests or level-up
  features                              The rows of the tab Features & Traits by group, with their uses and chosen picks
  spells                                The values and rows of the tab Spells by group, with slots, marks, facts and rolls
  pencils                               The spell lists of a finished character that can change, one per list as the app
                                        shows them, with their feature, their rests or level-up and amounts
  change "<choice>" "<option>"… [and "<choice>" "<option>"…]
                                        Changes such choices of a finished character in one dialog, fails when a step of create
                                        reports a problem or more changes than the rest allows
  refuses-change "<choice>" "<option>"… This change is not possible, the character stays as it is
  add "<item>"                          Puts an item into the inventory, a second add of it makes a row of its own
  add-own "<name>"                      Puts an item of the player's own into the inventory
  unpack "<item>" [row]                 Takes one pack out of the inventory and adds its parts, as the app's button Unpack does
  equip "<item>" [row] | unequip …      Puts it on or off, row counts the rows of equal items from 1
  attune "<item>" [row] | unattune …    Switches the attunement, refuses what the app refuses
  refuses-attune "<item>" "<why>" [row] The app refuses the attunement, with this reason
  play [<resource>=<used>] [<condition>[=<level>]]…
                                        Sets what the app keeps while playing, replaces both, such as
                                        hitPoints=13 deathSaves.successes=1 prone exhaustion=2
  override <value> <number>|off         The player sets a value of the sheet by hand, such as armorClass, or takes that back
  note "<group>" "<text>"               Writes a group of the tab Notes by its label, as the app stores it, "" empties it
  value <path> <number>                 A derived stat, such as values.armorClass or resources.hitPoints.max
  see "<text>"… | gone "<text>"…        The rendered sheet contains it or not. A value that opens a rule names it, such as
                                        Darkvision 60 ft. [rule: Darkvision]
  shot <name> [<tab>…]                  Writes the sheet in both languages, the character and its stats, and takes pictures of the
                                        sheet of the app, of every tab or only these, into <name>.pictures/. The tab _start
                                        holds abilities, senses and proficiencies on narrow and medium
  surface <name> [<step>…]              Plays everything since create in the workflow surface of the app, with pictures of every
                                        step or only these (change is the dialog after a rest), into <name>.surface/, and fails
                                        when its character differs from the one of the script host
  describe "<entry>"                    What a player reads on the card before choosing
  browse <type> [key=value]…            Entries of a type, filtered by their data
  relations "<entry>"                   The relationships that the compendium shows on an entry, both sides
  facts "<entry>"                       The facts that the page of an entry shows below its relationships
  row "<entry>"                         The facts that a row of the inventory or the shop shows
  roll "<entry>" [seed=1]               Rolls the dice of an entry
  rows "<table>"                        The die and the rows of a random table
  rolled "<table>" <total>              What a random table gives for this total, fails outside the die
  bastion                               What the bastion of the character may have: limits, requirements, sizes, orders and events,
                                        none when the character may not have one
  craft "<item>"…                       What it takes the character to craft these items: material, days, pieces, requirements,
                                        helpers and note. Name an item by the end of its id when several have its name
  text "<entry>"                        The description of an entry, for answer
  statblock "<monster>" [<choice>=<option>,…]…
                                        Reads and describes a monster and lists its choices, with the picks of the game
                                        master by id, such as training=perception languages=elvish,dwarvish
  refuses-statblock "<monster>" …       statblock with these picks fails, answer then checks the reason
  encounter 3,3,3,3 "<monster>*2"…      Rates a fight for a party of these levels
  hazard "<entry>" [party=3,3,4] [level=<level>]
                                        What a trap, a hazard, an environmental effect or siege equipment is in an encounter for a
                                        party of these levels (one of level 1 without party), or for the level that the game master
                                        chose: ranges with the current one marked, facts, hit points, rolls and text
  refuses-hazard "<entry>" "<why>"      The app does not offer this entry for an encounter, with this reason
  contents                              Chapters and sections of the book
  read <chapter>/<section>              Opens a section, prints its main headings and writes its text to the evidence
  passage "<text>"…                     The open section contains this
  follow "<link>"                       Where the links with this text in the open section lead, opens a section
  answer "<text>"… | lacks "<text>"…    Checks the output of the step before`;

class VerifyError extends Error {}

function fail(message, next) {
  throw new VerifyError(next ? `${message}\n→ ${next}` : message);
}

function filesOf(path) {
  const entries = readdirSync(path, { withFileTypes: true });
  return entries.flatMap((entry) => (entry.isDirectory() ? filesOf(join(path, entry.name)) : [join(path, entry.name)]));
}

function hashOf(folder, files) {
  const hash = createHash('sha256');
  for (const file of files.sort()) {
    hash.update(relative(folder, file)).update(readFileSync(file));
  }
  return hash.digest('hex');
}

function sourceHash() {
  const files = buildInputs.flatMap((name) => (name.includes('.') ? [join(root, name)] : filesOf(join(root, name))));
  return hashOf(root, files.filter((name) => !/\.test\.ts$|\/src\/test\//.test(name)));
}

function compendiumHash(folder) {
  return hashOf(folder, filesOf(folder).filter((name) => name.endsWith('.json')));
}

function readInstance() {
  return existsSync(instanceFile)
    ? JSON.parse(readFileSync(instanceFile, 'utf8'))
    : fail('Nothing is launched in this checkout.', 'Run launch.');
}

async function loadPlugin() {
  const testing = await import('@lorewyrm/plugin-api/testing');
  const { createFakeHost, readPluginDirectory } = testing;
  const api = await import('@lorewyrm/plugin-api');
  const { offeredLists } = await import(join(root, 'tools/release/offered-lists.ts'));
  const directory = join(runFolder, 'plugin');
  const { bundle, compendium } = readPluginDirectory(directory);
  if (compendium.length === 0) {
    fail('The package has no compendium entries.', 'Check what npm run build writes to dist/compendium/, then cleanup and launch.');
  }
  const host = createFakeHost({ entries: compendium });
  host.load(bundle);
  const byId = new Map(compendium.map((entry) => [entry.id, entry]));
  return {
    api,
    offeredLists,
    testing,
    pack: bundle.pack,
    entries: compendium,
    books: filesOf(join(directory, 'dist/compendium')).flatMap((file) => JSON.parse(readFileSync(file, 'utf8')).books ?? []),
    manifest: bundle.manifest,
    bundle,
    find: (id) => byId.get(id) ?? null,
    call: (operation, input, options) => host.call(bundle.manifest.id, operation, input, options),
  };
}

async function launch() {
  if (existsSync(instanceFile)) {
    fail('This checkout already has an instance.', 'Run doctor to see if it is current, or cleanup before a new launch.');
  }
  if (!existsSync(join(root, 'node_modules/@lorewyrm/cli'))) {
    fail('The npm packages are missing.', 'Run npm ci.');
  }
  const hash = sourceHash();
  const build = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
  if (build.status !== 0) {
    fail(`The build failed.\n${build.stdout}${build.stderr}`, 'Fix the build, then launch again.');
  }
  mkdirSync(join(runFolder, 'plugin'), { recursive: true });
  cpSync(join(root, 'dist'), join(runFolder, 'plugin/dist'), { recursive: true });
  const started = new Date().toISOString().replace(/[:.]/g, '-');
  const evidence = join('.verify/evidence', started);
  mkdirSync(join(root, evidence), { recursive: true });
  writeFileSync(instanceFile, JSON.stringify({ started, evidence, hash }, null, 2));
  const { manifest, entries } = await loadPlugin();
  console.log(`Ready: ${manifest.id} ${manifest.version}, ${entries.length} entries, evidence in ${evidence}/`);
}

function preview(args, out, packs, problem) {
  const { error, signal, status, stdout, stderr } = spawnSync(
    join(root, 'node_modules/.bin/lorewyrm'),
    ['plugin', 'preview', root, ...args, ...packs.flatMap((folder) => ['--with', resolve(root, folder)]), '--screenshot', out],
    { cwd: root, encoding: 'utf8' },
  );
  if (status === 0) {
    return { count: readdirSync(out).filter((file) => file.endsWith('.png')).length };
  }
  const output = `${stdout ?? ''}${stderr ?? ''}`.trim();
  const missing = /No Chrome or Chromium found.*|CHROME_PATH points to .*, which does not exist.*/.exec(output)?.[0];
  return missing ? { missing } : fail(`${problem}: ${error?.message ?? (signal ? `killed by ${signal}` : output)}`);
}

function removeOnOtherPackage(out) {
  try {
    requireSamePackage();
  } catch (error) {
    rmSync(out, { recursive: true, force: true });
    throw error;
  }
}

function flowText(text) {
  return /["\r\n]/.test(text) ? fail(`A flow cannot name ${JSON.stringify(text)}.`) : `"${text}"`;
}

function differences(expected, actual, path = '') {
  if (expected && actual && typeof expected === 'object' && typeof actual === 'object' && Array.isArray(expected) === Array.isArray(actual)) {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    return [...keys].flatMap((key) => differences(expected[key], actual[key], path ? `${path}.${key}` : key));
  }
  const shown = (value) => JSON.stringify(value) ?? 'nothing';
  return expected === actual ? [] : [`${path}: script host ${shown(expected)}, surface ${shown(actual)}`];
}

function isPartOf(numbers, pool) {
  const left = [...pool];
  return numbers.every((number) => {
    const at = left.indexOf(number);
    return at >= 0 && left.splice(at, 1).length > 0;
  });
}

async function doctor() {
  const instance = readInstance();
  let failed = false;
  const check = async (name, run) => {
    try {
      console.log(`ok    ${name}: ${await run()}`);
    } catch (error) {
      failed = true;
      console.log(`FAIL  ${name}: ${error.message}`);
    }
  };
  await check('build', () =>
    sourceHash() === instance.hash
      ? `current, launched ${instance.started}`
      : fail('the sources changed after launch', 'Run cleanup and launch.'),
  );
  await check('plugin', async () => {
    const { manifest, entries, call } = await loadPlugin();
    const expected = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).version;
    if (manifest.version !== expected) {
      fail(`version ${manifest.version}, the sources have ${expected}`, 'Run cleanup and launch.');
    }
    const { rating } = call('difficulty', { party: [{ level: 1 }], opponents: [] });
    return `${manifest.version} answers with ${entries.length} entries, a fight without opponents is ${rating}`;
  });
  await check('evidence', () =>
    existsSync(join(root, instance.evidence)) ? `${instance.evidence}/` : fail(`${instance.evidence} is gone`),
  );
  process.exitCode = failed ? 1 : 0;
}

function tokensOf(line) {
  const tokens = line.match(/"[^"]*"|\/(?:\\.|[^/])+\/[a-z]*|\S+/g) ?? [];
  return tokens.map((token) => {
    if (token.startsWith('"')) {
      return token.length > 1 && token.endsWith('"') ? token.slice(1, -1) : fail(`Open quote in: ${line}`);
    }
    const pattern = /^\/(.+)\/([a-z]*)$/.exec(token);
    return pattern ? new RegExp(pattern[1], pattern[2]) : token;
  });
}

const isName = (text, name) => (name instanceof RegExp ? name.test(text) : text === name);
const contains = (text, part) => (part instanceof RegExp ? part.test(text) : text.includes(part));
const isBelow = (key, parent) => key === parent || key.startsWith(`${parent}.`);

function pairsOf(args) {
  return Object.fromEntries(
    args.map((arg) => {
      const [, key, value] = /^([^=]+)=(.+)$/.exec(arg) ?? fail(`Expected key=value, got ${arg}`);
      return [key, /^-?\d+$/.test(value) ? Number(value) : value];
    }),
  );
}

function createDriver(plugin, folder, state, unpictured) {
  const { api, testing, bundle, pack, books, manifest, call, offeredLists } = plugin;
  const packs = new Map();
  const packOf = (folder) => {
    if (!packs.has(folder)) {
      const file = resolve(root, folder, 'pack.json');
      packs.set(folder, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fail(`No content pack ${folder}.`));
    }
    return packs.get(folder);
  };
  const packEntries = (folder) => packOf(folder).entries;
  const find = (id) => (state.packs ?? []).flatMap(packEntries).findLast((entry) => entry.id === id) ?? plugin.find(id);
  const known = () => [...new Map([...plugin.entries, ...(state.packs ?? []).flatMap(packEntries)].map((entry) => [entry.id, entry])).values()];
  const text = (localized, locale = state.locale) =>
    !localized ? '' : typeof localized === 'string' ? localized : (localized[locale] ?? localized.en);
  const nameOf = (id, locale) => text(find(id)?.name, locale) || id;
  const numbered = (name, pick) => (pick > 1 ? `${name} (${pick})` : name);
  const labelOf = ({ key, choice }) => numbered(text(choice.label), api.splitPickKey(key).pick);
  const run = (operation, input, locale = state.locale) => call(operation, input, { locale, findEntry: find });
  const stats = () => run('deriveStats', state.character);
  const workflow = () => pack.workflows.find(({ id }) => id === state.workflow) ?? fail('No workflow is open.', 'Use create or level-up.');
  const ruleOptions = () =>
    Object.fromEntries((pack.ruleOptions ?? []).map(({ id, default: isOn }) => [id, state.ruleOptions?.[id] ?? isOn]));
  const request = (step) => ({
    workflow: workflow().id,
    step,
    character: state.character,
    ...(pack.ruleOptions ? { ruleOptions: ruleOptions() } : {}),
    ...(state.kept ? { kept: state.kept } : {}),
  });
  const listsOfPacks = new Map();
  const withOffered = (input) => {
    if (!manifest.offeredEntries) {
      return input;
    }
    const place = JSON.stringify(state.packs ?? []);
    if (!listsOfPacks.has(place)) {
      listsOfPacks.set(place, offeredLists({ pack, entries: known(), options: (request) => run('options', request) }));
    }
    return listsOfPacks.get(place)(input);
  };
  // Why: printing a step asks for the options of every step once per option, and a high level has thousands of them.
  const knownOptions = new Map();
  let characterOfOptions;
  const optionsOf = (step) => {
    const character = JSON.stringify([request(), state.packs, state.locale]);
    if (characterOfOptions !== character) {
      characterOfOptions = character;
      knownOptions.clear();
    }
    if (!knownOptions.has(step)) {
      knownOptions.set(step, run('options', withOffered(request(step))));
    }
    return knownOptions.get(step);
  };
  const issuesOf = (step) => run('validateStep', withOffered(request(step)));

  const isHidden = ({ id, hideEmpty, when }) => {
    const { gains, choices } = optionsOf(id);
    return (hideEmpty && !gains?.length && !choices?.length) || (when && !api.meetsPrerequisite(when, state.character));
  };
  const isChanging = () => state.workflow === 'create' && !!state.kept;
  // Why: Change choices has a details step of its own, which asks only for the alignment and has no text fields.
  const stepsOfRun = () => {
    const changed = isChanging() ? pack.workflows.find(({ id }) => id === 'change-choices').steps : [];
    return workflow().steps.map((step) => changed.find(({ id }) => id === 'details' && id === step.id) ?? step);
  };
  const visibleSteps = () => stepsOfRun().filter((step) => !isHidden(step));
  const openStep = () => visibleSteps().find(({ id }) => id === state.step) ?? fail('No step is open.', 'Use goto.');

  const only = (found, what, offered) =>
    found.length === 1
      ? found[0]
      : fail(`${found.length || 'No'} ${what}. Offered: ${offered.join(', ') || 'nothing'}`);
  const entryNamed = (name, types) => {
    const typed = known().filter(({ type }) => !types || types.includes(type));
    const found = typed.filter((entry) => isName(text(entry.name), name) || entry.id.endsWith(`:${name}`));
    return only(found, `entries are called ${name}`, found.map(({ id }) => id));
  };
  const cardsOf = (step) => {
    const { entries } = optionsOf(step.id);
    return known().filter((entry) => step.entries && api.matchesFilter(entry, step.entries) && (entries?.includes(entry.id) ?? true));
  };
  const choiceNamed = (name) => {
    const choices = optionsOf(openStep().id).choices ?? [];
    const found = choices.filter((open) => isName(labelOf(open), name) || open.key.endsWith(`:${name}`));
    // Why: the choice of everyone has no entry, so the app names it by its label alone and the others with "from".
    const own = found.length > 1 ? found.filter(({ key, choice }) => !key.includes(':') && !choice.feature) : [];
    if (own.length === 1) {
      return own[0];
    }
    return only(found, `choices are called ${name}`, choices.map((open) => `${labelOf(open)} (${open.key})`));
  };
  const offersOf = ({ choice }) => [
    ...(choice.options ?? choice.rows?.map(({ result }) => result) ?? []).map(({ id, label }) => ({ id, name: text(label), in: 'options' })),
    ...(choice.from ? known().filter((entry) => api.matchesFilter(entry, choice.from)) : []).map((entry) => ({ id: entry.id, name: text(entry.name), in: 'entries' })),
  ];
  const offered = (open, name) => {
    const offers = offersOf(open);
    return only(offers.filter((offer) => isName(offer.name, name)), `options are called ${name}`, offers.map((offer) => offer.name));
  };
  const select = (key, selection) => (state.character.choices[key] = selection);
  const english = (read) => {
    const { locale } = state;
    state.locale = 'en';
    try {
      return read();
    } finally {
      state.locale = locale;
    }
  };

  const startTrail = (run) => {
    delete state.picksBeforeSend;
    state.trail = { start: run ? null : structuredClone(state.character), runs: run ? [run] : [] };
  };
  const addRun = (kind, before) => {
    if (!state.trail) {
      return;
    }
    const taken = state.trail.runs.filter((run) => run.kind === kind).length;
    state.trail.runs.push({ kind, id: taken > 0 ? `${kind}-${taken + 1}` : kind, before, steps: [], after: [] });
  };
  const record = (...lines) => state.trail?.runs.at(-1)?.steps.at(-1)?.lines.push(...lines);
  const visit = (step, ...lines) => state.trail?.runs.at(-1)?.steps.push({ step, lines });
  const endRun = (...lines) => state.trail?.runs.at(-1)?.after.push(...lines);

  const ownerOf = (key) => key.slice(0, key.lastIndexOf('#'));

  // Why: the app heads a choice with the entry that owns it, not with its feature, such as From Warlock for Pact Magic.
  function originOf({ key, choice }) {
    const owner = ownerOf(key);
    return owner.includes(':') ? owner : (choice.feature ?? owner);
  }

  const fieldOf = (open, choices = optionsOf(openStep().id).choices ?? []) =>
    joinedLists(choices).find((members) => members.some(({ key }) => key === open.key)) ?? [open];

  function lineNameOf(open, choices = optionsOf(openStep().id).choices ?? []) {
    const field = fieldOf(open, choices);
    const headingOf = (members) => {
      const sameOwner = members.filter(({ key }) => ownerOf(key) === ownerOf(members[0].key));
      return [...new Set(sameOwner.map(labelOf))].join(', ');
    };
    const label = headingOf(field);
    const isUnique = joinedLists(choices).filter((members) => headingOf(members) === label).length <= 1;
    const isOfEntry = originOf(field[0]).includes(':');
    return isUnique || !isOfEntry ? flowText(label) : `${flowText(label)} from ${flowText(nameOf(originOf(field[0])))}`;
  }

  function pickNamesOf(members, open, picked, times = Infinity) {
    const offers = offersOf(open);
    const ids = members.flatMap(({ key }) =>
      key === open.key ? picked.map(({ id }) => id) : (state.picksBeforeSend?.[key] ?? picksOf(key)),
    );
    return api
      .numberedPicks(ids)
      .filter(({ pick }) => pick <= times)
      .map(({ id, pick }) => flowText(numbered(offers.find((offer) => offer.id === id)?.name ?? nameOf(id), pick)));
  }

  function resetValues(targets) {
    for (const target of targets) {
      const { default: start } = pack.values[target] ?? {};
      if (start === undefined) {
        delete state.character.values[target];
      } else {
        state.character.values[target] = start;
      }
    }
  }

  function dropChoice(key) {
    delete state.character.choices[key];
    delete state.picksBeforeSend?.[key];
  }

  function dropGranted(owner, options) {
    for (const { choice } of options.flatMap((option) => option.grants ?? []).filter((grant) => grant.type === 'choice')) {
      const key = `${owner}#${choice.id}`;
      dropGranted(owner, (choice.options ?? []).filter(({ id }) => picksOf(key).includes(id)));
      if (state.character.choices[key]) {
        resetValues(choice.targets ?? choice.items?.map(({ target }) => target) ?? []);
      }
      dropChoice(key);
    }
  }

  function inAppOrder(key, picked) {
    const before = state.picksBeforeSend?.[key] ?? picksOf(key);
    delete state.picksBeforeSend?.[key];
    const left = [...picked];
    const kept = before.flatMap((id) => {
      const index = left.findIndex((candidate) => candidate.id === id);
      return index < 0 ? [] : left.splice(index, 1);
    });
    return [...kept, ...left];
  }

  function notOffered({ key, choice }, numbers) {
    if (choice.type === 'budget') {
      const items = new Map(choice.items.map((item) => [item.target, item]));
      const isInRange = Object.entries(numbers).every(([target, value]) => items.get(target)?.costs[value - items.get(target).min] !== undefined);
      const spent = isInRange && choice.items.reduce((sum, { target, min, costs }) => sum + costs[(numbers[target] ?? min) - min], 0);
      return isInRange && spent <= choice.budget ? undefined : 'the range and the points do not allow these numbers';
    }
    const pools = choice.type === 'roll' ? [state.character.choices[key]?.rolls ?? []] : choice.patterns;
    const isOffered =
      Object.keys(numbers).every((target) => choice.targets.includes(target)) &&
      pools.some((pool) => isPartOf(Object.values(numbers), pool));
    return isOffered ? undefined : `the choice hands out ${pools.map((pool) => pool.join(', ')).join(' or ') || 'nothing yet'}`;
  }

  function canRoll({ dice, targets }, numbers) {
    const [, count, sides, kept = count] = /^(\d+)d(\d+)(?:k[hl](\d+))?$/.exec(dice) ?? fail(`Unknown dice ${dice}.`);
    return numbers.length === targets.length && numbers.every((number) => number >= Number(kept) && number <= kept * sides);
  }
  const picksOf = (key) => api.pickedIds(state.character.choices[key]);
  const stateOf = (key) => optionsOf(openStep().id).states?.[key];
  const topEntries = () => state.character.entries.map(({ id }) => id);
  const finished = () => (state.character && !state.workflow ? state.character : fail('No finished character.', 'Use finish first.'));
  const rememberKept = () => (state.kept = structuredClone({ choices: state.character.choices, entries: topEntries() }));

  function lockOf({ key, choice }, id, isFurther = false) {
    const others = choice.count !== undefined && api.countRange(choice.count).max === 1 ? [] : picksOf(key);
    const kept = api.pickedIds(state.kept?.choices[key]);
    return picksOf(key).includes(id) && !isFurther
      ? undefined
      : stateOf(key)?.limits?.find((limit) => limit.options.includes(id) && api.isLimitBroken(limit, [...others, id], kept))?.reason;
  }

  const questionOf = (key, id) => (picksOf(key).includes(id) ? undefined : stateOf(key)?.options?.[id]?.confirm);

  function store(key, picked) {
    const selection = Object.fromEntries(
      Object.entries(Object.groupBy(picked, (pick) => pick.in)).map(([part, picks]) => [part, picks.map(({ id }) => id)]),
    );
    if (picked.length > 0) {
      select(key, selection);
    } else {
      delete state.character.choices[key];
    }
    return `${key} = ${JSON.stringify(selection)}`;
  }

  function pick(open, wanted) {
    const { key } = open;
    const before = state.character.choices[key];
    const picked = inAppOrder(key, wanted);
    const held = picksOf(key);
    const isHeld = ({ id }) => {
      const index = held.indexOf(id);
      return index >= 0 && held.splice(index, 1).length > 0;
    };
    const isStored = picked.map(isHeld);
    const stored = picked.filter((_, index) => isStored[index]);
    store(key, stored);
    for (const next of picked.filter((_, index) => !isStored[index])) {
      const isFurther = picksOf(key).includes(next.id);
      const isOnce = isFurther && !stateOf(key)?.options?.[next.id]?.repeatable;
      const locked = isOnce ? 'the app offers it only once' : lockOf(open, next.id, isFurther);
      const question = questionOf(key, next.id);
      const isAgreed = state.agreed?.key === key && state.agreed.id === next.id;
      if (locked || (question && !isAgreed)) {
        before ? select(key, before) : delete state.character.choices[key];
        fail(
          locked ? `${next.name} is locked: ${locked}` : `${next.name} asks first: ${question.title} ${question.description ?? ''}`,
          locked ? undefined : `Choose without it, then: confirm "${text(open.choice.label)}" "${next.name}"`,
        );
      }
      stored.push(next);
      store(key, stored);
    }
    delete state.agreed;
    return store(key, picked);
  }

  function basesOfPick(key, id) {
    const bases = new Set(stateOf(key)?.options?.[id]?.choices ?? []);
    const found = traced();
    const queue = [id];
    for (const next of queue) {
      for (const open of found.find((one) => one.id === next)?.choices ?? []) {
        const { base } = api.splitPickKey(open.key);
        if (!bases.has(base)) {
          bases.add(base);
          queue.push(...Object.keys(state.character.choices).flatMap((other) => (api.splitPickKey(other).base === base ? picksOf(other) : [])));
        }
      }
    }
    return bases;
  }

  function unpick([name, option, number = '1']) {
    const open = choiceNamed(name);
    const { key } = open;
    const { id, name: optionName } = offered(open, option);
    const held = picksOf(key);
    const times = held.filter((other) => other === id).length;
    const pick = Number(number);
    if (!(pick >= 1 && pick <= times)) {
      fail(`${optionName} is picked ${times} times, there is no pick ${number}.`);
    }
    const line = english(() => `click ${flowText(numbered(offered(open, option).name, pick))}`);
    const before = openKeys();
    const { choices } = state.character;
    // Why: the answers of a pick that another choice takes too stay with that one.
    const without = { ...state.character, choices: { ...choices, [key]: { entries: held.filter((other) => other !== id) } } };
    const beside = new Set(tracedOf(without).flatMap((found) => found.choices.map((other) => other.key)));
    for (const base of basesOfPick(key, id)) {
      const answers = Array.from({ length: times - pick + 1 }, (_, index) => api.pickKey(base, pick + index)).filter((other) => !beside.has(other));
      for (const [index, other] of answers.entries()) {
        const next = choices[answers[index + 1]];
        if (next) {
          choices[other] = next;
        } else {
          delete choices[other];
        }
      }
    }
    const at = held.flatMap((other, index) => (other === id ? [index] : []))[pick - 1];
    store(key, held.filter((_, index) => index !== at).map((other) => ({ id: other, in: 'entries' })));
    dropOrphans(before);
    record(line);
    return `${key} = ${JSON.stringify(choices[key])}`;
  }

  function viewGroupOf(id) {
    const entry = find(id);
    const view = entry && pack.entryViews?.[entry.type];
    const group = view && api.groupOf(view, entry);
    return group && { label: text(group.label), order: view.groups.findIndex((other) => other.id === group.id) };
  }

  function describeChoice(open) {
    const { key, choice } = open;
    const offers = offersOf(open);
    const head = `${labelOf(open)} (${key}, ${choice.type}): ${offers.map(({ name }) => name).join(', ')}`;
    const shown = stateOf(key);
    const ids = offers.filter((offer) => offer.in === 'entries').map(({ id }) => id);
    const described = ids.length > 0 ? run('describeOptions', { entries: ids }) : {};
    const groupOf = ({ id }) => shown?.options?.[id]?.group ?? described[id]?.group ?? viewGroupOf(id);
    const groups = Map.groupBy(
      offers.filter((offer) => groupOf(offer)).sort((a, b) => groupOf(a).order - groupOf(b).order),
      (offer) => groupOf(offer).label,
    );
    if (!shown && groups.size === 0) {
      return head;
    }
    const { min, max } = api.countRange(choice.count ?? 1);
    const locks = Map.groupBy(offers.filter(({ id }) => lockOf(open, id)), ({ id }) => lockOf(open, id));
    const asking = offers.filter(({ id }) => !lockOf(open, id) && questionOf(key, id));
    const names = (list) => list.map(({ name }) => name).join(', ');
    return [
      head,
      ...(shown?.description ? [`  ${shown.description}`] : []),
      `  count: ${min === max ? max : `${min} to ${max}`}`,
      ...(shown?.owned ?? []).map(({ label, origin }) => `  known: ${label} (${origin})`),
      ...[...groups].map(([label, list]) => `  ${label}: ${names(list)}`),
      ...[...locks].map(([reason, list]) => `  locked: ${names(list)} – ${reason}`),
      ...(asking.length > 0 ? [`  asks first: ${names(asking)}`] : []),
    ].join('\n');
  }

  const isAllowedAddition = (entry) => (pack.additionKinds ?? []).find(({ from }) => api.matchesFilter(entry, from));
  const ownerKind = (entry) =>
    (pack.additionKinds ?? []).find(({ from, ownerMayAdd }) => ownerMayAdd && api.matchesFilter(entry, from));

  function addAddition(entry, kind) {
    const rest = (state.character.additions ?? []).filter(({ id }) => id !== entry.id);
    state.character.additions = [...rest, { id: entry.id, ...(kind.as ? { as: kind.as } : {}) }];
    state.written = (state.written ?? []).filter((id) => id !== entry.id);
  }

  function addedNamed(name) {
    const additions = state.character.additions ?? [];
    const found = additions.filter(({ id }) => isName(nameOf(id), name) || id.endsWith(`:${name}`));
    return only(found, `additions are called ${name}`, additions.map((addition) => nameOf(addition.id))).id;
  }

  function removeAddition(id) {
    state.character.additions = state.character.additions.filter((addition) => addition.id !== id);
  }

  const tracedOf = (character) => api.traceEntries(character, find, api.entryLevelsOf(pack));
  const traced = () => tracedOf(state.character);
  const openKeys = () => traced().flatMap(({ choices }) => choices.map(({ key }) => key));

  // Why: a level that goes to another class closes choices of the class before, which stays with the character.
  function dropOrphans(openBefore = []) {
    const ids = new Set(traced().map(({ id }) => id));
    const open = new Set(openKeys());
    const closed = new Set(openBefore.filter((key) => !open.has(key)));
    const orphans = Object.keys(state.character.choices).filter(
      (key) => closed.has(key) || (ownerOf(key).includes(':') && !ids.has(ownerOf(key))),
    );
    orphans.forEach((key) => dropChoice(key));
    if (orphans.length > 0) {
      dropOrphans(openBefore);
    }
  }

  const createSteps = () => pack.workflows.find(({ id }) => id === 'create').steps;
  const createRequest = (step) => ({ workflow: 'create', step: step.id, character: finished() });
  const chosenChoices = () =>
    createSteps()
      .flatMap((step) => run('options', createRequest(step)).choices ?? [])
      .filter(({ key }) => finished().choices[key]);
  const changeableChoices = () => chosenChoices().filter(({ choice }) => api.changesOf(choice).length > 0);

  function picksText(key) {
    const { entries: picked = [], options = [], assign = {} } = state.character.choices[key];
    const assigned = Object.entries(assign).map(([target, value]) => `${target} ${value}`);
    return [...picked.map((id) => nameOf(id)), ...options, ...assigned].join(', ');
  }

  const changesText = (choice) =>
    api
      .changesOf(choice)
      .map(({ at, count }) => (count ? `${at} ${count} new` : at))
      .join(', ');

  const rowOf = ({ key, choice }) => choice.feature ?? key.slice(0, key.lastIndexOf('#'));

  function offerOf({ options, from }) {
    const sorted = (values) => (values ? [...values].sort() : null);
    const { types, tags, anyTags, ids, exceptIds } = from ?? {};
    return JSON.stringify([sorted(options?.map(({ id }) => id)), from ? [types, tags, anyTags, ids, exceptIds].map(sorted) : null]);
  }

  // Why: the app shows the choices of one list as one, named after the first, but only when their offers are equal.
  const joinedLists = (choices) => [
    ...Map.groupBy(choices, ({ key, choice }) => (choice.list ? `${choice.list} ${offerOf(choice)}` : key)).values(),
  ];

  function features() {
    const { groups = [], entries = [], actions = [], resources = {} } = stats();
    const lists = joinedLists(chosenChoices());
    const used = state.character.play?.used ?? {};
    const rowText = ({ id }) => {
      const uses = new Set(actions.flatMap(({ entry, resource }) => (entry === id && resource ? [resource] : [])));
      const usesText = (resource) => {
        const { max, recharge, recharges } = resources[resource];
        const rests = recharges?.map(({ rest, amount }) => `${rest} ${amount}`).join(', ') ?? recharge;
        return `${text(pack.values?.[resource]?.label) || resource} ${max - (used[resource] ?? 0)}/${max} (${rests})`;
      };
      const chosen = lists.filter(([first]) => rowOf(first) === id).map((members) => {
        const [{ choice }] = members;
        const changes = changesText(choice);
        return `${text(choice.label)}: ${members.map(({ key }) => picksText(key)).join(', ')}${changes ? ` [${changes}]` : ''}`;
      });
      return `- ${[nameOf(id), ...[...uses].map(usesText), ...chosen].join(' | ')}`;
    };
    const rows = entries.filter(({ id }) => ['feature', 'feat'].includes(find(id)?.type));
    return [...groups, { id: undefined, label: 'No group' }]
      .flatMap(({ id, label }) => {
        const inGroup = rows.filter(({ group }) => group === id);
        return inGroup.length > 0 ? [`### ${text(label)}`, ...inGroup.map(rowText)] : [];
      })
      .join('\n');
  }

  const factText = (data, { path, format, flags }) => {
    const value = path.split('.').reduce((found, key) => found?.[key], data);
    return format === 'flags' ? flags.filter(({ key }) => value?.[key]).map(({ label }) => text(label)).join(', ') : text(value);
  };

  function spells() {
    const { values, texts = {}, groups = [], entries = [], resources = {} } = stats();
    const rolls = run('describeRolls', { character: state.character });
    const fields = pack.sheet.sections.flatMap(({ fields }) => fields).filter(({ bind }) => bind === 'entries:spell');
    const { exceptRoles, roleLabels = {} } = fields.find(({ table }) => table);
    const { facts, badges } = pack.entryViews.spell;
    const used = state.character.play?.used ?? {};
    const own = rolls.find(({ id }) => id === 'spell-attack');
    const top = [
      ...(texts.spellcastingModifier ? [`Spellcasting Modifier: ${text(texts.spellcastingModifier)}`] : []),
      ...(own ? [`Spell Attack: ${values.spellAttack}, rolls ${own.stat} ${outcomeText(own)}`] : []),
      ...(values.spellSaveDc === undefined ? [] : [`Spell Save DC: ${values.spellSaveDc}`]),
    ].join(' | ');
    const slotText = (id) => {
      const { max, recharge, recharges } = resources[id];
      const rests = recharges?.map(({ rest }) => rest).join(', ') ?? recharge;
      return `${text(pack.values[id]?.label)} ${max - (used[id] ?? 0)}/${max} (${rests})`;
    };
    const rowText = ({ id, roles = [] }) => {
      const { data } = find(id);
      const marks = [
        ...roles.filter((role) => roleLabels[role]).map((role) => text(roleLabels[role])),
        ...badges.filter(({ entry, path }) => entry && data[path]).map(({ label }) => text(label)),
      ];
      const described = rolls.filter((roll) => roll.entry === id);
      return [
        `- ${nameOf(id)}`,
        ...facts.filter(({ listOnly }) => !listOnly).map((fact) => `${text(fact.label)} ${factText(data, fact)}`),
        ...(marks.length > 0 ? [marks.join(', ')] : []),
        ...(described.length > 0 ? [described.map((roll) => `${roll.label}: ${roll.type === 'attack' && roll.stat ? `${roll.stat} ` : ''}${outcomeText(roll)}`).join('; ')] : []),
      ].join(' | ');
    };
    const spellEntries = entries.filter(({ id }) => find(id)?.type === 'spell');
    const rows = spellEntries.filter(({ roles }) => !roles?.every((role) => exceptRoles.includes(role)));
    const book = spellEntries.filter(({ roles }) => roles?.includes('spellbook'));
    const tables = groups
      .filter(({ id }) => id.startsWith('spell-level-'))
      .flatMap(({ id, label, resources: slots = [] }) => [
        [`### ${text(label)}`, ...slots.map(slotText)].join(' | '),
        ...rows.filter(({ group }) => group === id).map(rowText),
      ]);
    const bookLines = Map.groupBy(book, ({ id }) => find(id).data.level);
    return [
      top,
      ...tables,
      ...(book.length > 0 ? [`### Spellbook (${book.length})`] : []),
      ...[...bookLines].sort(([a], [b]) => a - b).map(([level, list]) => `level ${level}: ${list.map(({ id }) => nameOf(id)).join(', ')}`),
    ]
      .filter(Boolean)
      .join('\n');
  }

  function pencils() {
    const spellChoices = changeableChoices().filter(({ choice }) => choice.from?.types?.includes('spell'));
    return (
      joinedLists(spellChoices)
        .map((members) => {
          const [{ key, choice }] = members;
          const picks = members.map((member) => picksText(member.key)).join(', ');
          return `${text(choice.label)} (${choice.list ?? key}) under ${nameOf(rowOf(members[0]))}: ${picks} [${changesText(choice)}]`;
        })
        .join('\n') || 'nothing'
    );
  }

  // Why: the choices of one list share the number of changes, also when they offer different spells.
  function requireChangesLeft(open, choices, before) {
    const [{ at, count }] = api.changesOf(open.choice);
    const isSharer = ({ key, choice }) => key === open.key || (open.choice.list !== undefined && choice.list === open.choice.list);
    const sharers = choices.filter(isSharer);
    const former = sharers.flatMap(({ key }) => api.pickedIds(before.choices[key]));
    const added = sharers.flatMap(({ key }) => picksOf(key)).filter((id) => {
      const index = former.indexOf(id);
      return index < 0 || former.splice(index, 1).length === 0;
    });
    if (count !== undefined && added.length > count) {
      state.character = before;
      fail(`Only ${count} can change at a ${at}, not ${added.map((id) => nameOf(id)).join(', ')}.`);
    }
  }

  function change(args) {
    const choices = changeableChoices();
    const before = structuredClone(state.character);
    const ends = args.flatMap((arg, index) => (arg === 'and' ? [index] : []));
    const parts = [...ends, args.length].map((end, index) => args.slice(index === 0 ? 0 : ends[index - 1] + 1, end));
    const changed = parts.map(([name, ...picks]) => {
      const found = choices.filter((open) => isName(labelOf(open), name) || open.key.endsWith(`:${name}`));
      const open = only(found, `choices that can be changed are called ${name}`, choices.map((one) => `${labelOf(one)} (${one.key})`));
      const picked = picks.map((pick) => offered(open, pick));
      return { open, picked, lines: english(() => changeLines(open, choices, picked)) };
    });
    const [{ lines }] = changed;
    if (new Set(changed.map((one) => one.lines.open.join())).size > 1) {
      fail('These choices stand in different dialogs, change them one after the other.');
    }
    for (const one of changed) {
      store(one.open.key, inAppOrder(one.open.key, one.picked));
      requireChangesLeft(one.open, choices, before);
    }
    dropOrphans();
    const issues = createSteps().flatMap((step) => run('validateStep', withOffered(createRequest(step))).map(({ message }) => `${step.id}: ${message}`));
    if (issues.length > 0) {
      state.character = before;
      fail(`The choice cannot be changed like this.\n${issues.join('\n')}`);
    }
    addRun('change', lines.open);
    visit('change', ...changed.map((one) => one.lines.choose));
    endRun('click "Save"', 'click "Dismiss"');
    const { used = {}, conditions = {} } = state.character.play ?? {};
    if (state.trail && Object.keys({ ...used, ...conditions }).length > 0) {
      state.trail.blocked = 'the rest before a change restores what play has set, the driver only changes the choice';
    }
    return changed.map((one) => `${one.open.key} = ${JSON.stringify(state.character.choices[one.open.key])}`).join('\n');
  }

  function changeLines(open, choices, picked) {
    const [{ at }] = api.changesOf(open.choice);
    const rest = pack.sheet.rests.find(({ id }) => id === at) ?? fail(`The pack has no rest ${at}.`);
    const atRest = choices.filter(({ choice }) => api.changesOf(choice).some((change) => change.at === at));
    const lists = joinedLists(atRest);
    const row = lists.filter(([first]) => rowOf(first) === rowOf(open));
    const members = row.find((list) => list.some(({ key }) => key === open.key));
    const title = row.length > 1 ? nameOf(rowOf(open)) : text(members[0].choice.label);
    const name = lineNameOf(open, row.flat());
    const names = pickNamesOf(members, open, picked);
    return {
      // Why: a rest that spends a resource asks how much before it happens.
      open: [`click ${flowText(text(rest.label))}`, ...(rest.spends ? ['click "Rest"'] : []), 'click "Dismiss"', `click ${flowText(`Change ${title}`)}`],
      choose: `choose ${name} ${names.join(' ')}`,
    };
  }

  function surface([name, ...wanted]) {
    const { trail, character } = state;
    if (!/^[\w-]+$/.test(name ?? '')) {
      fail('Expected a name of letters, digits, "_" and "-".');
    }
    if (!trail) {
      fail('Nothing to replay.', 'Start with create.');
    }
    if (trail.blocked) {
      fail(`The preview of the app cannot play this drive: ${trail.blocked}.`);
    }
    const switched = (pack.ruleOptions ?? []).filter((rule) => ruleOptions()[rule.id] !== rule.default);
    if (switched.length > 0) {
      fail(`The preview of the app cannot play this drive: it has no campaign that switches ${switched.map(({ id }) => id).join(', ')}.`);
    }
    const steps = [...new Set(trail.runs.flatMap((run) => run.steps.map(({ step }) => step)))];
    const unknown = wanted.filter((step) => !steps.includes(step));
    if (unknown.length > 0) {
      fail(`No step ${unknown.join(', ')} was open. Open: ${steps.join(', ') || 'none'}`);
    }
    const lines = trail.runs.flatMap((run) => [
      ...run.before,
      ...run.steps.flatMap(({ step, lines: visited }, index) => {
        const isLast = !run.steps.slice(index + 1).some((later) => later.step === step);
        const isWanted = wanted.length === 0 || wanted.includes(step);
        return isLast && isWanted ? [...visited, `shot ${step === 'change' ? run.id : `${run.id}-${step}`}`] : visited;
      }),
      ...run.after,
    ]);
    if (lines.length === 0) {
      fail('Nothing to replay since the character was changed outside of a workflow.');
    }
    const out = join(folder, `${name}.surface`);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const flow = join(out, `${name}.flow`);
    const played = join(out, 'character.json');
    const expected = join(out, 'expected.json');
    writeFileSync(flow, `${lines.join('\n')}\n`);
    writeFileSync(expected, JSON.stringify(character, null, 2));
    const start = trail.start ? join(out, 'start.json') : undefined;
    if (start) {
      writeFileSync(start, JSON.stringify(trail.start, null, 2));
    }
    const args = ['--flow', flow, '--output', played, ...(start ? ['--character', start] : [])];
    const { count, missing } = preview(args, out, state.packs ?? [], 'The surface did not take the drive');
    if (missing) {
      unpictured.push(`surface of ${name}`);
      return [
        `${relative(root, out)}/`,
        `MISSING surface of ${name}: steps ${wanted.join(', ') || 'every step'}, not played and not compared – ${missing}`,
      ].join('\n');
    }
    removeOnOtherPackage(out);
    const output = JSON.parse(readFileSync(played, 'utf8'));
    const found = differences(JSON.parse(readFileSync(expected, 'utf8')), output.character ?? output);
    if (found.length > 0) {
      fail(`The character of the surface differs from the one of the script host, see ${relative(root, out)}/\n${found.join('\n')}`);
    }
    return `the surface has the same character, ${count} pictures in ${relative(root, out)}/`;
  }

  const kindOf = (item) => {
    const entry = 'entry' in item ? find(item.entry) : null;
    const view = entry?.data && pack.entryViews?.[entry.type];
    return view ? api.groupOf(view, entry)?.label : undefined;
  };
  const carriedName = (item, locale) => ('entry' in item ? nameOf(item.entry, locale) : item.name);
  const weightFact = (item) => {
    const entry = 'entry' in item ? find(item.entry) : null;
    return pack.entryViews?.[entry?.type]?.facts?.find(({ id }) => id === 'weight');
  };

  function weightLine(derived, field, locale) {
    const weighed = Object.values(derived.inventory ?? {}).filter((item) => weightFact(item));
    const carriedWeight = weighed.reduce((sum, item) => sum + (find(item.entry).data?.weight ?? 0) * item.quantity, 0);
    const capacity = derived.values[field.max?.split('.')[1]];
    if (weighed.length === 0) {
      return [];
    }
    return [`${text(weightFact(weighed[0]).label, locale)}: ${Number(carriedWeight.toFixed(2))}/${capacity}`];
  }

  const itemField = () => pack.sheet.sections.flatMap(({ fields }) => fields).find(({ widget }) => widget === 'inventory');

  function carried(name, row) {
    const { inventory } = stats();
    const rows = Object.entries(inventory).filter(([, item]) => isName(carriedName(item), name));
    const offeredRows = Object.values(inventory).map((item) => carriedName(item));
    const chosen = row === undefined ? rows : rows.slice(Number(row) - 1, Number(row));
    return [inventory, ...only(chosen, `carried items are called ${name}${row ? `, row ${row}` : ''}`, offeredRows)];
  }

  function storeInventory(inventory) {
    const stored = Object.entries(inventory).map(([id, { stateLocks: _, ...item }]) => [id, item]);
    state.character.play = { ...state.character.play, inventory: Object.fromEntries(stored) };
  }

  // Why: what a player changes in the choices reaches a stored inventory as the difference of the starting inventory.
  function bringStartingItems(before) {
    const inventory = state.character.play?.inventory;
    if (!inventory) {
      return [];
    }
    const quantitiesOf = (character) => {
      const { inventory: _, ...play } = character.play;
      const rows = Object.values(run('deriveStats', { ...character, play }).inventory ?? {}).filter((item) => 'entry' in item);
      return Map.groupBy(rows, ({ entry }) => entry);
    };
    const sumOf = (rows = []) => rows.reduce((sum, { quantity }) => sum + quantity, 0);
    const [former, next] = [quantitiesOf(before), quantitiesOf(state.character)];
    const stored = structuredClone(inventory);
    const lines = [...new Set([...former.keys(), ...next.keys()])].flatMap((entry) => {
      const difference = sumOf(next.get(entry)) - sumOf(former.get(entry));
      const rows = Object.entries(stored).filter(([, item]) => item.entry === entry && !item.note);
      if (difference > 0 && rows.length > 0) {
        rows[0][1].quantity += difference;
      } else if (difference > 0) {
        const { stateLocks: _, ...item } = next.get(entry)[0];
        const base = entry.split(':').slice(1).join('-');
        stored[stored[base] ? `${base}-${Object.keys(stored).length}` : base] = { ...item, quantity: difference };
      }
      let left = -Math.min(0, difference);
      for (const [id, item] of rows.sort(([, a], [, b]) => Number(a.equipped ?? false) - Number(b.equipped ?? false))) {
        const taken = Math.min(left, item.quantity);
        left -= taken;
        item.quantity -= taken;
        if (item.quantity === 0) {
          delete stored[id];
        }
      }
      return difference === 0 ? [] : [`${nameOf(entry)} ${difference > 0 ? '+' : ''}${difference}`];
    });
    state.character.play.inventory = stored;
    return lines;
  }

  function unpack([name, row]) {
    const [inventory, id, item] = carried(name, row);
    const contents = ('entry' in item && find(item.entry)?.contents) || fail(`${name} offers no Unpack.`);
    const next = { ...inventory };
    if (item.quantity > 1) {
      next[id] = { ...item, quantity: item.quantity - 1 };
    } else {
      delete next[id];
    }
    for (const { entry, quantity } of contents) {
      const part = find(entry) ?? fail(`${name} cannot be unpacked, ${entry} is unknown.`);
      const held = Object.entries(next).find(([, other]) => other.entry === entry && !other.note);
      const [key, row] = held ?? [`${id}-${entry.split(':').at(-1)}`, { entry, quantity: 0, ...(equippedTypes.includes(part.type) ? { equipped: false } : {}) }];
      next[key] = { ...row, quantity: row.quantity + quantity };
    }
    storeInventory(next);
    return contents.map(({ entry, quantity }) => `${nameOf(entry)} ×${quantity}`).join(', ');
  }

  function wear([name, row], equipped) {
    const [inventory, id, item] = carried(name, row);
    if (item.equipped === undefined) {
      fail(`${name} cannot be put on.`);
    }
    storeInventory({ ...inventory, [id]: { ...item, equipped } });
  }

  function attune([name, row], isOn) {
    const [inventory, id, item] = carried(name, row);
    const itemState = itemField()?.itemState ?? fail('The inventory has no item state.');
    if (item.states?.[itemState.id] === undefined) {
      fail(`${name} offers no ${text(itemState.title)}.`);
    }
    if (isOn && item.states[itemState.id] !== true) {
      const others = Object.entries(inventory).filter(([other, { states }]) => other !== id && states?.[itemState.id]);
      const places = itemState.limit && (stats().resources?.[itemState.limit.resource]?.max ?? 0);
      const reason =
        text(item.stateLocks?.[itemState.id]) ||
        (itemState.single && others.some(([, other]) => other.entry === item.entry) && text(itemState.single)) ||
        (itemState.limit && others.length >= places && text(itemState.limit.reason));
      if (reason) {
        fail(`${name} is refused: ${reason}`);
      }
    }
    storeInventory({ ...inventory, [id]: { ...item, states: { ...item.states, [itemState.id]: isOn } } });
  }

  function play(args) {
    finished();
    const { resources = {} } = stats();
    const field = pack.sheet.sections.flatMap(({ fields }) => fields).find(({ widget }) => widget === 'conditions');
    const conditions = known().filter((entry) => api.matchesFilter(entry, field.from));
    const used = {};
    const active = {};
    for (const arg of args.map(String)) {
      const [name, amount = '1', ...rest] = arg.split('=');
      const exact = conditions.find(({ id }) => id === name);
      const found = exact ? [exact] : conditions.filter(({ id }) => id.endsWith(`:${name}`));
      const isResource = Object.hasOwn(resources, name);
      if (!isResource && found.length === 0) {
        fail(
          `Unknown resource or condition ${name}. Resources: ${Object.keys(resources).join(', ')}. Conditions: ${conditions.map(({ id }) => id.split(':').at(-1)).join(', ')}`,
        );
      }
      const condition = isResource ? undefined : only(found, `conditions are called ${name}`, found.map(({ id }) => id));
      const max = isResource ? resources[name].max : (field.levels?.[condition.id] ?? 1);
      if (rest.length > 0 || !/^[1-9]\d*$/.test(amount) || Number(amount) > max || (isResource && !arg.includes('='))) {
        fail(`Expected ${isResource ? `${name}=<used>` : name} from 1 to ${max}, got ${arg}`);
      }
      if (isResource) {
        used[name] = Number(amount);
      } else {
        active[condition.id] = Number(amount);
      }
    }
    state.character.play = { ...state.character.play, used, conditions: active };
    return `used = ${JSON.stringify(used)}, conditions = ${JSON.stringify(active)}`;
  }

  function override([name, amount]) {
    finished();
    const editable = pack.sheet.sections
      .flatMap(({ fields }) => fields)
      .filter(({ edit }) => edit === 'override')
      .map(({ bind }) => bind.replace(/^(values|abilities)\./, ''));
    if (!editable.includes(name)) {
      fail(`${name} cannot be set by hand. Values: ${editable.join(', ')}`);
    }
    if (amount !== 'off' && !/^-?\d+$/.test(amount)) {
      fail(`Expected a whole number or off, got ${amount}`);
    }
    const { [name]: _, ...others } = state.character.play?.overrides ?? {};
    const overrides = { ...others, ...(amount === 'off' ? {} : { [name]: Number(amount) }) };
    state.character.play = { ...state.character.play, overrides };
    return `overrides = ${JSON.stringify(overrides)}`;
  }

  function note(args) {
    finished();
    if (args.length !== 2) {
      fail(`Expected a group and a text, both in quotes, got ${args.length} arguments`);
    }
    const [name, value] = args;
    const groups = pack.sheet.sections.flatMap(({ fields }) => fields).filter(({ widget }) => widget === 'notes');
    const { bind } = only(
      groups.filter(({ label }) => isName(text(label), name)),
      `groups of notes are called ${name}`,
      groups.map(({ label }) => text(label)),
    );
    const stored = String(value).trim();
    const play = { ...state.character.play };
    const [, id] = bind.split('.');
    if (id) {
      const { [id]: _, ...others } = play.noteGroups ?? {};
      play.noteGroups = { ...others, ...(stored ? { [id]: stored } : {}) };
    } else if (stored) {
      play.notes = stored;
    } else {
      delete play.notes;
    }
    state.character.play = play;
    return `${bind} = ${JSON.stringify(stored)}`;
  }

  const damageText = ({ text, label, alternative }) => (alternative ? `or ${label}: ${text}` : text);
  const diceOf = (roll) => (roll.circumstance?.tone === 'impossible' ? ['—'] : [roll.text, ...(roll.damage ?? []).map(damageText)]);
  const outcomeText = (roll) =>
    [
      diceOf(roll).join(', '),
      ...(roll.circumstance ? [`${roll.circumstance.label}: ${roll.circumstance.reason}`] : []),
    ].join(', ');
  const rollText = (roll) => `${roll.label ?? nameOf(roll.entry)}: ${outcomeText(roll)}`;

  function markText({ label, entry, description }, locale) {
    const explanation = entry ? (find(entry) ?? fail(`The mark ${text(label, locale)} names the entry ${entry}, which does not exist.`)).description : description;
    return `* ${text(label, locale)}: ${text(explanation, locale)}`;
  }

  function actionLine(action, { derived, rolls, locale }) {
    const named = (action.rolls ?? []).map((id) => rolls.find((roll) => roll.id === id) ?? fail(`${action.id} names the roll ${id}, which does not exist.`));
    const atSaves = new Set(named.flatMap(({ type, damage = [] }) => (type === 'save' ? damage.map(({ id }) => id) : [])));
    const own = named.filter(({ id }) => !atSaves.has(id));
    const max = derived.resources?.[action.resource]?.max;
    const uses = action.resource
      ? [`${text(pack.values?.[action.resource]?.label, locale) || action.resource} ${max - (state.character.play?.used?.[action.resource] ?? 0)}/${max}`]
      : [];
    const properties = action.properties ? [text(action.properties, locale)] : own.flatMap(({ notes }) => notes ?? []);
    const parts = [
      ...(own.length > 0 ? [own.map(outcomeText).join('; ')] : []),
      ...(action.range ? [`Range ${text(action.range, locale)}`] : []),
      ...properties,
      ...uses,
      ...(action.marks ?? []).map((mark) => markText(mark, locale)),
      ...(action.description ? [text(action.description, locale)] : []),
    ];
    return `- ${text(action.label, locale)}${action.general ? ' (general)' : ''}: ${parts.join(' | ')}`;
  }

  function actionLines(found) {
    const groups = [...(pack.sheet.actionGroups ?? []), { id: undefined, label: { en: 'Other', de: 'Sonstiges' } }];
    return groups.flatMap(({ id, label }) => {
      const inGroup = (found.derived.actions ?? []).filter(({ group }) => group === id);
      return inGroup.length > 0 ? [`### ${text(label, found.locale)}`, ...inGroup.map((action) => actionLine(action, found))] : [];
    });
  }

  const linkText = (id, locale) => {
    const rule = find(pack.values?.[id]?.entry);
    return rule ? ` [rule: ${text(rule.name, locale)}]` : '';
  };

  function valueText(id, number, layout, locale, isSigned = false) {
    const value = isSigned && number >= 0 ? `+${number}` : number;
    const label = text(pack.values?.[id]?.label, locale) || id;
    const [, name, unit] = (layout === 'list' && /^(.+?)\s*\(([^()]+)\)$/.exec(label)) || [];
    return `${name ?? label} ${value}${unit ? ` ${unit}` : ''}${linkText(id, locale)}`;
  }

  function fieldLines(field, layout, { derived, rolls, locale }) {
    const [scope, ...rest] = field.bind.split(/[.:]/);
    const key = rest.join('.');
    const label = text(field.label ?? pack.values?.[key]?.label, locale) || key;
    const isWanted = (id) => (!key || isBelow(id, key)) && !field.except?.some((except) => isBelow(id, except));
    switch (scope) {
      case 'values': {
        const shown = Object.entries(derived.values)
          .filter(([id]) => (['value-list', 'ability'].includes(field.widget) ? isWanted(id) : id === key))
          .filter(([, value]) => value !== 0 || !(field.flags || field.hideEmpty));
        if (field.flags) {
          const names = shown.map(([id]) => `${text(pack.values?.[id]?.label, locale) || id}${linkText(id, locale)}`);
          return names.length > 0 ? [`${label}: ${names.join(', ')}`] : [];
        }
        const lines = shown.map(([id, value]) => valueText(id, value, field.widget === 'value-list' ? layout : undefined, locale, field.signed));
        const fieldRolls = rolls.filter(({ id }) => id === field.roll || field.rolls?.includes(id)).map((roll) => `  ${rollText(roll)}`);
        return [...lines, ...fieldRolls];
      }
      case 'resources':
        return Object.entries(derived.resources ?? {})
          .filter(([id, { max }]) => isWanted(id) && max > 0)
          .map(([id, { max }]) => `${text(pack.values?.[id]?.label, locale) || id} ${max - (state.character.play?.used?.[id] ?? 0)}/${max}`);
      case 'data': {
        const stored = rest.reduce((found, part) => found?.[part], state.character.data);
        return stored ? [`${label}: ${stored}`] : [];
      }
      case 'notes': {
        const written = key ? state.character.play?.noteGroups?.[key] : state.character.play?.notes;
        return written ? [`${label}: ${written}`] : [];
      }
      case 'texts':
        return derived.texts?.[key] ? [`${label}: ${text(derived.texts[key], locale)}`] : [];
      case 'entries': {
        const isShown = ({ id, roles }) =>
          find(id)?.type === key &&
          (!field.from || api.matchesFilter(find(id), field.from)) &&
          (!field.roles || (roles ?? []).some((role) => field.roles.includes(role))) &&
          !(roles && roles.every((role) => field.exceptRoles?.includes(role)));
        const names = (derived.entries ?? []).filter(isShown).map(({ id }) => nameOf(id, locale));
        return names.length > 0 ? [`${label}: ${names.join(', ')}`] : [];
      }
      case 'actions':
        return actionLines({ derived, rolls, locale });
      case 'rolls':
        return rolls.filter(({ entry, type, damage }) => entry && (type === 'attack' || (type === 'save' && damage?.length > 0))).map(rollText);
      case 'inventory': {
        const rows = Object.values(derived.inventory ?? {}).map((item) => {
          const { quantity, equipped, states, stateLocks } = item;
          const marks = [
            ...(equipped ? ['equipped'] : []),
            ...Object.keys(states ?? {}).filter((id) => states[id]),
            ...Object.values(stateLocks ?? {}).map((reason) => `locked: ${text(reason, locale)}`),
          ];
          const kind = text(kindOf(item), locale);
          return `${carriedName(item, locale)} ×${quantity}${marks.map((mark) => ` (${mark})`).join('')}${kind ? ` [${kind}]` : ''}`;
        });
        return [...rows, ...weightLine(derived, field, locale)];
      }
      default:
        return [];
    }
  }

  function sheet(locale = state.locale) {
    const derived = run('deriveStats', state.character, locale);
    const rolls = run('describeRolls', { character: state.character }, locale);
    const sections = pack.sheet.sections.map((section) => {
      const lines = section.fields.flatMap((field) => fieldLines(field, section.layout, { derived, rolls, locale }));
      return lines.length > 0 ? `## ${text(section.label, locale)}\n${lines.join('\n')}\n` : '';
    });
    return `# ${manifest.name.en}, level ${state.character.level}\n\n${sections.filter(Boolean).join('\n')}`;
  }

  const chapters = books.flatMap((book) => book.chapters);
  const openSection = () => sectionAt(state.section ?? fail('No section is open.', 'Use read.'));

  function sectionAt(path) {
    const [chapterId, sectionId] = path.split('/');
    const sections = chapters.find(({ id }) => id === chapterId)?.sections;
    return sections?.find(({ id }) => id === sectionId) ?? fail(`The book has no section ${path}.`, 'Use contents.');
  }

  function read(path) {
    const section = sectionAt(path);
    state.section = path;
    const content = text(section.text);
    writeFileSync(join(folder, `${path.replace('/', '.')}.${state.locale}.md`), `# ${text(section.title)}\n\n${content}\n`);
    return [text(section.title), ...(content.match(/^## .+$/gm) ?? [])].join('\n');
  }

  function expectAll(names, isMet, problem) {
    const missing = names.filter((name) => !isMet(name));
    return missing.length > 0 ? fail(`${problem}: ${missing.join(', ')}`) : names.join(', ');
  }

  function shopNow() {
    return optionsOf(openStep().id).shop ?? fail(`The step ${openStep().id} has no shop.`, 'Use goto equipment.');
  }

  const offerLabel = (entry, { bundle, label }, locale = state.locale) =>
    bundle === undefined ? text(entry.name, locale) : `${text(entry.name, locale)}, ${bundle}${label ? ` ${text(label, locale)}` : ''}`;

  function saleNamed(name) {
    const shop = shopNow();
    const sales = known().flatMap((entry) => api.shopOffers(shop, entry).map((offer) => ({ entry, offer })));
    const exact = sales.filter(({ entry, offer }) => isName(offerLabel(entry, offer), name));
    const found = exact.length > 0 ? exact : sales.filter(({ entry }) => isName(text(entry.name), name));
    const offered = found.map(({ entry, offer }) => offerLabel(entry, offer));
    return { shop, ...only(found, `offers of the shop are called ${name}`, offered) };
  }

  const isPurchaseOf = (entry, offer) => (owned) =>
    owned.id === entry.id && owned.as === api.purchasedRole && owned.bundle === offer.bundle;

  const coinsText = (shop, worth) =>
    api.coinsFor(shop, worth).map(({ currency, amount }) => `${amount} ${text(shop.currencies.find(({ key }) => key === currency).label)}`).join(' ') || 'nothing';

  function recordInShop(entry, line) {
    english(() => {
      const lines = state.trail?.runs.at(-1)?.steps.at(-1)?.lines ?? [];
      record(
        ...(lines.includes('click "Shopping"') ? [] : ['click "Shopping"']),
        `type "Search the shop" ${flowText(text(entry.name))}`,
        line(),
      );
    });
  }

  function buy([name, times = '1']) {
    const { shop, entry, offer } = saleNamed(name);
    for (let count = 0; count < Number(times); count++) {
      const { left } = api.shopAccount(shop, state.character, find);
      if (offer.worth > left) {
        const { amount, currency } = offer.price;
        const price = `${amount} ${text(shop.currencies.find(({ key }) => key === currency).label)}`;
        fail(`${offerLabel(entry, offer)} costs ${price}, only ${coinsText(shop, left)} is left.`);
      }
      const size = offer.bundle ?? 1;
      const owned = state.character.entries.find(isPurchaseOf(entry, offer));
      if (owned) {
        owned.quantity += size;
      } else {
        state.character.entries = [
          ...state.character.entries,
          { id: entry.id, as: api.purchasedRole, quantity: size, ...(offer.bundle ? { bundle: offer.bundle } : {}) },
        ];
      }
      recordInShop(entry, () => `click ${flowText(`Add ${offerLabel(entry, offer)}`)}`);
    }
    return `bought ${offerLabel(entry, offer)} × ${times}, left ${coinsText(shop, api.shopAccount(shop, state.character, find).left)}`;
  }

  function giveBack([name]) {
    const { shop, entry, offer } = saleNamed(name);
    if (!state.character.entries.some(isPurchaseOf(entry, offer))) {
      fail(`${offerLabel(entry, offer)} is not bought.`);
    }
    state.character.entries = state.character.entries.filter((owned) => !isPurchaseOf(entry, offer)(owned));
    english(() => record(`click ${flowText(`Give back ${offerLabel(entry, offer)}`)}`));
    return `gave back ${offerLabel(entry, offer)}, left ${coinsText(shop, api.shopAccount(shop, state.character, find).left)}`;
  }

  const valuesOf = (entry, key) => [entry.data?.[key] ?? []].flat();
  const isNamed = (value, target, type) =>
    target.type === type && (value === target.id || target.id === `${target.id.split(':')[0]}:${type}:${value}`);

  function facetsOf(type) {
    const declared = [...pack.facets, ...(state.packs ?? []).flatMap((folder) => packOf(folder).manifest.facets ?? [])].filter(
      (facet) => facet.type === type,
    );
    return [...new Set(declared.map(({ key }) => key))].map((key) => {
      const [first, ...others] = declared.filter((facet) => facet.key === key);
      return { ...first, values: Object.assign({}, first.values, ...others.map(({ values }) => values)) };
    });
  }

  const relationsOf = (type) =>
    (pack.entryViews[type]?.relations ?? []).map((relation) => ({
      type,
      ...facetsOf(type).find(({ key }) => key === relation.facet),
      ...relation,
    }));

  function facetLine(entry, { key, facet = key, label, entryType, values }) {
    const names = valuesOf(entry, facet).map((value) => {
      if (!entryType) return text(values?.[value]) || value;
      const target = known().find((other) => isNamed(value, other, entryType));
      return target ? text(target.name) : fail(`${entry.id} names ${value}, which is no ${entryType}.`);
    });
    return names.length > 0 ? [{ label: text(label), value: names.join(', ') }] : [];
  }

  const relationLines = (entry) => relationsOf(entry.type).flatMap((relation) => facetLine(entry, relation));

  const rollTableOf = (name) => {
    const entry = entryNamed(name);
    return entry.rollTable ?? fail(`${entry.id} is no random table.`);
  };

  function rowLine({ when, results }) {
    const total = typeof when === 'number' ? when : `${when.min}–${when.max}`;
    const given = results.map((result) => {
      if (!result.entry) return text(result.text);
      const target = find(result.entry) ?? fail(`A row gives ${result.entry}, which does not exist.`);
      return `${result.count ? `${result.count} × ` : ''}${text(target.name)} [${target.id}]`;
    });
    return `${total}: ${given.join(' + ')}`;
  }

  function bastionLines({ turnDays, limits = [], facilities, events = [], note }) {
    const price = ({ amount, currency }) => `${amount} ${text(pack.holding.currencies.find(({ key }) => key === currency).label)}`;
    const work = ({ cost, days }) => `${price(cost)}, ${days} days`;
    const given = (result) =>
      result.text ? text(result.text)
      : result.entry ? `${result.count ?? 1} × ${nameOf(result.entry)}`
      : `${result.money}${result.times ? ` × ${result.times}` : ''} ${text(pack.holding.currencies.find(({ key }) => key === result.currency).label)}`;
    const needs = (requirements = []) => requirements.map(({ text: what, met }) => ` [${met ? 'met' : 'missing'}: ${what}]`).join('');
    return [
      `${turnDays} days per turn`,
      ...(note ? [note] : []),
      ...limits.map(({ label, max }) => `${label}: at most ${max}`),
      ...Object.entries(facilities).flatMap(([id, { limit, copies = 1, requirements, sizes, orders = [] }]) => [
        `${nameOf(id)} (${limit ? limits.find((one) => one.id === limit).label : 'no limit'}, ${copies} at most)${needs(requirements)}`,
        ...sizes.map((size) => `  ${text(size.name)}: ${work(size)}${size.enlarge ? `, enlarge for ${work(size.enlarge)}` : ''}`),
        ...orders.map((order) => {
          const only = order.sizes ? ` only ${order.sizes.map((one) => text(sizes.find((size) => size.id === one).name)).join(', ')}` : '';
          const cost = order.cost ? `, costs ${price(order.cost)}` : '';
          return `  > ${text(order.name)}: ${order.days} days${cost}, gives ${(order.yields ?? []).map(given).join(' + ') || 'nothing'}${only}${needs(order.requirements)}`;
        }),
      ]),
      ...events.map((id) => `Event: ${nameOf(id)}`),
    ];
  }

  function recipeLines(id, { requirements = [], cost, days, helpers, quantity = 1, note }) {
    const price = `${cost.amount} ${text(pack.crafting.currencies.find(({ key }) => key === cost.currency).label)}`;
    return [
      `${nameOf(id)}: ${price}, ${days} days, gives ${quantity}`,
      ...requirements.map(({ text: what, met }) => `  [${met ? 'met' : 'missing'}: ${what}]`),
      ...(helpers ? [`  Helpers: at most ${helpers.pace.length}, then ${api.daysLeft({ days, done: 0, helpers: helpers.pace.length, pace: helpers.pace })} days. ${helpers.note ?? ''}`] : []),
      ...(note ? [`  ${note}`] : []),
    ];
  }

  function factValue({ format, flags = [], currencies = [] }, value) {
    if (format === 'price') {
      return `${value.amount} ${text(currencies.find(({ key }) => key === value.currency).label)}`;
    }
    if (format === 'flags' && typeof value === 'object') {
      return flags.filter(({ key }) => value[key]).map(({ label }) => text(label)).join(', ');
    }
    return format === 'signed' && value >= 0 ? `+${value}` : String(value);
  }

  function viewFacts(entry) {
    return (pack.entryViews[entry.type]?.facts ?? []).flatMap((fact) => {
      const found = fact.path.split('.').reduce((value, key) => value?.[key], entry.data);
      const value = found === undefined ? '' : factValue(fact, found);
      return value ? [{ label: text(fact.label), value, listOnly: fact.listOnly }] : [];
    });
  }

  // Why: the app shows the lines "**Label:** value" at the head of a description in place of the facts of the view.
  function headFacts(description) {
    const fact = /\*\*([^*\n]{1,40}?):?\*\*[ \t]*([^*\s][^*\n]*)/g;
    const factsIn = (paragraph = '-') => {
      const lines = paragraph.split('\n').map((line) => line.trim());
      return lines.every((line) => line.replace(fact, '') === '')
        ? lines.flatMap((line) => [...line.matchAll(fact)].map(([, label, value]) => `${label.trim()}: ${value.trim()}`))
        : null;
    };
    const paragraphs = description.split(/\n[ \t]*\n/).map((one) => one.trim()).filter(Boolean);
    const [first = ''] = paragraphs;
    const hasSubtitle = !first.includes('\n') && first.length <= 160 && !/^(#|\*\*|[-|>])/.test(first) && factsIn(paragraphs[1]);
    const facts = [];
    for (let at = hasSubtitle ? 1 : 0, found = factsIn(paragraphs[at]); found; found = factsIn(paragraphs[++at])) {
      facts.push(...found);
    }
    return facts;
  }

  function rollLine({ id, type, stat, bonus, difficulty, dice, damageType }) {
    const parts = [type, stat, bonus && `+${bonus}`, difficulty && `DC ${difficulty}`, dice, damageType];
    return `Roll ${id}: ${parts.filter(Boolean).join(' ')}`;
  }

  const driver = {
    locale: ([locale]) => (state.locale = manifest.languages.includes(locale) ? locale : fail(`No language ${locale}.`)),
    create: (args) => {
      const { start } = pairsOf(args.filter((arg) => arg.includes('=')));
      const [level = '1'] = args.filter((arg) => !arg.includes('='));
      if (start !== undefined && !(start > 1 && start <= (manifest.maxStartLevel ?? 1))) {
        fail(`The plugin takes a start level from 2 to ${manifest.maxStartLevel ?? 1}.`);
      }
      const values = Object.fromEntries(
        Object.entries(pack.values).flatMap(([id, value]) => (value.default === undefined ? [] : [[id, value.default]])),
      );
      state.character = { systemId: manifest.id, level: 1, values, choices: {}, entries: [] };
      state.character.level = Number(level);
      if (start !== undefined) {
        state.character.startLevel = start;
      }
      state.workflow = 'create';
      state.step = undefined;
      delete state.kept;
      delete state.beforeChange;
      delete state.agreed;
      startTrail({ kind: 'create', id: 'create', before: start === undefined ? ['create'] : [], steps: [], after: [] });
      // Why: the preview has no start level of its own, but it opens a draft that has one.
      if (start !== undefined) {
        const step = pack.workflows.find(({ id }) => id === 'create').steps[0].id;
        state.trail.start = { workflow: 'create', step, name: '', character: structuredClone(state.character) };
      }
      if (state.character.level > 1) {
        state.trail.blocked = `it creates at level 1, this character starts at level ${level}`;
      }
      return `Empty character of level ${level}${start === undefined ? '' : `, created up to level ${start}`}`;
    },
    goto: ([id]) => {
      state.step = visibleSteps().some((step) => step.id === id)
        ? id
        : fail(`The step ${id} is not shown. Shown: ${visibleSteps().map((step) => step.id).join(', ')}`);
      visit(id, `goto ${id}`);
      const { choices = [], gains = [], offer } = optionsOf(id);
      const cards = openStep().kind === 'select-entry' ? cardsOf(openStep()).map(({ name }) => text(name)) : [];
      return [
        text(openStep().label),
        ...(cards.length > 0 ? [`cards: ${cards.join(', ')}`] : []),
        ...(offer?.description ? [offer.description] : []),
        ...(gains.length > 0 ? [`gains: ${gains.map((gain) => nameOf(gain)).join(', ')}`] : []),
        ...(openStep().fields ?? []).map(({ label, section }) => `field: ${text(label)}${section ? ` (${section})` : ''}`),
        ...choices.map(describeChoice),
      ].join('\n');
    },
    fill: ([name, value]) => {
      const fields = openStep().fields ?? [];
      const field = only(
        fields.filter((candidate) => isName(text(candidate.label), name) || candidate.id === name),
        `fields are called ${name}`,
        fields.map((candidate) => text(candidate.label)),
      );
      const picked = String(value);
      const option =
        field.options && picked
          ? only(
              field.options.filter(({ label }) => isName(text(label), value)),
              `options are called ${picked}`,
              field.options.map(({ label }) => text(label)),
            )
          : undefined;
      const stored = option?.id ?? picked;
      if (stored.length > (field.maxLength ?? Infinity)) {
        fail(`${text(field.label)} takes at most ${field.maxLength} characters.`);
      }
      const { [field.id]: _, ...details } = state.character.data?.details ?? {};
      state.character.data = { ...state.character.data, details: { ...details, ...(stored ? { [field.id]: stored } : {}) } };
      english(() => {
        const label = flowText(text(field.label));
        if (field.options) {
          record(`click ${label}`, `click ${option ? flowText(text(option.label)) : '"Not chosen"'}`);
        } else {
          record(`type ${label} ${flowText(stored)}`);
        }
      });
      return `${field.id} = ${JSON.stringify(stored)}`;
    },
    hidden: ([id]) => {
      const step = workflow().steps.find((candidate) => candidate.id === id) ?? fail(`The workflow has no step ${id}.`);
      return isHidden(step) ? `${id} is not shown` : fail(`The step ${id} is shown.`);
    },
    select: ([name]) => {
      const cards = cardsOf(openStep());
      const card = only(cards.filter((entry) => isName(text(entry.name), name)), `cards are called ${name}`, cards.map((entry) => text(entry.name)));
      if (!topEntries().includes(card.id)) {
        state.character.entries = [...state.character.entries.filter(({ id }) => find(id)?.type !== card.type), { id: card.id }];
      }
      dropOrphans();
      english(() => record(`select ${flowText(text(card.name))}`));
      return card.id;
    },
    'only-card': ([name, reason]) => {
      const cards = cardsOf(openStep()).map((entry) => text(entry.name));
      const { offer } = optionsOf(openStep().id);
      if (cards.join() !== name || offer?.description !== reason) {
        fail(`The step offers ${cards.join(', ')}, and says: ${offer?.description ?? 'nothing'}`);
      }
      english(() => record(`click ${flowText(`Change ${cardsOf(openStep()).map((entry) => text(entry.name))[0]}`)}`));
      return `${name}: ${reason}`;
    },
    choose: ([name, ...picks]) => {
      const open = choiceNamed(name);
      const wanted = picks.map((pickName) => offered(open, pickName));
      const field = english(() => lineNameOf(open));
      const removed = (open.choice.options ?? []).filter(({ id }) => picksOf(open.key).includes(id) && !wanted.some((other) => other.id === id));
      const openBefore = openKeys();
      const stored = pick(open, wanted);
      dropGranted(ownerOf(open.key), removed);
      dropOrphans(openBefore);
      // Why: a line of the flow sets the whole field, so it names the picks of the other choices of the field too.
      // The row of a further pick opens only once the pick before it is made, so each needs a line.
      const times = Math.max(1, ...wanted.map(({ id }) => wanted.filter((other) => other.id === id).length));
      english(() => {
        for (let time = 1; time <= times; time++) {
          record(['choose', field, ...pickNamesOf(fieldOf(open), open, wanted, time)].join(' '));
        }
      });
      return stored;
    },
    unpick,
    refuses: ([name, ...picks]) => {
      const open = choiceNamed(name);
      const before = structuredClone({ choices: state.character.choices, agreed: state.agreed });
      let refusal;
      try {
        pick(open, picks.map((wanted) => offered(open, wanted)));
      } catch (error) {
        refusal = error.message;
      }
      state.character.choices = before.choices;
      state.agreed = before.agreed;
      return refusal ?? fail(`Not refused: ${picks.join(', ')}`);
    },
    send: ([name, ...picks]) => {
      const open = choiceNamed(name);
      state.picksBeforeSend = { ...state.picksBeforeSend, [open.key]: state.picksBeforeSend?.[open.key] ?? picksOf(open.key) };
      const stored = store(open.key, picks.map((wanted) => offered(open, wanted)));
      dropOrphans();
      return stored;
    },
    confirm: ([name, wanted]) => {
      const open = choiceNamed(name);
      const { id } = offered(open, wanted);
      const locked = lockOf(open, id);
      const question = questionOf(open.key, id);
      if (locked || !question) {
        fail(locked ? `${wanted} is locked: ${locked}` : `${wanted} asks nothing.`);
      }
      state.agreed = { key: open.key, id };
      english(() => record(`confirm ${lineNameOf(open)} ${flowText(offersOf(open).find((offer) => offer.id === id).name)}`));
      return `${question.title} ${question.description ?? ''} – yes`;
    },
    locked: ([name, wanted, why]) => {
      const open = choiceNamed(name);
      const { id } = offered(open, wanted);
      const reason = lockOf(open, id);
      if (!reason || (why && !contains(reason, why))) {
        fail(reason ? `Locked for another reason: ${reason}` : `${wanted} is not locked.`);
      }
      english(() => {
        const option = offersOf(open).find((offer) => offer.id === id).name;
        record(`locked ${lineNameOf(open)} ${flowText(option)} ${flowText(lockOf(open, id))}`);
      });
      return reason;
    },
    unlocked: ([name, ...names]) => {
      const open = choiceNamed(name);
      return expectAll(names, (wanted) => !lockOf(open, offered(open, wanted).id), 'Locked');
    },
    assign: ([name, ...pairs]) => {
      const open = choiceNamed(name);
      const { key, choice } = open;
      const numbers = pairsOf(pairs);
      const refusal = notOffered(open, numbers);
      if (choice.type === 'budget') {
        const spend = choice.items.map(({ target, min, costs }) => [target, costs[(numbers[target] ?? min) - min]]);
        Object.assign(state.character.values, Object.fromEntries(choice.items.map(({ target, min }) => [target, min])), numbers);
        if (spend.some(([, cost]) => cost !== 0)) {
          select(key, { spend: Object.fromEntries(spend.filter(([, cost]) => cost !== 0)) });
        } else {
          delete state.character.choices[key];
        }
      } else {
        select(key, { ...state.character.choices[key], assign: numbers });
        if (choice.type === 'roll') {
          resetValues(choice.targets);
          Object.assign(state.character.values, numbers);
        }
      }
      const stored = `${key} = ${JSON.stringify(state.character.choices[key])}`;
      if (refusal) {
        return `${stored}\nnot on the surface: ${refusal}`;
      }
      english(() => {
        const values = Object.entries(numbers).map(([target, value]) => `${flowText(text(pack.values[target].label))}=${value}`);
        record(`assign ${lineNameOf(open)} ${values.join(' ')}`);
      });
      return stored;
    },
    suggest: (names) => {
      const taken = names.map((name) => {
        const open = choiceNamed(name);
        return { ...open, suggestion: stateOf(open.key)?.suggestion ?? fail(`The choice ${name} has no suggestion.`) };
      });
      for (const { key, choice, suggestion } of taken) {
        const selection = structuredClone(suggestion.selection);
        select(key, selection);
        if (choice.type === 'budget') {
          const bought = choice.items.map(({ target, min, costs }) => [target, min + costs.indexOf(selection.spend[target] ?? 0)]);
          Object.assign(state.character.values, Object.fromEntries(bought));
        } else if (choice.type === 'roll') {
          resetValues(choice.targets);
          Object.assign(state.character.values, selection.assign);
        }
      }
      english(() => record(`click ${flowText(`Use suggestion for ${nameOf(taken[0].suggestion.from)}`)}`));
      return taken.map(({ key }) => `${key} = ${JSON.stringify(state.character.choices[key])}`).join('\n');
    },
    dice: ([name, ...numbers]) => {
      const open = choiceNamed(name);
      const { key, choice } = open;
      const rolls = numbers.map(Number);
      const rolled = `${choice.dice}: ${numbers.join(', ')}`;
      if (choice.type === 'table') {
        const row = choice.rows.find(({ when }) =>
          when.every((one, index) => rolls[index] >= (one.min ?? one) && rolls[index] <= (one.max ?? one)),
        );
        select(key, { rolls, options: row ? [row.result.id] : [] });
        if (!row) {
          return `${rolled}\nnot on the surface: no row has these numbers`;
        }
      } else {
        const isRollable = canRoll(choice, rolls);
        const assigned = isRollable && choice.targets.length === 1 ? { [choice.targets[0]]: rolls[0] } : {};
        select(key, { rolls, assign: assigned });
        resetValues(choice.targets);
        Object.assign(state.character.values, assigned);
        if (!isRollable) {
          return `${rolled}\nnot on the surface: the dice of the choice cannot give these numbers`;
        }
      }
      english(() => record(`dice ${lineNameOf(open)} ${rolls.join(' ')}`));
      return rolled;
    },
    offers: ([name, ...names]) => {
      const offers = offersOf(choiceNamed(name));
      return expectAll(names, (wanted) => offers.some((offer) => isName(offer.name, wanted)), 'Not offered');
    },
    withholds: ([name, ...names]) => {
      const offers = offersOf(choiceNamed(name));
      return expectAll(names, (wanted) => !offers.some((offer) => isName(offer.name, wanted)), 'Offered');
    },
    knows: ([name, ...names]) => {
      const known = (stateOf(choiceNamed(name).key)?.owned ?? []).map(({ label, origin }) => `${label} (${origin})`);
      const isSame = known.length === names.length && names.every((wanted) => known.includes(wanted));
      return isSame ? known.join(', ') || 'nothing known' : fail(`The choice lists: ${known.join(', ') || 'nothing'}`);
    },
    issue: ([code, message]) => {
      const issues = issuesOf(openStep().id);
      const found = issues.find((issue) => issue.code === code && (!message || contains(issue.message, message)));
      return found ? found.message : fail(`No such problem. The step reports: ${JSON.stringify(issues)}`);
    },
    clean: () => {
      const issues = issuesOf(openStep().id);
      return issues.length === 0 ? 'no problem' : fail(issues.map(({ code, message }) => `${code}: ${message}`).join('\n'));
    },
    finish: () => {
      const issues = visibleSteps().flatMap(({ id }) => issuesOf(id).map(({ message }) => `${id}: ${message}`));
      if (issues.length > 0) {
        fail(`The workflow cannot be finished.\n${issues.join('\n')}`);
      }
      const { level, startLevel = 1 } = state.character;
      const isCreation = state.workflow === 'create' && !state.kept;
      if (isCreation) {
        visit('app.name', 'goto app.name', `type "What is your character called?" "${characterName}"`);
      }
      // Why: below the start level the last button is "Continue to level …", not Finish.
      endRun(...(isCreation && level < startLevel ? ['click "Review upcoming"', `click "Continue to level ${level + 1}"`] : ['finish']));
      const items = state.beforeChange ? bringStartingItems(state.beforeChange) : [];
      if (items.length > 0 && state.trail) {
        state.trail.blocked = 'the app brings the items into the stored inventory, the preview has none';
      }
      state.workflow = undefined;
      delete state.kept;
      delete state.beforeChange;
      return [`Level ${level} is finished`, ...(items.length > 0 ? [`inventory: ${items.join(', ')}`] : [])].join('\n');
    },
    'level-up': () => {
      finished();
      const { choices, level } = state.character;
      // Why: the app keeps the class of a level with the entries of the character once the next level-up starts.
      const added = (choices['level-up#class']?.entries ?? []).filter((id) => !topEntries().includes(id));
      state.character.entries.push(...added.map((id) => ({ id })));
      const keep = (key) => key.replace(/^level-up#/, `level-up@${level}#`);
      state.character.choices = Object.fromEntries(Object.entries(choices).filter(([key]) => !key.startsWith('level-up#')));
      rememberKept();
      state.character.choices = Object.fromEntries(Object.entries(choices).map(([key, value]) => [keep(key), value]));
      state.character.level += 1;
      state.workflow = 'level-up';
      addRun(`level-${state.character.level}`, ['level-up']);
      return `Level ${state.character.level}`;
    },
    changeable: () =>
      changeableChoices()
        .map(({ key, choice }) => `${text(choice.label)} (${key}): ${picksText(key)} [${changesText(choice)}]`)
        .join('\n') || 'nothing',
    features: () => {
      finished();
      return features();
    },
    spells: () => {
      finished();
      return spells();
    },
    pencils: () => {
      finished();
      return pencils();
    },
    change,
    'refuses-change': (args) => {
      finished();
      try {
        change(args);
      } catch (error) {
        if (error instanceof VerifyError) {
          return `refused: ${error.message}`;
        }
        throw error;
      }
      return fail('The change was accepted.');
    },
    'change-choices': () => {
      finished();
      rememberKept();
      state.beforeChange = structuredClone(state.character);
      state.workflow = 'create';
      state.step = undefined;
      addRun('change-choices', ['start change-choices']);
      return `Choices of level ${state.character.level} are open again`;
    },
    rule: ([id, value]) => {
      const rule = pack.ruleOptions?.find((candidate) => candidate.id === id) ?? fail(`The pack has no rule option ${id}.`);
      if (!['on', 'off'].includes(value)) {
        fail('Expected on or off.');
      }
      state.ruleOptions = { ...state.ruleOptions, [id]: value === 'on' };
      return `${text(rule.label)}: ${value}`;
    },
    give: ([name]) => {
      finished();
      const entry = entryNamed(name);
      const kind = isAllowedAddition(entry) ?? fail(`No addition kind allows ${text(entry.name)} (${entry.id}).`);
      addAddition(entry, kind);
      return `${text(kind.label)}: ${entry.id}`;
    },
    'cannot-give': ([name]) => {
      finished();
      const entry = entryNamed(name);
      return isAllowedAddition(entry) ? fail(`${entry.id} can be given.`) : `No addition kind allows ${entry.id}`;
    },
    take: ([name]) => {
      finished();
      const id = addedNamed(name);
      removeAddition(id);
      return id;
    },
    write: ([name]) => {
      finished();
      const entry = entryNamed(name);
      const kind = ownerKind(entry) ?? fail(`The player may not add ${text(entry.name)} (${entry.id}).`);
      if (state.character.additions?.some(({ id }) => id === entry.id)) {
        fail(`${entry.id} is added already.`);
      }
      addAddition(entry, kind);
      state.written.push(entry.id);
      return `${text(kind.label)}: ${entry.id}`;
    },
    'cannot-write': ([name]) => {
      finished();
      const entry = entryNamed(name);
      return ownerKind(entry) ? fail(`The player can add ${entry.id}.`) : `The player may not add ${entry.id}`;
    },
    erase: ([name]) => {
      finished();
      const id = addedNamed(name);
      if (!state.written?.includes(id)) {
        fail(`${id} is from the game master, the player cannot remove it.`);
      }
      removeAddition(id);
      return id;
    },
    pack: ([folder]) => {
      const loaded = packEntries(folder);
      state.packs = [...new Set([...(state.packs ?? []), folder])];
      return `${loaded.length} entries of ${folder}`;
    },
    load: ([file]) => {
      const path = join(root, file);
      const stored = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fail(`No file ${file}.`);
      const snapshot = { version: basename(join(path, '..')), name: basename(path, '.json'), character: stored };
      const { failures, migrated } = testing.verifyPluginMigrations(bundle, [snapshot], {
        compendium: known(),
        call: (operation, input) => run(operation, input),
      });
      if (failures.length > 0) {
        fail(failures.join('\n'));
      }
      state.character = migrated[0].migrated;
      state.workflow = undefined;
      state.step = undefined;
      delete state.kept;
      delete state.beforeChange;
      delete state.agreed;
      const keys = new Set([...Object.keys(stored.choices), ...Object.keys(state.character.choices)]);
      const shown = (choices, key) => (choices[key] ? JSON.stringify(api.pickedIds(choices[key])) : 'nothing');
      const changes = [...keys]
        .filter((key) => JSON.stringify(stored.choices[key]) !== JSON.stringify(state.character.choices[key]))
        .map((key) => `${key}: ${shown(stored.choices, key)} → ${shown(state.character.choices, key)}`);
      return [`Level ${state.character.level} character of ${snapshot.version}, migrated`, ...(changes.length > 0 ? changes : ['no choice changed'])].join('\n');
    },
    gains: (names) => {
      const gains = (optionsOf(openStep().id).gains ?? []).map((id) => nameOf(id));
      return expectAll(names, (name) => gains.some((gain) => isName(gain, name)), `Not gained (gains: ${gains.join(', ')})`);
    },
    add: ([name]) => {
      const entry = entryNamed(name, pack.loot.entryTypes);
      const inventory = { ...stats().inventory };
      const base = entry.id.split(':').slice(1).join('-');
      const rows = Object.values(inventory).filter((item) => item.entry === entry.id).length;
      const id = rows === 0 ? base : `${base}-${rows + 1}`;
      inventory[id] = { entry: entry.id, quantity: 1, ...(equippedTypes.includes(entry.type) ? { equipped: false } : {}) };
      storeInventory(inventory);
      return entry.id;
    },
    'add-own': ([name]) => {
      const inventory = { ...stats().inventory };
      const id = `own-${Object.keys(inventory).length + 1}`;
      inventory[id] = { name, quantity: 1 };
      storeInventory(inventory);
      return name;
    },
    unpack,
    buy,
    'give-back': giveBack,
    'refuses-buy': ([name]) => {
      const before = structuredClone(state.character.entries);
      try {
        buy([name]);
      } catch (error) {
        if (error instanceof VerifyError) {
          return `refused: ${error.message}`;
        }
        throw error;
      }
      state.character.entries = before;
      return fail(`${name} could be bought.`);
    },
    play,
    override,
    note,
    equip: (args) => wear(args, true),
    unequip: (args) => wear(args, false),
    attune: (args) => attune(args, true),
    unattune: (args) => attune(args, false),
    'refuses-attune': ([name, why, row]) => {
      try {
        attune([name, row], true);
      } catch (error) {
        if (error instanceof VerifyError && contains(error.message, why)) {
          return `refused: ${error.message}`;
        }
        throw error;
      }
      return fail('The attunement was accepted.');
    },
    value: ([path, expected]) => {
      const derived = stats();
      const [scope, ...rest] = path.split('.');
      const isMaximum = scope === 'resources' && rest.at(-1) === 'max';
      const actual = isMaximum ? derived.resources[rest.slice(0, -1).join('.')]?.max : derived[scope]?.[rest.join('.')];
      return actual === Number(expected) ? `${path} = ${actual}` : fail(`${path} is ${actual}, expected ${expected}`);
    },
    see: (parts) => {
      const shown = sheet();
      return expectAll(parts, (part) => contains(shown, part), `Not on the sheet\n${shown}\nMissing`);
    },
    gone: (parts) => {
      const shown = sheet();
      return expectAll(parts, (part) => !contains(shown, part), 'Still on the sheet');
    },
    surface,
    shot: ([name, ...tabs]) => {
      const out = join(folder, `${name}.pictures`);
      rmSync(out, { recursive: true, force: true });
      const known = [...(pack.sheet?.tabs ?? []).map(({ id }) => id), '_start'];
      const unknown = tabs.filter((tab) => !known.includes(tab));
      if (unknown.length > 0) {
        fail(`The sheet has no tab ${unknown.join(', ')}. Tabs: ${known.join(', ')}`);
      }
      for (const locale of manifest.languages) {
        writeFileSync(join(folder, `${name}.${locale}.md`), sheet(locale));
      }
      const character = join(folder, `${name}.character.json`);
      writeFileSync(character, JSON.stringify(state.character, null, 2));
      writeFileSync(join(folder, `${name}.stats.json`), JSON.stringify(stats(), null, 2));
      const args = ['--character', character, ...tabs.flatMap((id) => ['--tab', id])];
      const { count, missing } = preview(args, out, state.packs ?? [], 'No pictures');
      if (missing) {
        unpictured.push(`pictures of ${name}`);
      } else {
        removeOnOtherPackage(out);
      }
      return [
        `${relative(root, folder)}/${name}.*`,
        missing
          ? `MISSING pictures of ${name}: tabs ${tabs.join(', ') || 'every tab'}, widths narrow, medium, wide, languages ${manifest.languages.join(', ')} – ${missing}`
          : `${count} pictures in ${relative(root, out)}/`,
      ].join('\n');
    },
    describe: ([name]) => {
      const { id } = entryNamed(name, ['class', 'subclass', 'background', 'species', 'feat', 'spell']);
      const { subtitle, facts = [], features = [] } = run('describeOptions', { entries: [id] })[id] ?? fail(`No description of ${id}.`);
      return [subtitle, ...facts.map((fact) => `${fact.label}: ${fact.text}`), `Features: ${features.map((feature) => nameOf(feature)).join(', ')}`].join('\n');
    },
    browse: ([type, ...pairs]) => {
      const filter = Object.entries(pairsOf(pairs));
      const found = known().filter((entry) => entry.type === type && filter.every(([key, value]) => entry.data?.[key] === value));
      return `${found.length} found: ${found.map((entry) => text(entry.name)).join(', ')}`;
    },
    relations: ([name]) => {
      const entry = entryNamed(name);
      const lines = relationLines(entry).map(({ label, value }) => `${label}: ${value}`);
      const reverse = Object.keys(pack.entryViews)
        .flatMap(relationsOf)
        .filter((relation) => relation.reverse && relation.entryType === entry.type)
        .flatMap((relation) => {
          const names = known()
            .filter((other) => other.type === relation.type)
            .filter((other) => valuesOf(other, relation.facet).some((value) => isNamed(value, entry, entry.type)))
            .map((other) => text(other.name));
          return names.length > 0 ? [`${text(relation.reverse.label)} (${names.length}): ${names.join(', ')}`] : [];
        });
      return [...lines, ...reverse].join('\n') || 'none';
    },
    facts: ([name]) => {
      const entry = entryNamed(name);
      const head = text(entry.description).split('\n\n')[0];
      if (head.startsWith('**')) {
        return head;
      }
      const relations = relationsOf(entry.type).map(({ facet }) => facet);
      const onTop = new Set(relationLines(entry).map(({ label }) => label));
      const facets = facetsOf(entry.type)
        .filter(({ key }) => !relations.includes(key))
        .flatMap((facet) => facetLine(entry, facet));
      const lines = [...facets, ...viewFacts(entry).filter(({ listOnly }) => !listOnly)].filter(({ label }) => !onTop.has(label));
      return lines.map(({ label, value }) => `${label}: ${value}`).join('\n') || 'none';
    },
    row: ([name]) => viewFacts(entryNamed(name)).map(({ label, value }) => `${label}: ${value}`).join('\n') || 'none',
    roll: ([name, seed = 'seed=1']) => {
      const entry = entryNamed(name);
      return (entry.rolls ?? fail(`${entry.id} has no dice.`))
        .flatMap((roll) => [roll, ...(roll.damage ?? [])])
        .map((roll) => `${roll.id}: ${JSON.stringify(call('resolveRoll', { roll }, { locale: state.locale, seed: pairsOf([seed]).seed }))}`)
        .join('\n');
    },
    rows: ([name]) => {
      const { dice, rows } = rollTableOf(name);
      return [dice, ...rows.map(rowLine)].join('\n');
    },
    rolled: ([name, total]) => rowLine(api.rowOf(rollTableOf(name), Number(total)) ?? fail(`${name} has no row for ${total}.`)),
    bastion: () => {
      const idsOf = (filter) => known().filter((entry) => api.matchesFilter(entry, filter)).map(({ id }) => id);
      const { facilities, rules } = pack.holding;
      const answer = run('holding', { character: state.character, facilities: idsOf(facilities), rules: idsOf(rules) });
      const problems = api.holdingAnswerErrors(pack.holding, answer);
      if (problems.length > 0) {
        fail(`The app refuses the answer:\n${problems.join('\n')}`);
      }
      return answer.holding ? bastionLines(answer.holding).join('\n') : 'none';
    },
    craft: (names) => {
      const { types } = pack.crafting.entries;
      const ids = names.map((name) => entryNamed(name, types).id);
      const answer = run('crafting', { character: state.character, entries: ids });
      return ids.flatMap((id) => (answer[id] ? recipeLines(id, answer[id]) : [`${nameOf(id)}: nobody can craft it`])).join('\n');
    },
    text: ([name]) => text(entryNamed(name).description),
    statblock: ([name, ...pairs]) => {
      const { name: names, description, data } = entryNamed(name, pack.statblock.entryTypes);
      const entry = { name: text(names), description: text(description), data };
      const picks = Object.fromEntries(Object.entries(pairsOf(pairs)).map(([id, options]) => [id, { options: String(options).split(',') }]));
      const request = api.withStatblockChoices(entry, picks);
      const choices = run('statblockChoices', request);
      for (const [id, { options }] of Object.entries(picks)) {
        const choice = only(choices.filter((one) => one.id === id), `choices are called ${id}`, choices.map((one) => one.id));
        for (const option of options) {
          only(choice.options.filter((one) => one.id === option), `options of ${id} are called ${option}`, choice.options.map((one) => one.id));
        }
        if (new Set(options).size < options.length) {
          fail(`${id} names an option twice.`);
        }
        if (options.length > choice.count) {
          fail(`${id} takes ${choice.count}, not ${options.length}.`);
        }
      }
      const read = run('readStatblock', request);
      const { subtitle, summary, facts, scores, sections } = run('describeStatblock', { data: read });
      return [
        `${text(names)}: ${subtitle}`,
        summary,
        ...facts.map(({ label, value }) => `${label}: ${value}`),
        scores.map(({ label, score, save }) => `${label} ${score} (save ${save})`).join(', '),
        ...sections.map((section) => `${section.label ?? section.id}: ${section.text}`),
        ...choices.map(({ id, label, count, options }) => {
          const picked = picks[id]?.options ?? [];
          return `Choice ${text(label)} (${id}), ${picked.length} of ${count}: ${options
            .map((option) => `${picked.includes(option.id) ? '[x] ' : ''}${text(option.label)}`)
            .join(', ')}`;
        }),
      ].join('\n');
    },
    'refuses-statblock': (args) => {
      try {
        driver.statblock(args);
      } catch (error) {
        if (error instanceof VerifyError) {
          return error.message;
        }
        throw error;
      }
      return fail(`The stat block takes ${args.slice(1).join(' ')}.`);
    },
    encounter: ([levels, ...monsters]) => {
      const party = levels.split(',').map((level) => ({ level: Number(level) }));
      const opponents = monsters.map((monster) => {
        const [name, quantity = 1] = monster.split('*');
        return { entry: entryNamed(name, ['monster']).id, quantity: Number(quantity) };
      });
      const { rating, value, thresholds } = run('difficulty', { party, opponents });
      return `${rating}: ${value} XP, thresholds ${Object.entries(thresholds).map(([key, limit]) => `${key} ${limit}`).join(', ')}`;
    },
    hazard: ([name, ...pairs]) => {
      const { id, type, name: names, description, data, rolls } = entryNamed(name);
      const { entryTypes, hitPoints } = pack.hazards;
      if (!entryTypes.includes(type)) {
        fail(`The app offers no ${type} for an encounter, only ${entryTypes.join(', ')}.`);
      }
      const { party = '1', level } = pairsOf(pairs);
      const answer = run('hazard', {
        entry: id,
        type,
        name: text(names),
        ...(description ? { description: text(description) } : {}),
        ...(data ? { data } : {}),
        ...(rolls ? { rolls } : {}),
        party: String(party).split(',').map((one) => ({ level: Number(one) })),
        ...(level === undefined ? {} : { level }),
      });
      const problems = api.hazardAnswerErrors(pack.hazards, answer);
      if (problems.length > 0) {
        fail(`The app refuses the answer:\n${problems.join('\n')}`);
      }
      const shown = { type, data: answer.data ?? data, rolls: answer.rolls ?? rolls ?? [], description: answer.description ?? text(description) };
      const head = headFacts(shown.description);
      const facts = head.length > 0 ? head : viewFacts(shown).map(({ label, value }) => `${label}: ${value}`);
      const health = hitPoints.split('.').reduce((value, key) => value?.[key], shown.data);
      const isCurrent = ({ min, max }) => min <= answer.level && answer.level <= max;
      const ranges = (answer.levels ?? []).map((range) => (isCurrent(range) ? `[${range.min}–${range.max}]` : `${range.min}–${range.max}`));
      return [
        text(names),
        `Levels: ${ranges.join(', ') || 'none'}`,
        ...facts.map((fact) => `Fact ${fact}`),
        `Hit points: ${health ?? 'none'}`,
        ...shown.rolls.flatMap((roll) => [roll, ...(roll.damage ?? [])]).map(rollLine),
        shown.description,
      ].join('\n');
    },
    'refuses-hazard': ([name, why]) => {
      try {
        driver.hazard([name]);
      } catch (error) {
        if (error instanceof VerifyError) {
          return contains(error.message, why) ? error.message : fail(`Another reason: ${error.message}`);
        }
        throw error;
      }
      return fail(`The app offers ${name} for an encounter.`);
    },
    contents: () =>
      chapters
        .map(({ id, title, sections }) => `${text(title)} (${id}): ${sections.map((section) => `${text(section.title)} (${section.id})`).join(', ')}`)
        .join('\n'),
    read: ([path]) => read(path),
    passage: (parts) => expectAll(parts, (part) => contains(text(openSection().text), part), 'Not in the section'),
    follow: ([label]) => {
      const links = [...text(openSection().text).matchAll(/\[([^\]]+)\]\((entry|section):([^)]+)\)/g)];
      const found = links.filter(([, shown]) => isName(shown, label)).map(([, , kind, target]) => `${kind}:${target}`);
      const [kind, target] = only([...new Set(found)], `links are called ${label}`, [...new Set(links.map(([, shown]) => shown))]).split(/:(.*)/s);
      if (kind === 'section') {
        return read(target);
      }
      const entry = find(target) ?? fail(`The link leads to ${target}, which does not exist.`);
      return `${text(entry.name)}\n${text(entry.description)}`;
    },
    answer: (parts) => expectAll(parts, (part) => contains(state.answer, part), `Not in the answer\n${state.answer}\nMissing`),
    lacks: (parts) => expectAll(parts, (part) => !contains(state.answer, part), 'Still in the answer'),
  };
  for (const name of restartingSteps) {
    const step = driver[name];
    driver[name] = (args) => {
      const output = step(args);
      if (state.workflow) {
        state.trail = { ...state.trail, blocked: `${name} changes the character while a workflow is open` };
      } else {
        startTrail();
      }
      return output;
    };
  }
  return driver;
}

const withoutAnswer = ['answer', 'lacks', 'see', 'gone', 'passage'];

function drive(plugin, instance, feature, lines, state) {
  const folder = join(root, instance.evidence, feature);
  mkdirSync(folder, { recursive: true });
  const unpictured = [];
  const driver = createDriver(plugin, folder, state, unpictured);
  const log = (line) => {
    console.log(line);
    appendFileSync(join(folder, 'transcript.txt'), `${line}\n`);
  };
  const steps = lines.map((line) => {
    const [name, ...args] = tokensOf(line);
    return Object.hasOwn(driver, name) ? { line, name, args } : fail(`Unknown step: ${line}`, 'Run --help.');
  });
  for (const { line, name, args } of steps) {
    try {
      const output = String(driver[name](args) ?? '');
      if (!withoutAnswer.includes(name)) {
        state.answer = output;
      }
      log(`ok    ${line}${output ? `\n${output.replace(/^/gm, '        ')}` : ''}`);
    } catch (error) {
      log(`FAIL  ${line}\n${error.message.replace(/^/gm, '        ')}`);
      return { passed: false, unpictured };
    }
  }
  return { passed: true, unpictured };
}

function stepsOf(feature) {
  const file = join(featuresFolder, `${feature}.md`);
  if (!existsSync(file)) {
    fail(`No feature ${feature}.`, `Known: ${features().join(', ')}`);
  }
  return [...readFileSync(file, 'utf8').matchAll(/^```steps\n([\s\S]*?)^```/gm)].flatMap(([, block]) =>
    block.split('\n').filter((line) => line.trim()),
  );
}

function features() {
  return readdirSync(featuresFolder).map((file) => basename(file, '.md')).filter((name) => name !== 'README');
}

function requireCurrent(instance) {
  if (sourceHash() !== instance.hash) {
    fail('The sources changed after launch, so this build is not your change.', 'Run cleanup and launch.');
  }
}

function requireSamePackage() {
  requireCurrent(readInstance());
  if (compendiumHash(join(root, 'compendium')) !== compendiumHash(join(runFolder, 'plugin/dist/compendium'))) {
    fail('compendium/ differs from the launched build, so the pictures would show other entries.', 'Run cleanup and launch.');
  }
}

async function runSteps([name, ...steps]) {
  if (!/^[\w-]+$/.test(name ?? '') || steps.length === 0) {
    fail('Expected a name and at least one step.', 'Run --help.');
  }
  const instance = readInstance();
  requireCurrent(instance);
  const stateFile = join(runFolder, `${name}.state.json`);
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { locale: 'en' };
  const { passed } = drive(await loadPlugin(), instance, name, steps, state);
  writeFileSync(stateFile, JSON.stringify(state));
  process.exitCode = passed ? 0 : 1;
}

async function runJourneys(names) {
  if (names.length === 0) {
    fail('Expected a feature or all.', `Known: ${features().join(', ')}`);
  }
  const instance = readInstance();
  requireCurrent(instance);
  const plugin = await loadPlugin();
  const results = (names.includes('all') ? features() : names).map((feature) => {
    const steps = stepsOf(feature);
    rmSync(join(root, instance.evidence, feature), { recursive: true, force: true });
    console.log(`\n# ${feature}`);
    return { feature, steps: steps.length, ...drive(plugin, instance, feature, steps, { locale: 'en' }) };
  });
  console.log('');
  for (const { feature, steps, passed, unpictured } of results) {
    const missing = unpictured.length > 0 ? `, MISSING ${unpictured.join(', ')}` : '';
    console.log(`${passed ? 'PASS' : 'FAIL'}  ${feature} (${steps} steps) → ${instance.evidence}/${feature}/${missing}`);
  }
  process.exitCode = results.every(({ passed, steps }) => passed && steps > 0) ? 0 : 1;
}

function cleanup() {
  const evidence = existsSync(instanceFile) ? readInstance().evidence : '.verify/evidence';
  rmSync(runFolder, { recursive: true, force: true });
  console.log(`Removed .verify/run/. Evidence stays in ${evidence}/`);
}

const commands = { launch, doctor, do: runSteps, journey: runJourneys, cleanup };
const [command, ...args] = process.argv.slice(2);
try {
  if (Object.hasOwn(commands, command ?? '')) {
    await commands[command](args);
  } else {
    console.log(help);
    process.exitCode = ['--help', 'help'].includes(command) ? 0 : 2;
  }
} catch (error) {
  console.error(error instanceof VerifyError ? error.message : error);
  process.exitCode = 1;
}
