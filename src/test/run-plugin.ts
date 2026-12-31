import type { CharacterDraft, Entry, HostApiV1, Roll } from '@lorewyrm/plugin-api';

import { weaponOf } from '../expressions';
import { createAutoPlayer } from './auto-player';
import { fighter, testHost, wizard } from './characters';
import { checkedPlugin as plugin } from './checked-plugin';
import { pack } from './pack';
import { classOf, ofType } from './play-every-subclass';

const ownedTypes = ['feat', 'feature', 'spell', 'skill', 'tool', 'proficiency', 'item'];
const shares = 5;

function hostFor(entries: readonly Entry[]): HostApiV1 {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return { ...testHost(), entries: { get: <T>(id: string) => (byId.get(id) ?? null) as T | null } };
}

function readMonsters(monsters: readonly Entry[], host: HostApiV1) {
  for (const { id, name, data, description } of monsters) {
    for (const text of ['', (description as { en?: string } | undefined)?.en ?? '']) {
      const request = { name: name.en!, description: text, data };
      const read = plugin.readStatblock!(request, host);
      plugin.describeStatblock!({ data: read }, host);
      const choices = Object.fromEntries(
        plugin.statblockChoices!(request, host).map((choice) => [
          choice.id,
          { options: choice.options.slice(0, choice.count).map((option) => option.id) },
        ]),
      );
      plugin.readStatblock!({ ...request, choices }, host);
    }
    plugin.difficulty!({ party: [{ level: 5 }], opponents: [{ entry: id }] }, host);
  }
}

function askForHolding(entries: readonly Entry[], host: HostApiV1) {
  const facilities = ofType(entries, 'bastion-facility').map(({ id }) => id);
  for (const { id } of ofType(entries, 'bastion-rules')) {
    plugin.holding!({ character: fighter({ level: 20 }), facilities, rules: [id] }, host);
  }
}

function askForCrafting(entries: readonly Entry[], host: HostApiV1) {
  const { types } = pack.crafting!.entries;
  const made = entries.filter(({ type }) => types!.includes(type)).map(({ id }) => id);
  const tools = Object.fromEntries(ofType(entries, 'tool').map(({ id }) => [id, { entry: id, quantity: 1 }]));
  plugin.crafting!({ character: wizard({ play: { inventory: tools } }), entries: made }, host);
}

const hazardTypes = ['trap', 'hazard', 'environmental-effect', 'siege-equipment'];

const unrecordedBySpread = (data: Entry['data'] = {}): Entry['data'] =>
  new Proxy({}, { get: (_, key) => Reflect.get(data, key) as unknown });

function faceHazards(entries: readonly Entry[], host: HostApiV1) {
  for (const { id, type, name, description, data, rolls } of hazardTypes.flatMap((type) => ofType(entries, type))) {
    const entry = { entry: id, type, name: name.en!, description: description?.en, rolls };
    plugin.hazard!({ ...entry, data: unrecordedBySpread(data), party: [{ level: 11 }] }, host);
  }
}

function deriveWithEverything(entries: readonly Entry[], host: HostApiV1) {
  const owned = entries.filter(({ type }) => ownedTypes.includes(type)).map(({ id }) => ({ id }));
  const weapons = ofType(entries, 'weapon');
  const magicItems = ofType(entries, 'magic-item');
  const attunedTo = (index: number, armor: readonly Entry[] = []): CharacterDraft['play'] => {
    const shared = magicItems.filter((_, at) => at % shares === index % shares);
    const used = [...armor, ...weapons, ...shared].map(({ id }) => ({
      entry: id,
      quantity: 1,
      equipped: true,
      states: { attuned: true },
    }));
    return { inventory: Object.fromEntries(used.entries()), overrides: { 'attunement.max': used.length } };
  };
  const characters: CharacterDraft[] = [
    ...ofType(entries, 'class').map(({ id }, index) =>
      fighter({ level: 20, entries: [{ id }, ...owned], play: attunedTo(index) }),
    ),
    ...ofType(entries, 'armor').map((armor, index) =>
      fighter({
        level: 20,
        values: { str: 8, dex: 14, con: 13, int: 8, wis: 10, cha: 12 },
        entries: [{ id: 'dnd-2024:class:monk' }, ...owned],
        play: attunedTo(index, [armor]),
      }),
    ),
    ...ofType(entries, 'species').map(({ id }) => fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id }] })),
  ];
  const conditions = Object.fromEntries(
    ofType(entries, 'rule').flatMap(({ id, tags }) => (tags?.includes('condition') ? [[id, 1]] : [])),
  );
  characters.push(fighter({ play: { conditions } }));
  for (const { id } of ofType(entries, 'species')) {
    const character = fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id }] });
    for (const step of ['class', 'species', 'abilities']) {
      plugin.options!({ workflow: 'create', step, character }, host);
    }
  }
  for (const character of characters) {
    plugin.deriveStats(character, host);
    plugin.describeRolls!({ character }, host);
    plugin.validateChoices!(character, host);
  }
}

function resolveEveryRoll(entries: readonly Entry[], host: HostApiV1) {
  const classes = ['wizard', 'monk'].map((name) => ({ id: `dnd-2024:class:${name}` }));
  const weaponIds = new Set(['weapon', 'magic-item'].flatMap((type) => ofType(entries, type).map(({ id }) => id)));
  const options = { critical: true, slotLevel: 9, characterLevel: 11 };
  for (const roll of entries.flatMap(({ rolls }) => rolls ?? [])) {
    const damage = roll.type === 'attack' ? (roll.damage ?? []) : [];
    const parts: Roll[] = [roll, ...damage.map((part) => ({ ...part, id: part.id ?? part.type }))];
    const weapons = [...new Set(parts.map(weaponOf))].flatMap((id) =>
      id !== undefined && weaponIds.has(id) ? [{ id, as: 'equipped' }] : [],
    );
    const character = wizard({ level: 11, entries: [...classes, ...weapons] });
    plugin.describeRolls!({ rolls: parts, character, options }, host);
    plugin.describeRolls!({ rolls: parts, options }, host);
    for (const part of parts) {
      plugin.resolveRoll({ roll: part, character, options }, host);
    }
  }
}

function playEverySubclass(entries: readonly Entry[], subclasses: readonly Entry[], host: HostApiV1) {
  const { playToLevel20 } = createAutoPlayer(entries, host);
  const backgrounds = ofType(entries, 'background');
  const species = ofType(entries, 'species');
  for (const [index, subclass] of subclasses.entries()) {
    const { draft } = playToLevel20({
      classId: classOf(subclass),
      subclassId: subclass.id,
      backgroundId: backgrounds[index % backgrounds.length]!.id,
      speciesId: species[index % species.length]!.id,
    });
    plugin.deriveStats(draft, host);
    plugin.describeRolls!({ character: draft }, host);
    plugin.validateChoices!(draft, host);
  }
}

export function runPlugin(entries: readonly Entry[], subclasses: readonly Entry[]) {
  const host = hostFor(entries);
  plugin.describeOptions!({ entries: entries.map(({ id }) => id) }, host);
  readMonsters(ofType(entries, 'monster'), host);
  askForHolding(entries, host);
  askForCrafting(entries, host);
  faceHazards(entries, host);
  deriveWithEverything(entries, host);
  resolveEveryRoll(entries, host);
  playEverySubclass(entries, subclasses, host);
}
