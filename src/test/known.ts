import { readFileSync } from 'node:fs';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from '../describe';
import { deriveStats } from '../stats';
import { armored } from './armored';
import { fighter, testHost } from './characters';
import { pack, packEntries } from './pack';

const glassWeaver: Entry = {
  id: 'demo:class:glass-weaver',
  type: 'class',
  name: { en: 'Glass Weaver' },
  data: { hitDie: 8, savingThrows: ['int', 'wis'], spellcastingAbility: 'int' },
  progression: { track: 'level', max: 20, steps: [{ at: 1, values: { 'spellSlots.level1': 2 } }] },
};
const host = testHost({ extra: [glassWeaver] });
const worn = (item: string) => ({ entry: `dnd-2024:magic-item:${item}`, quantity: 1, equipped: true });
const highest = JSON.parse(
  readFileSync(`${import.meta.dirname}/level-20-characters.snap.json`, 'utf8'),
) as CharacterDraft[];
const characters: CharacterDraft[] = [
  ...highest,
  ...highest.map((character) => ({ ...character, level: 1 })),
  ...packEntries
    .filter(({ type }) => type === 'species')
    .map(({ id }) => fighter({ entries: [{ id: 'dnd-2024:class:fighter' }, { id }] })),
  fighter({
    entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:background:soldier' }],
    choices: {
      'dnd-2024:background:soldier#ability-scores': { assign: { str: 2, con: 1 } },
      'dnd-2024:background:soldier#tool': { entries: ['dnd-2024:tool:dice'] },
    },
    data: { details: { alignment: 'neutral-good' } },
  }),
  armored({ classId: 'monk', abilities: { str: 8 }, wear: ['plate', 'shield'] }),
  {
    ...armored({ classId: 'fighter' }),
    play: {
      inventory: {
        ring: { ...worn('ring-of-elemental-command-air'), states: { attuned: true } },
        cloak: worn('cloak-of-protection'),
      },
    },
  },
  fighter({
    level: 5,
    entries: [{ id: 'dnd-2024:class:cleric' }],
    choices: {
      'level-up@2#class': { entries: ['dnd-2024:class:paladin'] },
      'level-up@3#class': { entries: ['dnd-2024:class:paladin'] },
      'level-up@4#class': { entries: ['dnd-2024:class:paladin'] },
      'level-up@5#class': { entries: ['dnd-2024:class:wizard'] },
    },
  }),
  fighter({
    level: 5,
    entries: [{ id: 'dnd-2024:class:paladin' }],
    choices: {
      'level-up@4#class': { entries: ['dnd-2024:class:cleric'] },
      'level-up@5#class': { entries: ['dnd-2024:class:barbarian'] },
    },
  }),
  fighter({
    level: 3,
    entries: [{ id: 'dnd-2024:class:wizard' }],
    choices: {
      'level-up@2#class': { entries: ['dnd-2024:class:warlock'] },
      'level-up@3#class': { entries: [glassWeaver.id] },
    },
  }),
  fighter({
    level: 2,
    entries: [{ id: 'dnd-2024:class:wizard' }],
    choices: { 'level-up@2#class': { entries: ['dnd-2024:class:warlock'] } },
  }),
  fighter({
    entries: [{ id: 'dnd-2024:class:rogue' }],
    choices: { 'dnd-2024:feature:rogue-thieves-cant#language': { entries: ['dnd-2024:language:common'] } },
  }),
];
const stats = characters.map((character) => deriveStats(character, host));

const resources = new Set(stats.flatMap((derived) => Object.keys(derived.resources!)));
const valuesFromPlay = ['level', 'experience', 'heroicInspiration'];

export const knownEntries = stats.flatMap((derived) => derived.entries!);

export const known = {
  actions: stats.flatMap((derived) => derived.actions!),
  values: new Set([...stats.flatMap((derived) => Object.keys(derived.values)), ...valuesFromPlay]),
  resources,
  texts: new Set(stats.flatMap((derived) => Object.keys(derived.texts!))),
  rolls: new Set(characters.flatMap((character) => describeRolls({ character }, host).map(({ id }) => id))),
  roles: new Set(knownEntries.flatMap(({ roles = [] }) => roles)),
  recharges: new Set(
    stats.flatMap((derived) =>
      Object.values(derived.resources!).flatMap(({ recharge, recharges = [] }) => [
        ...(recharge ? [recharge] : []),
        ...recharges.map(({ rest }) => rest),
      ]),
    ),
  ),
  slots: new Set(
    stats.flatMap((derived) =>
      Object.values(derived.inventory!).flatMap((item) => ('slot' in item ? (item.slot ?? []) : [])),
    ),
  ),
  details: new Set(
    pack.workflows!.flatMap(({ steps }) => steps.flatMap(({ fields = [] }) => fields.map(({ id }) => `details.${id}`))),
  ),
};

export function isBelow(key: string, parent: string): boolean {
  return key === parent || key.startsWith(`${parent}.`);
}

export function isKnownBind(bind: string): boolean {
  const [scope, key] = [bind.split('.')[0]!, bind.split('.').slice(1).join('.')];
  switch (scope) {
    case 'values':
    case 'resources':
    case 'texts':
      return known[scope].has(key);
    case 'data':
      return known.details.has(key);
    case 'notes':
      return true;
    default:
      return ['name', 'conditions', 'rolls', 'inventory', 'actions', 'aliases'].includes(bind);
  }
}
