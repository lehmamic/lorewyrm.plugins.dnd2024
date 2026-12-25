#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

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

const help = `Usage: node .claude/skills/verify/scripts/verify.mjs <command>

  launch                     Builds the plugin and keeps a copy of the build in .verify/run/
  doctor                     Says whether that copy is worth driving, changes nothing
  do <name> '<step>'…        Runs single steps, the character called <name> stays for the next call
  journey <feature>… | all   Runs the steps blocks of features/<feature>.md, each on empty state
  cleanup                    Deletes .verify/run/, keeps .verify/evidence/

Steps: names in double quotes are exact, /…/ is a regular expression. A choice is named by its label, or by the end of its key ("class:fighter#equipment").

  locale en|de                          Language of the labels, messages and the sheet
  create                                New character, workflow create
  goto <step>                           Opens a step and prints what it offers
  hidden <step>                         The workflow has this step but does not show it
  select "<entry>"                      Takes a card of the step (class, background, species), replaces the one before
  choose "<choice>" "<option>"…         Picks options or entries
  assign "<choice>" str=15 dex=14…      Assigns numbers, also for point buy
  dice "<choice>" 6 …                   Enters the numbers that were rolled
  offers "<choice>" "<option>"…         The choice offers these
  withholds "<choice>" "<option>"…      The choice does not offer these
  issue <code> ["<message>"]            The open step reports this problem
  clean                                 The open step reports no problem
  finish                                Ends the workflow, fails when a step has a problem
  level-up                              Next level, workflow level-up
  gains "<entry>"…                      The open step lists these as gained
  changeable                            Lists the choices of a finished character that can be changed, and what was picked
  change "<choice>" "<option>"…         Changes such a choice of a finished character, fails when a step of create reports a problem
  refuses "<choice>" "<option>"…        This change is not possible, the character stays as it is
  add "<item>"                          Puts an item into the inventory
  equip "<item>" | unequip "<item>"     Puts it on or off
  value <path> <number>                 A derived stat, such as values.armorClass or resources.hitPoints.max
  see "<text>"… | gone "<text>"…        The rendered sheet contains it or not
  shot <name>                           Writes the sheet in both languages, the character and its stats
  describe "<entry>"                    What a player reads on the card before choosing
  browse <type> [key=value]…            Entries of a type, filtered by their data
  roll "<entry>" [seed=1]               Rolls the dice of an entry
  statblock "<monster>"                 Reads and describes a monster
  encounter 3,3,3,3 "<monster>*2"…      Rates a fight for a party of these levels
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

function sourceHash() {
  const files = buildInputs.flatMap((name) => (name.includes('.') ? [join(root, name)] : filesOf(join(root, name))));
  const hash = createHash('sha256');
  for (const file of files.filter((name) => !/\.test\.ts$|\/src\/test\//.test(name)).sort()) {
    hash.update(relative(root, file)).update(readFileSync(file));
  }
  return hash.digest('hex');
}

function readInstance() {
  return existsSync(instanceFile)
    ? JSON.parse(readFileSync(instanceFile, 'utf8'))
    : fail('Nothing is launched in this checkout.', 'Run launch.');
}

async function loadPlugin() {
  const { createFakeHost, readPluginDirectory } = await import('@lorewyrm/plugin-api/testing');
  const api = await import('@lorewyrm/plugin-api');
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
    pack: bundle.pack,
    entries: compendium,
    books: filesOf(join(directory, 'dist/compendium')).flatMap((file) => JSON.parse(readFileSync(file, 'utf8')).books ?? []),
    manifest: bundle.manifest,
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

function createDriver(plugin, folder, state) {
  const { api, pack, entries, books, manifest, find, call } = plugin;
  const text = (localized, locale = state.locale) =>
    !localized ? '' : typeof localized === 'string' ? localized : (localized[locale] ?? localized.en);
  const nameOf = (id, locale) => text(find(id)?.name, locale) || id;
  const run = (operation, input, locale = state.locale) => call(operation, input, { locale });
  const stats = () => run('deriveStats', state.character);
  const workflow = () => pack.workflows.find(({ id }) => id === state.workflow) ?? fail('No workflow is open.', 'Use create or level-up.');
  const request = (step) => ({ workflow: workflow().id, step, character: state.character });
  const optionsOf = (step) => run('options', request(step));
  const issuesOf = (step) => run('validateStep', request(step));

  const isHidden = ({ id, hideEmpty, when }) => {
    const { gains, choices } = optionsOf(id);
    return (hideEmpty && !gains?.length && !choices?.length) || (when && !api.meetsPrerequisite(when, state.character));
  };
  const visibleSteps = () => workflow().steps.filter((step) => !isHidden(step));
  const openStep = () => visibleSteps().find(({ id }) => id === state.step) ?? fail('No step is open.', 'Use goto.');

  const only = (found, what, offered) =>
    found.length === 1
      ? found[0]
      : fail(`${found.length || 'No'} ${what}. Offered: ${offered.join(', ') || 'nothing'}`);
  const entryNamed = (name, types) => {
    const known = entries.filter(({ type }) => !types || types.includes(type));
    const found = known.filter((entry) => isName(text(entry.name), name) || entry.id.endsWith(`:${name}`));
    return only(found, `entries are called ${name}`, found.map(({ id }) => id));
  };
  const cardsOf = (step) => entries.filter((entry) => step.entries && api.matchesFilter(entry, step.entries));
  const choiceNamed = (name) => {
    const choices = optionsOf(openStep().id).choices ?? [];
    const found = choices.filter(({ key, choice }) => isName(text(choice.label), name) || key.endsWith(`:${name}`));
    return only(found, `choices are called ${name}`, choices.map(({ key, choice }) => `${text(choice.label)} (${key})`));
  };
  const offersOf = ({ choice }) => [
    ...(choice.options ?? choice.rows?.map(({ result }) => result) ?? []).map(({ id, label }) => ({ id, name: text(label), in: 'options' })),
    ...(choice.from ? entries.filter((entry) => api.matchesFilter(entry, choice.from)) : []).map((entry) => ({ id: entry.id, name: text(entry.name), in: 'entries' })),
  ];
  const offered = (open, name) => {
    const offers = offersOf(open);
    return only(offers.filter((offer) => isName(offer.name, name)), `options are called ${name}`, offers.map((offer) => offer.name));
  };
  const select = (key, selection) => (state.character.choices[key] = selection);

  function dropOrphans() {
    const ids = new Set(api.traceEntries(state.character, find).map(({ id }) => id));
    const ownerOf = (key) => key.slice(0, key.lastIndexOf('#'));
    const orphans = Object.keys(state.character.choices).filter((key) => ownerOf(key).includes(':') && !ids.has(ownerOf(key)));
    orphans.forEach((key) => delete state.character.choices[key]);
    if (orphans.length > 0) {
      dropOrphans();
    }
  }

  const finished = () => (state.character && !state.workflow ? state.character : fail('No finished character.', 'Use finish first.'));
  const createSteps = () => pack.workflows.find(({ id }) => id === 'create').steps;
  const createRequest = (step) => ({ workflow: 'create', step: step.id, character: finished() });
  const changeableChoices = () =>
    createSteps()
      .flatMap((step) => run('options', createRequest(step)).choices ?? [])
      .filter(({ key, choice }) => choice.changeAt?.length && finished().choices[key]);

  function change([name, ...picks]) {
    const choices = changeableChoices();
    const found = choices.filter(({ key, choice }) => isName(text(choice.label), name) || key.endsWith(`:${name}`));
    const open = only(found, `choices that can be changed are called ${name}`, choices.map(({ key, choice }) => `${text(choice.label)} (${key})`));
    const picked = Object.groupBy(picks.map((pick) => offered(open, pick)), (pick) => pick.in);
    const before = structuredClone(state.character);
    select(open.key, Object.fromEntries(Object.entries(picked).map(([part, list]) => [part, list.map(({ id }) => id)])));
    dropOrphans();
    const issues = createSteps().flatMap((step) => run('validateStep', createRequest(step)).map(({ message }) => `${step.id}: ${message}`));
    if (issues.length > 0) {
      state.character = before;
      fail(`The choice cannot be changed like this.\n${issues.join('\n')}`);
    }
    return `${open.key} = ${JSON.stringify(state.character.choices[open.key])}`;
  }

  function wear(name, equipped) {
    const { inventory } = stats();
    const [id, item] = only(
      Object.entries(inventory).filter(([, { entry }]) => isName(nameOf(entry), name)),
      `carried items are called ${name}`,
      Object.values(inventory).map(({ entry }) => nameOf(entry)),
    );
    if (item.equipped === undefined) {
      fail(`${name} cannot be put on.`);
    }
    state.character.play = { ...state.character.play, inventory: { ...inventory, [id]: { ...item, equipped } } };
  }

  const diceOf = (roll) => (roll.circumstance?.tone === 'impossible' ? ['—'] : [roll.text, ...(roll.damage ?? []).map(({ text }) => text)]);
  const outcomeText = (roll) =>
    [
      diceOf(roll).join(', '),
      ...(roll.circumstance ? [`${roll.circumstance.label}: ${roll.circumstance.reason}`] : []),
    ].join(', ');
  const rollText = (roll) => `${roll.label ?? nameOf(roll.entry)}: ${outcomeText(roll)}`;

  function actionLine(action, { derived, rolls, locale }) {
    const own = (action.rolls ?? []).map((id) => rolls.find((roll) => roll.id === id) ?? fail(`${action.id} names the roll ${id}, which does not exist.`));
    const max = derived.resources?.[action.resource]?.max;
    const uses = action.resource
      ? [`${text(pack.values?.[action.resource]?.label, locale) || action.resource} ${max - (state.character.play?.used?.[action.resource] ?? 0)}/${max}`]
      : [];
    const properties = action.properties ? [text(action.properties, locale)] : own.flatMap(({ notes }) => notes ?? []);
    const parts = [...(own.length > 0 ? [own.map(outcomeText).join('; ')] : []), ...properties, ...uses, ...(action.description ? [text(action.description, locale)] : [])];
    return `- ${text(action.label, locale)}: ${parts.join(' | ')}`;
  }

  function actionLines(found) {
    const groups = [...(pack.sheet.actionGroups ?? []), { id: undefined, label: { en: 'Other', de: 'Sonstiges' } }];
    return groups.flatMap(({ id, label }) => {
      const inGroup = (found.derived.actions ?? []).filter(({ group }) => group === id);
      return inGroup.length > 0 ? [`### ${text(label, found.locale)}`, ...inGroup.map((action) => actionLine(action, found))] : [];
    });
  }

  function fieldLines(field, { derived, rolls, locale }) {
    const [scope, ...rest] = field.bind.split(/[.:]/);
    const key = rest.join('.');
    const label = text(field.label ?? pack.values?.[key]?.label, locale) || key;
    const isWanted = (id) => (!key || isBelow(id, key)) && !field.except?.some((except) => isBelow(id, except));
    switch (scope) {
      case 'values': {
        const lines = Object.entries(derived.values)
          .filter(([id]) => (['value-list', 'ability'].includes(field.widget) ? isWanted(id) : id === key))
          .filter(([, value]) => value !== 0 || !(field.flags || field.hideEmpty))
          .map(([id, value]) => `${text(pack.values?.[id]?.label, locale) || id} ${value}`);
        const fieldRolls = rolls.filter(({ id }) => field.rolls?.includes(id)).map((roll) => `  ${rollText(roll)}`);
        return [...lines, ...fieldRolls];
      }
      case 'resources':
        return Object.entries(derived.resources ?? {})
          .filter(([id, { max }]) => isWanted(id) && max > 0)
          .map(([id, { max }]) => `${text(pack.values?.[id]?.label, locale) || id} ${max - (state.character.play?.used?.[id] ?? 0)}/${max}`);
      case 'texts':
        return derived.texts?.[key] ? [`${label}: ${text(derived.texts[key], locale)}`] : [];
      case 'entries': {
        const isShown = ({ id, roles }) =>
          find(id)?.type === key &&
          (!field.roles || (roles ?? []).some((role) => field.roles.includes(role))) &&
          !(roles && roles.every((role) => field.exceptRoles?.includes(role)));
        const names = (derived.entries ?? []).filter(isShown).map(({ id }) => nameOf(id, locale));
        return names.length > 0 ? [`${label}: ${names.join(', ')}`] : [];
      }
      case 'actions':
        return actionLines({ derived, rolls, locale });
      case 'rolls':
        return rolls.filter(({ entry, type, damage }) => entry && (type === 'attack' || (type === 'save' && damage))).map(rollText);
      case 'inventory':
        return Object.values(derived.inventory ?? {}).map(
          ({ entry, quantity, equipped }) => `${nameOf(entry, locale)} ×${quantity}${equipped ? ' (equipped)' : ''}`,
        );
      default:
        return [];
    }
  }

  function sheet(locale = state.locale) {
    const derived = run('deriveStats', state.character, locale);
    const rolls = run('describeRolls', { character: state.character }, locale);
    const sections = pack.sheet.sections.map((section) => {
      const lines = section.fields.flatMap((field) => fieldLines(field, { derived, rolls, locale }));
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

  return {
    locale: ([locale]) => (state.locale = manifest.languages.includes(locale) ? locale : fail(`No language ${locale}.`)),
    create: () => {
      const values = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
      state.character = { systemId: manifest.id, level: 1, values, choices: {}, entries: [] };
      state.workflow = 'create';
      state.step = undefined;
      return 'Empty character of level 1';
    },
    goto: ([id]) => {
      state.step = visibleSteps().some((step) => step.id === id)
        ? id
        : fail(`The step ${id} is not shown. Shown: ${visibleSteps().map((step) => step.id).join(', ')}`);
      const { choices = [], gains = [] } = optionsOf(id);
      const cards = openStep().kind === 'select-entry' ? cardsOf(openStep()).map(({ name }) => text(name)) : [];
      return [
        text(openStep().label),
        ...(cards.length > 0 ? [`cards: ${cards.join(', ')}`] : []),
        ...(gains.length > 0 ? [`gains: ${gains.map((gain) => nameOf(gain)).join(', ')}`] : []),
        ...choices.map((open) => `${text(open.choice.label)} (${open.key}, ${open.choice.type}): ${offersOf(open).map(({ name }) => name).join(', ')}`),
      ].join('\n');
    },
    hidden: ([id]) => {
      const step = workflow().steps.find((candidate) => candidate.id === id) ?? fail(`The workflow has no step ${id}.`);
      return isHidden(step) ? `${id} is not shown` : fail(`The step ${id} is shown.`);
    },
    select: ([name]) => {
      const cards = cardsOf(openStep());
      const card = only(cards.filter((entry) => isName(text(entry.name), name)), `cards are called ${name}`, cards.map((entry) => text(entry.name)));
      state.character.entries = [...state.character.entries.filter(({ id }) => find(id)?.type !== card.type), { id: card.id }];
      dropOrphans();
      return card.id;
    },
    choose: ([name, ...picks]) => {
      const open = choiceNamed(name);
      const picked = picks.map((pick) => offered(open, pick));
      select(open.key, Object.groupBy(picked, (pick) => pick.in));
      for (const part of ['options', 'entries']) {
        if (state.character.choices[open.key][part]) {
          state.character.choices[open.key][part] = state.character.choices[open.key][part].map(({ id }) => id);
        }
      }
      dropOrphans();
      return `${open.key} = ${JSON.stringify(state.character.choices[open.key])}`;
    },
    assign: ([name, ...pairs]) => {
      const { key, choice } = choiceNamed(name);
      const numbers = pairsOf(pairs);
      if (choice.type === 'budget') {
        const spend = choice.items.map(({ target, min, costs }) => [target, costs[(numbers[target] ?? min) - min]]);
        Object.assign(state.character.values, numbers);
        select(key, { spend: Object.fromEntries(spend) });
      } else {
        select(key, { ...state.character.choices[key], assign: numbers });
      }
      return `${key} = ${JSON.stringify(state.character.choices[key])}`;
    },
    dice: ([name, ...numbers]) => {
      const { key, choice } = choiceNamed(name);
      select(key, { rolls: numbers.map(Number) });
      return `${choice.dice}: ${numbers.join(', ')}`;
    },
    offers: ([name, ...names]) => {
      const offers = offersOf(choiceNamed(name));
      return expectAll(names, (wanted) => offers.some((offer) => isName(offer.name, wanted)), 'Not offered');
    },
    withholds: ([name, ...names]) => {
      const offers = offersOf(choiceNamed(name));
      return expectAll(names, (wanted) => !offers.some((offer) => isName(offer.name, wanted)), 'Offered');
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
      const { choices, level } = state.character;
      const keep = (key) => key.replace(/^level-up#/, `level-up@${level}#`);
      state.character.choices = Object.fromEntries(Object.entries(choices).map(([key, value]) => [keep(key), value]));
      state.workflow = undefined;
      return `Level ${level} is finished`;
    },
    'level-up': () => {
      if (!state.character || state.workflow) {
        fail('No finished character.', 'Use finish first.');
      }
      state.character.level += 1;
      state.workflow = 'level-up';
      return `Level ${state.character.level}`;
    },
    changeable: () =>
      changeableChoices()
        .map(({ key, choice }) => {
          const { entries: picked = [], options = [] } = state.character.choices[key];
          return `${text(choice.label)} (${key}): ${[...picked.map((id) => nameOf(id)), ...options].join(', ')}`;
        })
        .join('\n') || 'nothing',
    change,
    refuses: (args) => {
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
    gains: (names) => {
      const gains = (optionsOf(openStep().id).gains ?? []).map((id) => nameOf(id));
      return expectAll(names, (name) => gains.some((gain) => isName(gain, name)), `Not gained (gains: ${gains.join(', ')})`);
    },
    add: ([name]) => {
      const entry = entryNamed(name, pack.loot.entryTypes);
      const inventory = { ...stats().inventory };
      const id = entry.id.split(':').slice(1).join('-');
      inventory[id] = { entry: entry.id, quantity: 1, ...(equippedTypes.includes(entry.type) ? { equipped: false } : {}) };
      state.character.play = { ...state.character.play, inventory };
      return entry.id;
    },
    equip: ([name]) => wear(name, true),
    unequip: ([name]) => wear(name, false),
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
    shot: ([name]) => {
      for (const locale of manifest.languages) {
        writeFileSync(join(folder, `${name}.${locale}.md`), sheet(locale));
      }
      writeFileSync(join(folder, `${name}.character.json`), JSON.stringify(state.character, null, 2));
      writeFileSync(join(folder, `${name}.stats.json`), JSON.stringify(stats(), null, 2));
      return `${relative(root, folder)}/${name}.*`;
    },
    describe: ([name]) => {
      const { id } = entryNamed(name, ['class', 'subclass', 'background', 'species', 'feat', 'spell']);
      const { subtitle, facts = [], features = [] } = run('describeOptions', { entries: [id] })[id] ?? fail(`No description of ${id}.`);
      return [subtitle, ...facts.map((fact) => `${fact.label}: ${fact.text}`), `Features: ${features.map((feature) => nameOf(feature)).join(', ')}`].join('\n');
    },
    browse: ([type, ...pairs]) => {
      const filter = Object.entries(pairsOf(pairs));
      const found = entries.filter((entry) => entry.type === type && filter.every(([key, value]) => entry.data?.[key] === value));
      return `${found.length} found: ${found.map((entry) => text(entry.name)).join(', ')}`;
    },
    roll: ([name, seed = 'seed=1']) => {
      const entry = entryNamed(name);
      return (entry.rolls ?? fail(`${entry.id} has no dice.`))
        .flatMap((roll) => [roll, ...(roll.damage ?? [])])
        .map((roll) => `${roll.id}: ${JSON.stringify(call('resolveRoll', { roll }, { locale: state.locale, seed: pairsOf([seed]).seed }))}`)
        .join('\n');
    },
    statblock: ([name]) => {
      const { name: names, description, data } = entryNamed(name, pack.statblock.entryTypes);
      const read = run('readStatblock', { name: text(names), description: text(description), data });
      const { subtitle, summary, facts, scores, sections } = run('describeStatblock', { data: read });
      return [
        `${text(names)}: ${subtitle}`,
        summary,
        ...facts.map(({ label, value }) => `${label}: ${value}`),
        scores.map(({ label, score, save }) => `${label} ${score} (save ${save})`).join(', '),
        ...sections.map((section) => `${section.label ?? section.id}: ${section.text}`),
      ].join('\n');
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
}

const withoutAnswer = ['answer', 'lacks', 'see', 'gone', 'passage'];

function drive(plugin, instance, feature, lines, state) {
  const folder = join(root, instance.evidence, feature);
  mkdirSync(folder, { recursive: true });
  const driver = createDriver(plugin, folder, state);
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
      return false;
    }
  }
  return true;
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

async function runSteps([name, ...steps]) {
  if (!/^[\w-]+$/.test(name ?? '') || steps.length === 0) {
    fail('Expected a name and at least one step.', 'Run --help.');
  }
  const instance = readInstance();
  requireCurrent(instance);
  const stateFile = join(runFolder, `${name}.state.json`);
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { locale: 'en' };
  const passed = drive(await loadPlugin(), instance, name, steps, state);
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
    return { feature, steps: steps.length, passed: drive(plugin, instance, feature, steps, { locale: 'en' }) };
  });
  console.log('');
  for (const { feature, steps, passed } of results) {
    console.log(`${passed ? 'PASS' : 'FAIL'}  ${feature} (${steps} steps) → ${instance.evidence}/${feature}/`);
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
