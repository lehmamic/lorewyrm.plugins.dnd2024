import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import Ajv2020 from 'ajv/dist/2020.js';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';

import type { ContentPack, Entry, PluginManifest, PluginPack } from '@lorewyrm/plugin-api';

import { releasedSchema } from '../tools/release/data-schema.ts';
import { packageZip } from '../tools/release/zip.ts';
import { pack, packEntries } from './test/pack';
import { ofType } from './test/play-every-subclass';
import { type JsonSchema, readName, type RecordedRead, recordReads, undescribedReads } from './test/recorded-reads';
import { runPlugin } from './test/run-plugin';

const root = join(import.meta.dirname, '..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
const schema = read<JsonSchema>('schema/data.schema.json');
const srdEntries = readdirSync(join(root, 'srd/entries'))
  .sort()
  .flatMap((file) => read<Entry[]>(`srd/entries/${file}`));

const ajv = new Ajv2020({ allErrors: true, strictTypes: true, allowUnionTypes: true });
const validate = ajv.compile(schema);

function errorsOf(entry: object): string[] {
  validate(entry);
  return (validate.errors ?? []).map(({ instancePath, message }) => `${instancePath} ${message}`);
}

const failuresOf = (entries: readonly Entry[]) =>
  entries.flatMap((entry) => errorsOf(entry).map((error) => `${entry.id} ${error}`));

function entry(type: string, data?: Entry['data'], rest: object = {}): Entry {
  return { id: `dnd-2024:${type}:glass-test`, type, name: { en: 'Glass Test' }, ...(data ? { data } : {}), ...rest };
}

const glassPrice = { amount: 1, currency: 'gp' };
const glassSize = { id: 'pane', name: { en: 'Pane' } };
const glassKind = { id: 'glass', name: { en: 'Glass' }, sizes: [glassSize] };
const bastionRules = (data: object) => entry('bastion-rules', { level: 2, turnDays: 3, kinds: [glassKind], ...data });
const glassYield = (one: object) => bastionRules({ orders: [{ id: 'blow', name: { en: 'Blow' }, yields: [one] }] });
const classData = { hitDie: 8, savingThrows: ['str', 'dex'] };
const spellData = { level: 1, school: 'glass', classes: [] as string[] };
const backgroundData = { feat: 'glass', skills: ['dnd-2024:skill:glass'] };
const armorRule = (rule: object) => entry('feature', { armorRules: [rule] });
const monsterChoice = (choice: object) => entry('monster', { cr: 1, choices: [choice] });
const glassPhrases = [{ text: { en: 'some glass' }, with: { en: '{option} glass' } }];
const glassColor = {
  id: 'color',
  kind: 'text',
  label: { en: 'Color' },
  options: [{ id: 'red', label: { en: 'Red' } }],
  replaces: glassPhrases,
};
const glassCraft = { id: 'craft', kind: 'skill', label: { en: 'Craft' }, replaces: glassPhrases };
const rollData = (data: object) =>
  entry('spell', spellData, {
    rolls: [{ id: 'attack', type: 'attack', damage: [{ type: 'damage', dice: '1d6', data }] }],
  });

const glassAction = (more: object) => entry('feature', { actions: [{ id: 'use', text: { en: 'x' }, ...more }] });
const glassDie = { count: { kind: 'fixed', amount: 1 }, die: { kind: 'fixed', amount: 6 } };
const glassUses = (more: object) =>
  entry('magic-item', { uses: [{ resource: 'charges.glass', max: { kind: 'fixed', amount: 7 }, ...more }] });
const glassWeapon = { weapons: ['dnd-2024:weapon:club', { category: 'martial', range: 'melee' }] };
const glassRolls = { rollTable: { dice: '1d4', rows: [{ when: { min: 1, max: 4 }, results: [{ text: { en: 'Glass' } }] }] } };
const table = (data?: Entry['data']) => entry('table', data, glassRolls);

const glassSpells = {
  kind: 'spell-bonus',
  targets: ['spellSaveDc'],
  spells: { by: 'class', class: 'dnd-2024:class:glass' },
  amount: 1,
};
const itemRule = (rule: object) => entry('magic-item', { valueRules: [rule] });

const invalid: [name: string, entry: Entry, path: string][] = [
  ['a companion without a stat block', glassAction({ companion: { proficiencyBonus: true } }), '/data/actions/0/companion'],
  [
    'a companion with a number that is no maximum',
    glassAction({ companion: { statblock: 'dnd-2024:monster:glass', armorClass: 12 } }),
    '/data/actions/0/companion/armorClass',
  ],
  [
    'a companion without the Proficiency Bonus said as false',
    glassAction({ companion: { statblock: 'dnd-2024:monster:glass', proficiencyBonus: false } }),
    '/data/actions/0/companion/proficiencyBonus',
  ],
  ['creators without a text', entry('item', { craftedBy: { ids: ['dnd-2024:species:glass'] } }), '/data/craftedBy'],
  [
    'a creator that is no id',
    entry('item', { craftedBy: { creatures: { en: 'glass' }, ids: ['glass'] } }),
    '/data/craftedBy/ids/0',
  ],
  ['a field of the creators that is not there', entry('item', { craftedBy: { creatures: { en: 'glass' }, who: 1 } }), '/data/craftedBy'],
  ['a proficiency without entries', itemRule({ kind: 'proficiency' }), '/data/valueRules/0'],
  ['a language that is no id', itemRule({ kind: 'language', entries: ['glass'] }), '/data/valueRules/0/entries/0'],
  [
    'a bonus to something else for some spells',
    itemRule({ ...glassSpells, targets: ['armorClass'] }),
    '/data/valueRules/0/targets/0',
  ],
  ['the spells of no class', itemRule({ ...glassSpells, spells: { by: 'class' } }), '/data/valueRules/0/spells'],
  ['a die for initiative with a bonus', itemRule({ kind: 'initiative-die', dice: '1d4+1' }), '/data/valueRules/0/dice'],
  [
    'grants under a condition without the other item',
    itemRule({ kind: 'grants', targets: ['resistance.poison'] }),
    '/data/valueRules/0',
  ],
  [
    'an effect of two items without the other one',
    itemRule({ kind: 'other-weapons', attunedWith: [] }),
    '/data/valueRules/0/attunedWith',
  ],
  ['a bonus on dice that is a number', glassAction({ damage: { ...glassDie, bonus: 3 } }), '/data/actions/0/damage/bonus'],
  ['a damage type of a choice without an id', glassAction({ damage: { ...glassDie, typeOfChoice: '' } }), '/data/actions/0/damage/typeOfChoice'],
  ['a save without a DC', glassAction({ save: { abilities: ['con'] } }), '/data/actions/0/save'],
  ['a save that no ability rolls', glassAction({ save: { abilities: [], dc: 'spellcasting' } }), '/data/actions/0/save/abilities'],
  ['a save of an unknown ability', glassAction({ save: { abilities: ['luck'], dc: ['str'] } }), '/data/actions/0/save/abilities/0'],
  ['a DC that is a number', glassAction({ save: { abilities: ['con'], dc: 15 } }), '/data/actions/0/save/dc'],
  ['a success that nothing knows', glassAction({ save: { abilities: ['con'], dc: ['str'], onSuccess: 'none' } }), '/data/actions/0/save/onSuccess'],
  [
    'damage of an action that grows at slot levels without the levels',
    glassAction({ damage: { ...glassDie, scaling: { kind: 'slot-levels', dice: '1d6' } } }),
    '/data/actions/0/damage/scaling',
  ],
  [
    'more attacks as the scaling of damage of an action',
    glassAction({ damage: { ...glassDie, scaling: { kind: 'cantrip-attacks', levels: [5] } } }),
    '/data/actions/0/damage/scaling/kind',
  ],
  ['the rolls of an action as a text', glassAction({ rolls: 'attack' }), '/data/actions/0/rolls'],
  ['an attack with no weapon', glassAction({ withWeapon: { weapons: [] } }), '/data/actions/0/withWeapon/weapons'],
  [
    'an attack with a weapon by an unknown ability',
    glassAction({ withWeapon: { ...glassWeapon, ability: 'luck' } }),
    '/data/actions/0/withWeapon/ability',
  ],
  [
    'an attack with a weapon and an unknown proficiency',
    glassAction({ withWeapon: { ...glassWeapon, proficiency: true } }),
    '/data/actions/0/withWeapon/proficiency',
  ],
  [
    'dice that grow at slot levels without the levels',
    rollData({ scaling: { kind: 'slot-levels', dice: '1d6' } }),
    '/rolls/0/damage/0/data/scaling',
  ],
  [
    'advantage on a whole ability check',
    entry('feature', { valueRules: [{ kind: 'advantage', targets: ['check.str'] }] }),
    '/data/valueRules/0/targets/0',
  ],
  [
    'advantage on saves against something unknown',
    entry('feature', { valueRules: [{ kind: 'save-advantage', on: ['sleepy'] }] }),
    '/data/valueRules/0/on/0',
  ],
  [
    'advantage on saves against nothing',
    entry('feature', { valueRules: [{ kind: 'save-advantage', on: [] }] }),
    '/data/valueRules/0/on',
  ],
  [
    'a weapon filter without a range',
    entry('feature', { valueRules: [{ kind: 'weapon', weapons: [{ category: 'simple' }] }] }),
    '/data/valueRules/0/weapons/0',
  ],
  [
    'a weapon rule that is alone as a text',
    entry('feature', { valueRules: [{ kind: 'weapon', weapons: ['dnd-2024:weapon:glass'], alone: 'yes' }] }),
    '/data/valueRules/0/alone',
  ],
  [
    'an attack bonus of a weapon that is a text',
    entry('feature', { valueRules: [{ kind: 'weapon', weapons: ['dnd-2024:weapon:glass'], attack: '2' }] }),
    '/data/valueRules/0/attack',
  ],
  [
    'a sum of no uses',
    entry('feature', { uses: [{ resource: 'glass', max: { kind: 'sum', of: [] }, recharge: 'long-rest' }] }),
    '/data/uses/0/max/of',
  ],
  [
    'a sum with a part without its amount',
    entry('feature', { uses: [{ resource: 'glass', max: { kind: 'sum', of: [{ kind: 'fixed' }] }, recharge: 'long-rest' }] }),
    '/data/uses/0/max/of/0',
  ],
  [
    'a spellcasting ability choice that is no id',
    entry('feat', { category: 'general', spellcastingAbilityChoice: '' }),
    '/data/spellcastingAbilityChoice',
  ],
  ['a species with an unknown spellcasting ability', entry('species', { spellcastingAbility: 'luck' }), '/data/spellcastingAbility'],
  ['advantage without targets', entry('feature', { valueRules: [{ kind: 'advantage' }] }), '/data/valueRules/0'],
  ['a class without a hit die', entry('class', { savingThrows: ['str'] }), '/data'],
  ['a class without data', entry('class'), ''],
  ['uses that nothing gives back', glassUses({}), '/data/uses/0'],
  ['uses with both a rest and a rule', glassUses({ recharge: 'long-rest', regains: { en: 'x' } }), '/data/uses/0'],
  ['a rule for uses that is no localized text', glassUses({ regains: 'at dawn' }), '/data/uses/0/regains'],
  ['charges without a maximum', glassAction({ resource: 'glass', charges: { min: 1 } }), '/data/actions/0/charges'],
  ['an action that never spends a charge', glassAction({ charges: { min: 0, max: 0 } }), '/data/actions/0/charges/max'],
  ['charges as a number', glassAction({ charges: 1 }), '/data/actions/0/charges'],
  ['an action without a text', entry('feature', { actions: [{ id: 'use' }] }), '/data/actions/0'],
  [
    'an unknown group of an action',
    entry('feature', { actions: [{ id: 'use', group: 'free', text: { en: 'x' } }] }),
    '/data/actions/0/group',
  ],
  [
    'uses without the amount of their maximum',
    entry('feature', { uses: [{ resource: 'glass', max: { kind: 'fixed' }, recharge: 'long-rest' }] }),
    '/data/uses/0/max',
  ],
  [
    'uses of a resource that is no key',
    entry('feature', { uses: [{ resource: 'glass-uses', max: { kind: 'fixed', amount: 1 }, recharge: 'long-rest' }] }),
    '/data/uses/0/resource',
  ],
  [
    'an action with a resource of more than 64 characters',
    entry('feature', { actions: [{ id: 'use', text: { en: 'x' }, resource: 'g'.repeat(65) }] }),
    '/data/actions/0/resource',
  ],
  [
    'a choice rule that the plugin does not know',
    entry('feature', { choiceRules: [{ choice: 'a', needsMoonlight: true }] }),
    '/data/choiceRules/0',
  ],
  [
    'an unknown ability of a class',
    entry('class', { ...classData, primaryAbilities: ['luck'] }),
    '/data/primaryAbilities/0',
  ],
  [
    'prerequisites of a second class that are a text',
    entry('class', { ...classData, multiclass: { prerequisites: 'str' } }),
    '/data/multiclass/prerequisites',
  ],
  ['armor without a base armor class', entry('armor', { category: 'light' }), '/data'],
  ['a shield without its bonus', entry('armor', { category: 'shield' }), '/data'],
  ['an unknown armor category', entry('armor', { category: 'huge', baseArmorClass: 11 }), '/data/category'],
  ['a range without a long range', entry('weapon', { range: { normal: 20 } }), '/data/range'],
  ['weapon properties that are no list', entry('weapon', { properties: 'light' }), '/data/properties'],
  ['a magic weapon that names its base by slug', entry('magic-item', { baseWeapon: 'glass', baseCategory: 'simple' }), '/data/baseWeapon'],
  ['a magic weapon without the category of its base', entry('magic-item', { baseWeapon: 'dnd-2024:weapon:glass' }), '/data'],
  ['magic armor without an armor class', entry('magic-item', { baseArmor: 'dnd-2024:armor:glass', baseCategory: 'light' }), '/data'],
  ['a magic shield without its bonus', entry('magic-item', { baseArmor: 'dnd-2024:armor:glass', baseCategory: 'shield' }), '/data'],
  ['magic ammunition that names its base by slug', entry('magic-item', { baseAmmunition: 'glass' }), '/data/baseAmmunition'],
  [
    'magic ammunition with a bonus that is a text',
    entry('magic-item', { baseAmmunition: 'dnd-2024:item:glass', bonus: '1' }),
    '/data/bonus',
  ],
  ['properties of a magic item that are no list', entry('magic-item', { properties: 'light' }), '/data/properties'],
  ['a price that is a text', entry('item', { cost: '1 GP' }), '/data/cost'],
  ['an unsold price that is a text', entry('item', { unsoldPrice: '1 GP' }), '/data/unsoldPrice'],
  ['an unsold price without a currency', entry('weapon', { unsoldPrice: { amount: 1 } }), '/data/unsoldPrice'],
  ['a price both sold and unsold', entry('item', { cost: glassPrice, unsoldPrice: glassPrice }), '/data'],
  [
    'an unsold price of an entry that is sold in bundles',
    entry('item', { bundles: [{ count: 5, weight: 1, cost: glassPrice }], unsoldPrice: glassPrice }),
    '/data',
  ],
  [
    'a vulnerability of an object that is no list',
    entry('hazard', { object: { vulnerabilities: 'fire' } }),
    '/data/object/vulnerabilities',
  ],
  ['an attunement that is a text', entry('magic-item', { attunement: 'yes' }), '/data/attunement'],
  ['a prerequisite of attunement that is a number', entry('magic-item', { attunementBy: 1 }), '/data/attunementBy'],
  [
    'a prerequisite of attunement that is not true',
    entry('magic-item', { attunementBy: { spellcaster: false } }),
    '/data/attunementBy/spellcaster',
  ],
  ['a prerequisite of attunement without a key', entry('magic-item', { attunementBy: {} }), '/data/attunementBy'],
  ['a weight that is a text', entry('item', { weight: '3 lb.' }), '/data/weight'],
  ['a weight of zero', entry('item', { weight: 0 }), '/data/weight'],
  ['a bundle without a weight', entry('item', { bundles: [{ count: 5, cost: glassPrice }] }), '/data/bundles/0'],
  ['a bundle of no pieces', entry('item', { bundles: [{ count: 0, weight: 1, cost: glassPrice }] }), '/data/bundles/0/count'],
  [
    'a bundle with a price without a currency',
    entry('item', { bundles: [{ count: 5, weight: 1, cost: { amount: 1 } }] }),
    '/data/bundles/0/cost',
  ],
  ['a weight that varies as a text', entry('item', { varies: 'yes' }), '/data/varies'],
  ['a damage to show that is a list', entry('weapon', { display: { damage: ['1d4'] } }), '/data/display/damage'],
  [
    'a second weapon of an unknown range',
    entry('species', { valueRules: [{ kind: 'second-weapon', range: 'near' }] }),
    '/data/valueRules/0/range',
  ],
  [
    'a second weapon without an empty list of properties',
    entry('species', { valueRules: [{ kind: 'second-weapon', without: [] }] }),
    '/data/valueRules/0/without',
  ],
  [
    'a carrying size without steps',
    entry('species', { valueRules: [{ kind: 'carrying-size' }] }),
    '/data/valueRules/0',
  ],
  [
    'a carrying size of no steps',
    entry('species', { valueRules: [{ kind: 'carrying-size', steps: 0 }] }),
    '/data/valueRules/0/steps',
  ],
  [
    'a bonus that is a text',
    entry('magic-item', { valueRules: [{ kind: 'bonus', targets: ['armorClass'], amount: '1' }] }),
    '/data/valueRules/0/amount',
  ],
  [
    'an ability increase without a highest score',
    entry('magic-item', { valueRules: [{ kind: 'ability-increase', ability: 'con', amount: 2 }] }),
    '/data/valueRules/0',
  ],
  [
    'a higher minimum of an item named by its slug',
    entry('magic-item', { valueRules: [{ kind: 'raise-minimum', items: ['glass'], amount: 4, max: 30 }] }),
    '/data/valueRules/0/items/0',
  ],
  [
    'a rule for no weapon',
    entry('magic-item', { valueRules: [{ kind: 'weapon', weapons: [], damage: 2 }] }),
    '/data/valueRules/0/weapons',
  ],
  [
    'an Unarmed Strike with dice that are a number',
    entry('magic-item', { valueRules: [{ kind: 'unarmed', dice: 8, damageType: 'slashing' }] }),
    '/data/valueRules/0/dice',
  ],
  ['properties to show that are a list', entry('weapon', { display: { properties: ['light'] } }), '/data/display/properties'],
  ['a rarity to show that is not true', entry('magic-item', { display: { rarities: { rare: 1 } } }), '/data/display/rarities/rare'],
  ['a spell level above 9', entry('spell', { level: 10 }), '/data/level'],
  ['a component that is a text', entry('spell', { components: { verbal: 'yes' } }), '/data/components/verbal'],
  ['a monster without XP and challenge rating', entry('monster', { ac: 12 }), '/data'],
  ['an unknown challenge rating', entry('monster', { cr: '1/3', xp: 50 }), '/data/cr'],
  ['an unknown number as challenge rating', entry('monster', { cr: 31 }), '/data/cr'],
  ['a speed in words per name', entry('monster', { xp: 10, speed: { walk: '30 ft.' } }), '/data/speed/walk'],
  ['choices of a monster that are no list', entry('monster', { cr: 1, choices: glassColor }), '/data/choices'],
  ['an unknown kind of a monster choice', monsterChoice({ ...glassColor, kind: 'glass' }), '/data/choices/0/kind'],
  ['a monster choice without a kind', monsterChoice({ id: 'color' }), '/data/choices/0'],
  ['a monster choice with an id that is no slug', monsterChoice({ ...glassColor, id: 'Color' }), '/data/choices/0/id'],
  ['a monster choice with the id of the sizes', monsterChoice({ ...glassColor, id: 'size' }), '/data/choices/0/id'],
  ['other languages without a count', monsterChoice({ id: 'languages', kind: 'languages' }), '/data/choices/0'],
  [
    'more other languages than there are words for',
    monsterChoice({ id: 'languages', kind: 'languages', count: 6 }),
    '/data/choices/0/count',
  ],
  [
    'two choices of other languages',
    entry('monster', {
      cr: 1,
      choices: ['a', 'b'].map((id) => ({ id, kind: 'languages', count: 1 })),
    }),
    '/data/choices',
  ],
  ['a misspelled field of a monster choice', monsterChoice({ ...glassCraft, advantages: true }), '/data/choices/0'],
  ['an advantage that is a text', monsterChoice({ ...glassCraft, advantage: 'yes' }), '/data/choices/0/advantage'],
  ['options of a skill choice', monsterChoice({ ...glassCraft, options: glassColor.options }), '/data/choices/0'],
  ['a text choice without options', monsterChoice({ ...glassColor, options: [] }), '/data/choices/0/options'],
  [
    'an option of a monster choice without a label',
    monsterChoice({ ...glassColor, options: [{ id: 'red' }] }),
    '/data/choices/0/options/0',
  ],
  ['a monster choice without phrases', monsterChoice({ ...glassColor, replaces: [] }), '/data/choices/0/replaces'],
  [
    'a phrase without its replacement',
    monsterChoice({ ...glassColor, replaces: [{ text: { en: 'some glass' } }] }),
    '/data/choices/0/replaces/0',
  ],
  [
    'an empty phrase of a monster choice',
    monsterChoice({ ...glassColor, replaces: [{ text: { en: ' ' }, with: { en: 'x' } }] }),
    '/data/choices/0/replaces/0/text/en',
  ],
  ['a feat category without a name', entry('feat', { category: 'glass' }), '/data/category'],
  [
    'a linked choice without its source',
    entry('species', { linkedChoices: [{ choice: 'a' }] }),
    '/data/linkedChoices/0',
  ],
  [
    'a breath weapon without its choice',
    entry('species', { breathWeapon: {} }),
    '/data/breathWeapon',
  ],
  [
    'a language sentence without English',
    entry('language', { spokenBy: { de: 'Glas' } }),
    '/data/spokenBy',
  ],
  [
    'a language sentence that is no localized text',
    entry('language', { spokenBy: 'Glass' }),
    '/data/spokenBy',
  ],
  [
    'a choice rule without a choice',
    entry('feature', { choiceRules: [{ fromRole: 'spellbook' }] }),
    '/data/choiceRules/0',
  ],
  [
    'a choice rule with an unknown roll type',
    entry('feature', { choiceRules: [{ choice: 'a', requiresRoll: 'hit' }] }),
    '/data/choiceRules/0/requiresRoll',
  ],
  [
    'a condition of a choice without a minimum',
    entry('feature', { choiceRules: [{ choice: 'a', onlyIf: { value: 'level' } }] }),
    '/data/choiceRules/0/onlyIf',
  ],
  [
    'a number of new picks of none',
    entry('feature', { choiceRules: [{ choice: 'a', change: 'long-rest', changeCount: 0 }] }),
    '/data/choiceRules/0/changeCount',
  ],
  [
    'a change of a list without the list',
    entry('feature', { listChanges: [{ change: 'long-rest' }] }),
    '/data/listChanges/0',
  ],
  [
    'a change of a list at an unknown rest',
    entry('feature', { listChanges: [{ list: 'a', change: 'nap' }] }),
    '/data/listChanges/0/change',
  ],
  [
    'a number of new picks of a list of none',
    entry('feature', { listChanges: [{ list: 'a', change: 'long-rest', changeCount: 0 }] }),
    '/data/listChanges/0/changeCount',
  ],
  [
    'a limit of a list without the list',
    entry('feature', { listLimits: [{ byLevel: {} }] }),
    '/data/listLimits/0',
  ],
  [
    'a limit of a list without the levels',
    entry('feature', { listLimits: [{ list: 'a' }] }),
    '/data/listLimits/0',
  ],
  [
    'a limit of a list with an unknown rating',
    entry('feature', { listLimits: [{ list: 'a', byLevel: { '2': { maxChallengeRating: 2 } } }] }),
    '/data/listLimits/0/byLevel/2/maxChallengeRating',
  ],
  [
    'an unknown limit of a list',
    entry('feature', { listLimits: [{ list: 'a', byLevel: { '2': { maxWingspan: 1 } } }] }),
    '/data/listLimits/0/byLevel/2',
  ],
  [
    'a first pick that is no id',
    entry('feature', { choiceRules: [{ choice: 'a', initial: 1 }] }),
    '/data/choiceRules/0/initial',
  ],
  [
    'a feature of an action that is no id',
    entry('species', { actions: [{ id: 'use', text: { en: 'x' }, feature: 1 }] }),
    '/data/actions/0/feature',
  ],
  [
    'a partial recovery without its amount',
    entry('feature', { recovers: [{ resource: 'glass', rest: 'short-rest' }] }),
    '/data/recovers/0',
  ],
  [
    'a partial recovery after an unknown rest',
    entry('feature', { recovers: [{ resource: 'glass', rest: 'nap', amount: 1 }] }),
    '/data/recovers/0/rest',
  ],
  ['an unknown kind of armor rule', armorRule({ kind: 'speed', while: {} }), '/data/armorRules/0/kind'],
  [
    'an armor rule with an unknown condition',
    armorRule({ kind: 'feature', while: { helmet: true } }),
    '/data/armorRules/0/while',
  ],
  [
    'a weapon condition that is not known',
    armorRule({ kind: 'feature', while: { weapons: 'some' } }),
    '/data/armorRules/0/while/weapons',
  ],
  [
    'no weapon that is allowed',
    armorRule({ kind: 'feature', while: { weapons: { only: [] } } }),
    '/data/armorRules/0/while/weapons/only',
  ],
  ['no alternative', armorRule({ kind: 'feature', while: { anyOf: [] } }), '/data/armorRules/0/while/anyOf'],
  [
    'alternatives within alternatives',
    armorRule({ kind: 'feature', while: { anyOf: [{ anyOf: [{ shield: true }] }] } }),
    '/data/armorRules/0/while/anyOf/0',
  ],
  [
    'an armor rule of half an option',
    armorRule({ kind: 'feature', while: {}, option: { choice: 'glass' } }),
    '/data/armorRules/0/option',
  ],
  [
    'a die of one side in a weapon style',
    armorRule({ kind: 'weapon-style', weapons: [], ability: 'dex', die: 1, while: {} }),
    '/data/armorRules/0/die',
  ],
  ['an Unarmed Strike rule that changes nothing', armorRule({ kind: 'unarmed-strike', while: {} }), '/data/armorRules/0'],
  [
    'an Unarmed Strike die without its ability',
    armorRule({ kind: 'unarmed-strike', damage: { die: 6 }, while: {} }),
    '/data/armorRules/0/damage',
  ],
  [
    'a limit of Dexterity that raises nothing',
    armorRule({ kind: 'max-dexterity', max: 2, while: {} }),
    '/data/armorRules/0/max',
  ],
  [
    'a bonus on an ability',
    armorRule({ kind: 'bonus', target: 'str', amount: 1, while: {} }),
    '/data/armorRules/0/target',
  ],
  ['an unknown kind of condition rule', entry('rule', { conditionRules: [{ kind: 'aura' }] }), '/data/conditionRules/0/kind'],
  [
    'included conditions without any',
    entry('rule', { conditionRules: [{ kind: 'includes', conditions: [] }] }),
    '/data/conditionRules/0/conditions',
  ],
  [
    'a penalty on D20 Tests without its amount',
    entry('rule', { conditionRules: [{ kind: 'd20-tests' }] }),
    '/data/conditionRules/0',
  ],
  [
    'a slowing by nothing',
    entry('rule', { conditionRules: [{ kind: 'speed', perLevel: 0 }] }),
    '/data/conditionRules/0/perLevel',
  ],
  [
    'a disadvantage on an ability',
    entry('rule', { conditionRules: [{ kind: 'disadvantage', targets: ['str'] }] }),
    '/data/conditionRules/0/targets/0',
  ],
  [
    'an automatic failure without rolls',
    entry('rule', { conditionRules: [{ kind: 'automatic-failure' }] }),
    '/data/conditionRules/0',
  ],
  ['an unknown kind of value rule', entry('feature', { valueRules: [{ kind: 'aura' }] }), '/data/valueRules/0/kind'],
  [
    'a value rule on an ability',
    entry('feature', { valueRules: [{ kind: 'bonus', targets: ['str'], amount: { value: 'level' } }] }),
    '/data/valueRules/0/targets/0',
  ],
  [
    'a value rule without the value of its amount',
    entry('feature', { valueRules: [{ kind: 'bonus', targets: ['skill.arcana'], amount: { min: 1 } }] }),
    '/data/valueRules/0/amount',
  ],
  [
    'spells of a value rule without tags',
    entry('feature', {
      valueRules: [{ kind: 'spell-damage', spells: { by: 'tags' }, amount: { value: 'wisModifier' } }],
    }),
    '/data/valueRules/0/spells',
  ],
  [
    'the Speed as a speed of a value rule',
    entry('feature', { valueRules: [{ kind: 'speed', movements: ['walk'] }] }),
    '/data/valueRules/0/movements/0',
  ],
  [
    'spells by roll without the roll',
    entry('feature', { valueRules: [{ kind: 'spell-range', spells: { by: 'roll' }, feet: { kind: 'fixed', amount: 5 } }] }),
    '/data/valueRules/0/spells',
  ],
  [
    'a spell range without its feet',
    entry('feature', { valueRules: [{ kind: 'spell-range', spells: { by: 'roll', roll: 'attack' } }] }),
    '/data/valueRules/0',
  ],
  [
    'a reach of unknown attacks',
    entry('feature', { valueRules: [{ kind: 'reach', attacks: { by: 'spells' }, feet: { kind: 'fixed', amount: 5 } }] }),
    '/data/valueRules/0/attacks/by',
  ],
  [
    'a reach on the turn of others',
    entry('feature', {
      valueRules: [
        { kind: 'reach', attacks: { by: 'unarmed' }, feet: { kind: 'fixed', amount: 5 }, during: 'other-turn' },
      ],
    }),
    '/data/valueRules/0/during',
  ],
  [
    'a part of an action that is no id',
    entry('feature', { actions: [{ id: 'use', text: { en: 'x' }, partOf: 1 }] }),
    '/data/actions/0/partOf',
  ],
  ['a feature for prerequisites that says yes', entry('feature', { prerequisiteOnly: 'yes' }), '/data/prerequisiteOnly'],
  ['a repeatable entry that says yes', entry('feat', { repeatable: 'yes' }), '/data/repeatable'],
  [
    'a cantrip scaling without levels',
    rollData({ scaling: { kind: 'cantrip', dice: '1d6' } }),
    '/rolls/0/damage/0/data/scaling',
  ],
  [
    'a scaling of the attacks without levels',
    rollData({ scaling: { kind: 'cantrip-attacks' } }),
    '/rolls/0/damage/0/data/scaling',
  ],
  [
    'a slot scaling without dice',
    rollData({ scaling: { kind: 'slot', baseLevel: 1 } }),
    '/rolls/0/damage/0/data/scaling',
  ],
  [
    'an unknown spellcasting ability of a feature',
    entry('feature', { spellcastingAbility: 'luck' }),
    '/data/spellcastingAbility',
  ],
  [
    'an unknown spellcasting ability of a subclass',
    entry('subclass', { spellcastingAbility: 'luck' }),
    '/data/spellcastingAbility',
  ],
  [
    'scaling dice with a bonus',
    rollData({ scaling: { kind: 'slot', dice: '1d6+1', baseLevel: 1 } }),
    '/rolls/0/damage/0/data/scaling/dice',
  ],
  ['an unknown modifier of a roll', rollData({ addModifier: 'wisdom' }), '/rolls/0/damage/0/data/addModifier'],
  ['a spell without data', entry('spell'), ''],
  ['a spell without its classes', entry('spell', { level: 1, school: 'glass' }), '/data'],
  ['a class of a spell that is no id', entry('spell', { ...spellData, classes: ['Glass Class'] }), '/data/classes/0'],
  ['a class of a spell twice', entry('spell', { ...spellData, classes: ['glass', 'glass'] }), '/data/classes'],
  ['a subclass without its class', entry('subclass', { spellcastingAbility: 'int' }), '/data'],
  ['a feat without its category', entry('feat', { repeatable: true }), '/data'],
  ['a background without its skills', entry('background', { feat: 'glass' }), '/data'],
  ['a feature with a level and no origin', entry('feature', { level: 3 }), '/data'],
  ['a feature of a subclass without its class', entry('feature', { subclass: 'glass', level: 3 }), '/data'],
  ['a feature of level 21', entry('feature', { class: 'glass', level: 21 }), '/data/level'],
  ['an id of another type as reference', entry('item', { base: 'dnd-2024:item' }), '/data/base'],
  [
    'a role that is no text',
    entry('feature', undefined, { grants: [{ type: 'entry', entry: 'dnd-2024:spell:x', as: 1 }] }),
    '/grants/0/as',
  ],
  [
    'a role of a nested choice that is no text',
    entry('feature', undefined, {
      progression: {
        steps: [{ choices: [{ options: [{ grants: [{ type: 'choice', choice: { grantAs: [] } }] }] }] }],
      },
    }),
    '/progression/steps/0/choices/0/options/0/grants/0/choice/grantAs',
  ],
];

const glassThreat = {
  threats: [{ severity: 'deadly', minLevel: 1, maxLevel: 4 }],
  trigger: { en: 'Glass breaks' },
  duration: { en: 'Until it is swept up' },
};
const glassSpell = 'dnd-2024:spell:glass';

invalid.push(
  ['a table without data', table(), ''],
  ['a table without a category', table({ magicItem: 'glass' }), '/data'],
  ['a category of a table that is no key', table({ category: 'Glass Things' }), '/data/category'],
  ['a magic item of a table that is no reference', table({ category: 'effect', magicItem: 'The Glass' }), '/data/magicItem'],
  ['a spell of a table that is no reference', table({ category: 'effect', spell: 'The Glass' }), '/data/spell'],
  ['a table that cannot be rolled', entry('table', { category: 'effect' }), ''],
  ['an unknown type of a poison', entry('item', { poisonType: 'glass' }), '/data/poisonType'],
  ['a duration of a condition without a length', entry('item', { conditionDuration: { unit: 'hour' } }), '/data/conditionDuration'],
  ['a trap without data', entry('trap'), ''],
  ['a trap without a trigger', entry('trap', { threats: glassThreat.threats, duration: glassThreat.duration }), '/data'],
  ['a trap without levels', entry('trap', { ...glassThreat, threats: [] }), '/data/threats'],
  ['an unknown severity of a hazard', entry('hazard', { severity: ['glass'] }), '/data/severity/0'],
  [
    'damage at higher levels that is no dice',
    entry('trap', { ...glassThreat, higherLevels: [{ minLevel: 5, maxLevel: 10, damage: [{ dice: 'x', damageType: 'cold' }] }] }),
    '/data/higherLevels/0/damage/0/dice',
  ],
  ['a DC at higher levels that is a text', entry('hazard', { higherLevels: [{ minLevel: 5, maxLevel: 10, difficulty: 'DC 15' }] }), '/data/higherLevels/0/difficulty'],
  ['hit points of a hazard that are dice', entry('hazard', { object: { hp: '4d8' } }), '/data/object/hp'],
  ['an environmental effect of a temperature without a limit', entry('environmental-effect', { temperature: {} }), '/data/temperature'],
  ['a contagion that no list of spells ends', entry('contagion', { endedBy: glassSpell }), '/data/endedBy'],
  ['a curse whose duration has an unknown unit', entry('curse', { duration: { amount: 1, unit: 'glass' } }), '/data/duration/unit'],
  ['a vehicle of an unknown kind', entry('vehicle', { kind: 'glass' }), '/data/kind'],
  ['siege equipment without a normal range', entry('siege-equipment', { range: { long: 5 } }), '/data/range'],
  ['a blessing with half a charge', entry('blessing', { charges: 0.5 }), '/data/charges'],
  ['an unknown way to count levels', entry('subclass', { class: 'glass', casterLevels: 'quarter' }), '/data/casterLevels'],
  ['a charm with one spell instead of a list', entry('charm', { spells: glassSpell }), '/data/spells'],
  ['bastion rules without data', entry('bastion-rules'), ''],
  ['bastion rules without kinds', entry('bastion-rules', { level: 2, turnDays: 3 }), '/data'],
  ['a turn of no days', bastionRules({ turnDays: 0 }), '/data/turnDays'],
  ['a kind without sizes', bastionRules({ kinds: [{ ...glassKind, sizes: [] }] }), '/data/kinds/0/sizes'],
  [
    'a count without its most',
    bastionRules({ kinds: [{ ...glassKind, counts: [{ level: 2 }] }] }),
    '/data/kinds/0/counts/0',
  ],
  ['a note of a bastion that is too long for the app', bastionRules({ note: { en: 'x'.repeat(1001) } }), '/data/note/en'],
  ['an empty name of an order', bastionRules({ orders: [{ id: 'blow', name: { en: '' } }] }), '/data/orders/0/name/en'],
  ['a yield that is no entry id', glassYield({ entry: 'dnd-2024:item:-glass' }), '/data/orders/0/yields/0/entry'],
  ['an order without a name', bastionRules({ orders: [{ id: 'blow' }] }), '/data/orders/0'],
  ['a yield of nothing', glassYield({}), '/data/orders/0/yields/0'],
  ['money without a coin', glassYield({ money: '1d4' }), '/data/orders/0/yields/0'],
  ['money that is a sum of dice', glassYield({ money: '1d4+1d6', currency: 'gp' }), '/data/orders/0/yields/0/money'],
  [
    'a price in another coin',
    entry('bastion-facility', { cost: { amount: 1, currency: 'glass' } }),
    '/data/cost/currency',
  ],
  ['a size of a facility without an id', entry('bastion-facility', { sizes: [{ days: 1 }] }), '/data/sizes/0'],
  ['an order of a facility without an id', entry('bastion-facility', { orders: [{ days: 1 }] }), '/data/orders/0'],
  ['a bastion facility above level 20', entry('bastion-facility', { level: 21 }), '/data/level'],
);

const valid: [name: string, entry: Entry][] = [
  [
    'a companion with numbers that follow from the character',
    glassAction({
      companion: {
        statblock: 'dnd-2024:monster:glass',
        armorClass: { kind: 'value', value: 'intModifier', plus: 12 },
        hitPoints: { kind: 'value', value: 'level', times: 4, plus: 6 },
        proficiencyBonus: true,
      },
    }),
  ],
  ['creators that no character is', entry('item', { craftedBy: { creatures: { en: 'glass' }, ids: [] } })],
  ['creators by their species', entry('magic-item', { craftedBy: { creatures: { en: 'glass' }, ids: ['dnd-2024:species:glass'] } })],
  ['magic ammunition without a bonus', entry('magic-item', { baseAmmunition: 'dnd-2024:item:glass' })],
  ['a table of an item', table({ category: 'treasure', magicItem: 'dnd-2024:magic-item:glass' })],
  ['a table of a spell with a category of its own', table({ category: 'glass-things', spell: 'glass' })],
  [
    'every kind of roll of an action',
    glassAction({
      rolls: ['attack'],
      damage: { ...glassDie, bonus: { kind: 'value', value: 'wisModifier' }, scaling: { kind: 'slot-levels', dice: '1d6', levels: [5, 7] } },
      save: { abilities: ['str', 'dex'], dc: ['wis', 'cha'], onSuccess: 'half' },
      withWeapon: { ...glassWeapon, ability: 'spellcasting', orOwnAbility: true, proficiency: 'given', damage: glassDie, orTypes: ['fire'] },
    }),
  ],
  ['dice that grow at slot levels', rollData({ scaling: { kind: 'slot-levels', dice: '1d6', levels: [5, 7] } })],
  [
    'the rules for saves, weapons, sums, and abilities of spells',
    entry('feat', {
      category: 'general',
      spellcastingAbilityChoice: 'ability-score',
      valueRules: [
        { kind: 'save-advantage', on: ['death', 'concentration', 'spells', 'magic', 'poisoned'] },
        {
          kind: 'weapon',
          weapons: ['dnd-2024:weapon:glass', { category: 'simple', range: 'ranged', property: 'light' }],
          attack: 2,
          alone: true,
        },
      ],
      uses: [
        {
          resource: 'glass',
          max: { kind: 'sum', of: [{ kind: 'fixed', amount: 1 }, { kind: 'value', value: 'level' }] },
          recharge: 'long-rest',
        },
      ],
    }),
  ],
  [
    'the rules of magic items',
    entry('magic-item', {
      valueRules: [
        { kind: 'proficiency', entries: ['dnd-2024:tool:glass'], attunedWith: ['dnd-2024:magic-item:glass'] },
        { kind: 'language', entries: ['dnd-2024:language:glass'] },
        glassSpells,
        { ...glassSpells, amount: { value: 'proficiencyBonus' } },
        { kind: 'initiative-die', dice: '1d4' },
        { kind: 'other-weapons' },
        { kind: 'grants', targets: ['resistance.poison'], attunedWith: ['dnd-2024:magic-item:glass'] },
      ],
    }),
  ],
  ['a species with a spellcasting ability', entry('species', { spellcastingAbility: 'cha' })],
  [
    'a second weapon of every kind and one of a range without properties',
    entry('species', {
      valueRules: [{ kind: 'second-weapon' }, { kind: 'second-weapon', range: 'melee', without: ['two-handed'] }],
    }),
  ],
  [
    'every condition of an armor rule',
    armorRule({
      kind: 'feature',
      option: { choice: 'glass', option: 'pane' },
      while: {
        armor: ['none'],
        shield: false,
        weapons: { only: [{ category: 'simple', range: 'melee', property: 'light' }] },
        anyOf: [{ weapons: 'any' }, { weapons: 'none' }, { shield: true, armor: ['light'] }],
      },
    }),
  ],
  ['an Unarmed Strike rule', armorRule({ kind: 'unarmed-strike', attack: 'dex', damage: { die: 6, ability: 'str' }, while: {} })],
  ['a limit of Dexterity', armorRule({ kind: 'max-dexterity', max: 3, while: {} })],
  [
    'a weapon style with a fixed die',
    armorRule({ kind: 'weapon-style', weapons: [], ability: 'dex', die: 8, while: {} }),
  ],
  [
    'a hazard with levels and its own area',
    entry('hazard', {
      severity: ['nuisance'],
      levels: ['1-4'],
      area: { shape: 'cube', size: 5 },
      conditions: ['dnd-2024:rule:glass'],
      conditionDuration: { dice: '1d4', unit: 'round' },
    }),
  ],
  [
    'a hazard that changes with the level',
    entry('hazard', {
      threats: [{ severity: 'nuisance', minLevel: 1, maxLevel: 4 }],
      depth: 10,
      object: { ac: 11, hp: 5, damageThreshold: 2 },
      higherLevels: [
        { minLevel: 5, maxLevel: 20, difficulty: 15, damage: [{ dice: '2d6', damageType: 'cold' }], depth: 20, area: { shape: 'line', size: 30 } },
      ],
    }),
  ],
  [
    'siege equipment',
    entry('siege-equipment', {
      size: 'large',
      ac: 5,
      hp: 5,
      immunities: ['glass'],
      cost: glassPrice,
      range: { normal: 5, long: 10 },
      actions: [{ id: 'aim', text: { en: 'x' } }],
    }),
  ],
  ['a blessing with a use that comes back', entry('blessing', { spells: [glassSpell], uses: [{ resource: 'glass', max: { kind: 'fixed', amount: 1 }, recharge: 'long-rest' }] })],
  ['a charm with charges', entry('charm', { charges: 1, duration: { amount: 1, unit: 'day' }, spells: [glassSpell] })],
  [
    'a bastion facility',
    entry('bastion-facility', {
      level: 5,
      kind: 'glass',
      cost: glassPrice,
      buildDays: 5,
      squares: 5,
      hirelings: 1,
      activities: ['glazing'],
    }),
  ],
  [
    'bastion rules with everything',
    bastionRules({
      note: { en: 'x' },
      kinds: [
        {
          ...glassKind,
          counts: [{ level: 2, max: 0 }],
          copies: 2,
          sizes: [{ ...glassSize, squares: 2, cost: glassPrice, days: 0, enlarge: { cost: glassPrice, days: 1 } }],
        },
      ],
      orders: [
        {
          id: 'blow',
          name: { en: 'Blow' },
          description: { en: 'x' },
          level: 2,
          days: 1,
          cost: glassPrice,
          yields: [
            { text: { en: 'x' } },
            { entry: 'dnd-2024:item:glass', count: '2d4' },
            { money: 3, times: 2, currency: 'sp' },
          ],
        },
      ],
      events: ['dnd-2024:table:glass'],
    }),
  ],
  [
    'a bastion facility with its own terms',
    entry('bastion-facility', {
      kind: 'glass',
      copies: 2,
      sizes: [{ id: 'pane', cost: glassPrice, days: 1, enlarge: {} }],
      orders: [{ id: 'etch', activity: 'blow', sizes: ['pane'] }],
      prerequisiteNote: { en: 'x' },
    }),
  ],
  ['a scaling of the attacks', rollData({ scaling: { kind: 'cantrip-attacks', levels: [5, 11, 17] } })],
  ['levels of a class that count for spell slots', entry('class', { ...classData, casterLevels: 'half' })],
  ['levels of a subclass that count for spell slots', entry('subclass', { class: 'glass', casterLevels: 'third' })],
  ['a spellcasting ability of a subclass', entry('subclass', { class: 'glass', spellcastingAbility: 'int' })],
  [
    'what a subclass and its feature belong to',
    entry('feature', { class: 'dnd-2024:class:glass', subclass: 'glass', level: 3 }),
  ],
  ['an option of a subclass without a level', entry('feature', { subclass: 'glass', class: 'glass' })],
  ['a background whose feat is chosen', entry('background', { skills: ['glass'] })],
  ['a background with its relationships', entry('background', { ...backgroundData, tools: [] })],
  ['a spell that no class has', entry('spell', spellData)],
  [
    'a change of a list that a feature allows',
    entry('feature', { listChanges: [{ list: 'glassmage-prepared-spells', change: 'short-rest', changeCount: 1 }] }),
  ],
  [
    'a limit of a list that a subclass replaces',
    entry('subclass', {
      class: 'glass',
      listLimits: [{ list: 'glass-forms', byLevel: { '5': { maxChallengeRating: '1/2', flySpeed: true } } }],
    }),
  ],
  ['a prerequisite of attunement as a text', entry('magic-item', { attunement: true, attunementBy: 'a glazier' })],
  [
    'a prerequisite of attunement as keys',
    entry('magic-item', { attunement: true, attunementBy: { spellcaster: true, 'dnd-2024:class:glazier': true } }),
  ],
  ['a property and a mastery to show as texts', entry('weapon', { display: { properties: 'Glass', mastery: 'Glaze' } })],
  ['rarities to show as flags', entry('magic-item', { display: { rarities: { rare: true } } })],
  [
    'a longer reach and a part of an action',
    entry('feature', {
      valueRules: [
        {
          kind: 'reach',
          attacks: { by: 'weapons', properties: ['heavy'] },
          feet: { kind: 'fixed', amount: 5 },
          during: 'own-turn',
          from: 3,
        },
      ],
      actions: [{ id: 'use', text: { en: 'x' }, partOf: 'other' }],
    }),
  ],
  [
    'a limited change with a first pick',
    entry('species', {
      choiceRules: [{ choice: 'a', change: 'long-rest', changeCount: 1, initial: 'dnd-2024:spell:glass' }],
    }),
  ],
  [
    'an action at a trait and a partial recovery',
    entry('species', {
      actions: [{ id: 'use', text: { en: 'x' }, feature: 'dnd-2024:feature:glass-trait' }],
      recovers: [{ resource: 'glass', rest: 'short-rest', amount: 1 }],
    }),
  ],
  ['uses with a rule for refilling by hand', glassUses({ regains: { en: 'Regains 1d4 charges at dawn.' } })],
  ['an action that spends charges', glassAction({ resource: 'charges.glass', charges: { min: 1, max: 3 } })],
  ['a trait of a species', entry('feature', { species: 'glass', level: 5 })],
  ['fields the plugin does not read', entry('class', { ...classData, glass: { any: 1 }, multiclass: { glass: 1 } })],
  ['an unknown role', entry('feature', undefined, { choices: [{ id: 'a', type: 'pick', grantAs: 'glass' }] })],
  ['an unknown type', entry('glass', { hitDie: 'none' })],
  ['a breath weapon of a species', entry('species', { breathWeapon: { choice: 'a' } })],
  ['a language sentence', entry('language', { spokenBy: { en: 'Glass', de: 'Glas' } })],
  ['a shield without a base armor class', entry('armor', { category: 'shield', armorClassBonus: 2 })],
  ['a challenge rating as text', entry('monster', { cr: '1/8' })],
  [
    'every kind of monster choice',
    entry('monster', {
      cr: 1,
      choices: [{ id: 'languages', kind: 'languages', count: 5 }, { ...glassCraft, advantage: true }, glassColor],
    }),
  ],
  ['XP without a challenge rating', entry('monster', { xp: 10, size: 'Medium', speed: '30 ft.' })],
];

describe('the schema of the data of entries', () => {
  it('accepts every entry of the SRD pack', () => {
    const { entries } = read<ContentPack>('dist/compendium/dnd-2024-srd/pack.json');

    expect(entries.filter(({ unlisted }) => !unlisted)).toHaveLength(srdEntries.length);
    expect(failuresOf(entries)).toEqual([]);
  });

  it('accepts the actions and uses of action-rules.json', () => {
    const table = Object.entries(read<Record<string, Entry['data']>>('action-rules.json'));

    expect(table.length).toBeGreaterThan(0);
    expect(failuresOf(table.map(([id, data]) => ({ ...entry('feature', data), id })))).toEqual([]);
  });

  it.each(['classes', 'equipment', 'bastions', 'locks', 'companions'])('accepts every entry of the sample content pack of %s', (name) => {
    const { entries } = read<ContentPack>(`fixtures/content-packs/dnd-2024-${name}/pack.json`);

    expect(failuresOf(entries)).toEqual([]);
  });

  it.each(invalid)('rejects %s', (_, wrong, path) => {
    expect(errorsOf(wrong).map((error) => error.split(' ')[0])).toContain(path);
  });

  it.each(valid)('accepts %s', (_, right) => {
    expect(errorsOf(right)).toEqual([]);
  });

  it('lists every role of the SRD', () => {
    const rolesOf = (value: unknown): unknown[] =>
      value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, child]) =>
            key === 'as' || key === 'grantAs' ? [child] : rolesOf(child),
          )
        : [];
    const listed = new Set(schema.$defs!.Role!.anyOf!.map((role) => role.const));

    expect([...new Set(rolesOf(srdEntries))].filter((role) => !listed.has(role))).toEqual([]);
  });
});

function packReads({ entryViews, facets, rarity, hazards }: PluginPack): RecordedRead[] {
  const at = (type: string, path: string): RecordedRead => ({ type, path: ['data', ...path.split('.')] });
  const views = Object.entries(entryViews ?? {}).flatMap(([type, { facts = [], badges = [], scores = [] }]) =>
    [
      ...facts.flatMap(({ path, detail, flags = [] }) => [path, detail, ...flags.map(({ key }) => `${path}.${key}`)]),
      ...badges.map(({ path }) => path),
      ...scores.flatMap(({ score, modifier, save }) => [score, modifier, save]),
    ]
      .filter((path) => path !== undefined)
      .map((path) => at(type, path)),
  );
  return [
    ...views,
    ...(facets ?? []).map(({ type, key }) => at(type, key)),
    ...(rarity ? [at('magic-item', rarity.key)] : []),
    ...(hazards?.hitPoints ? [at('siege-equipment', hazards.hitPoints)] : []),
  ];
}

const invented: Entry[] = [
  entry('magic-item', {
    actions: [{ id: 'use', text: { en: 'x' }, resource: 'charges.glass', charges: { min: 1, max: 2 } }],
    uses: [{ resource: 'charges.glass', max: { kind: 'fixed', amount: 7 }, regains: { en: 'x' } }],
  }),
  entry(
    'feature',
    {
      actions: [
        {
          id: 'use',
          text: { en: 'x' },
          rolls: ['edge'],
          damage: { ...glassDie, typeOfChoice: 'edge', bonus: { kind: 'fixed', amount: 1 }, scaling: { kind: 'slot-levels', dice: '1d6', levels: [5] } },
          save: { abilities: ['con'], dc: 'spellcasting', onSuccess: 'half' },
          withWeapon: {
            weapons: [{ category: 'martial', range: 'melee', property: 'light' }],
            ability: 'spellcasting',
            orOwnAbility: true,
            proficiency: 'needed',
            damage: { ...glassDie, typeOfChoice: 'edge', types: ['fire'] },
            orTypes: ['cold'],
          },
        },
      ],
    },
    { id: 'dnd-2024:feature:glass-edge', rolls: [{ id: 'edge', type: 'attack', stat: 'spellcasting' }] },
  ),
  entry(
    'feature',
    {
      valueRules: [
        {
          kind: 'reach',
          attacks: { by: 'weapons', properties: ['light'] },
          feet: { kind: 'fixed', amount: 5 },
          during: 'own-turn',
          from: 1,
        },
      ],
    },
    { id: 'dnd-2024:feature:glass-reach' },
  ),
  entry(
    'feature',
    {
      valueRules: [
        glassSpells,
        { kind: 'proficiency', entries: ['dnd-2024:tool:drum'] },
        { kind: 'initiative-die', dice: '1d4' },
        { kind: 'grants', targets: ['resistance.poison'], attunedWith: ['dnd-2024:magic-item:glass-blade'] },
      ],
    },
    { id: 'dnd-2024:feature:glass-lending' },
  ),
  entry('feature', {
    choiceRules: [
      {
        choice: 'blade',
        requiresRole: 'proficiency',
        ifAlready: 'other',
        onlyIf: {
          all: [{ any: [{ not: { has: 'dnd-2024:feat:alert' } }, { value: 'level', min: 1 }] }],
        },
      },
    ],
  }, {
    id: 'dnd-2024:feature:glass-blades',
    choices: [{ id: 'blade', type: 'pick', count: 1, from: { types: ['weapon'] }, grantAs: 'proficiency' }],
  }),
  entry(
    'monster',
    { cr: 2, abilities: { str: 12, dex: { score: 14 } }, saves: { str: 5 }, size: ['small', 'medium'] },
    { id: 'dnd-2024:monster:glass-golem' },
  ),
  entry(
    'magic-item',
    { category: 'simple', properties: ['light'] },
    {
      id: 'dnd-2024:magic-item:glass-blade',
      tags: ['melee'],
      rolls: [
        { id: 'attack', type: 'attack', stat: 'str', data: { weapon: 'dnd-2024:magic-item:glass-blade' } },
      ],
    },
  ),
  entry(
    'hazard',
    {
      levels: ['1-4'],
      area: { shape: 'cube', size: 5 },
      object: { ac: 11, hp: 5, damageThreshold: 2 },
      higherLevels: [{ minLevel: 5, maxLevel: 10, area: { shape: 'cube', size: 10 } }],
    },
    { id: 'dnd-2024:hazard:glass-rain' },
  ),
  entry('siege-equipment', { ac: 11, hp: 5, damageThreshold: 2 }, {
    id: 'dnd-2024:siege-equipment:glass-ram',
    description: { en: '**Crew:** Two' },
  }),
  entry(
    'bastion-rules',
    {
      level: 1,
      turnDays: 3,
      note: { en: 'x' },
      kinds: [
        {
          id: 'glass',
          name: { en: 'Glass' },
          counts: [{ level: 1, max: 2 }],
          copies: 2,
          sizes: [
            { ...glassSize, squares: 1, cost: glassPrice, days: 1 },
            { id: 'sheet', name: { en: 'Sheet' }, squares: 2, cost: glassPrice, days: 1, enlarge: { cost: glassPrice, days: 1 } },
          ],
        },
      ],
      orders: [
        {
          id: 'blow',
          name: { en: 'Blow' },
          description: { en: 'x' },
          level: 2,
          days: 1,
          cost: glassPrice,
          yields: [{ text: { en: 'x' } }],
        },
      ],
      events: ['dnd-2024:table:glass'],
    },
    { id: 'dnd-2024:bastion-rules:glass' },
  ),
  entry(
    'bastion-facility',
    {
      level: 1,
      kind: 'glass',
      squares: 2,
      cost: glassPrice,
      buildDays: 1,
      copies: 1,
      activities: ['blow', 'etch'],
      orders: [{ id: 'etch-fine', activity: 'etch', name: { en: 'Etch' } }, { id: 'sweep', sizes: ['pane'] }],
      prerequisiteNote: { en: 'x' },
    },
    { id: 'dnd-2024:bastion-facility:glass-works' },
  ),
  entry(
    'bastion-facility',
    { kind: 'glass', sizes: [{ id: 'pane' }, { id: 'sheet', cost: glassPrice, days: 1, enlarge: {} }] },
    { id: 'dnd-2024:bastion-facility:glass-loft' },
  ),
];

describe('the reads of the plugin', () => {
  let reads: RecordedRead[];

  beforeAll(() => {
    const recorded = recordReads([...packEntries, ...invented]);
    runPlugin(recorded.entries, ofType(packEntries, 'subclass'));
    reads = recorded.reads();
  }, 60_000);

  it('are recorded also in the branches that only some entries reach', () => {
    expect(reads.map(readName)).toEqual(
      expect.arrayContaining([
        'bastion-facility data.activities',
        'bastion-facility data.buildDays',
        'bastion-facility data.orders[].activity',
        'bastion-facility data.orders[].sizes',
        'bastion-facility data.prerequisiteNote.en',
        'bastion-facility data.sizes[].enlarge.days',
        'bastion-rules data.events',
        'bastion-rules data.kinds[].counts[].max',
        'bastion-rules data.kinds[].sizes[].enlarge.cost',
        'bastion-rules data.orders[].yields',
        'class data.multiclass.prerequisites.any',
        'feature data.choiceRules[].onlyIf.all[].any[].not.has',
        'feature data.actions[].damage.bonus.amount',
        'feature data.actions[].damage.scaling.levels',
        'feature data.actions[].rolls',
        'feature data.actions[].withWeapon.orTypes',
        'feature data.actions[].withWeapon.weapons[].property',
        'feature data.armorRules[].weapons[].property',
        'feature data.valueRules[].attacks.properties',
        'feature data.valueRules[].attunedWith',
        'feature data.valueRules[].dice',
        'feature data.valueRules[].during',
        'feature data.valueRules[].entries',
        'feature data.valueRules[].minRangeFeet',
        'feature data.valueRules[].spells.class',
        'hazard data.area.size',
        'hazard data.levels',
        'hazard data.object.damageThreshold',
        'magic-item data.category',
        'magic-item data.properties',
        'monster data.choices[].advantage',
        'monster data.choices[].count',
        'monster data.choices[].options[].label.en',
        'monster data.choices[].replaces[].with.en',
        'monster data.saves.str',
        'monster data.speed.*',
        'siege-equipment data.damageThreshold',
        'spell rolls[].damage[].data.scaling.baseLevel',
        'trap data.higherLevels[].damage[].dice',
        'trap data.threats[].severity',
        'weapon data.range.long',
      ]),
    );
  });

  it('are all described in the schema', () => {
    expect(undescribedReads(schema, reads)).toEqual([]);
  });

  it('are all described in the schema also for the paths in pack.json', () => {
    const paths = packReads(pack);

    expect(paths).not.toEqual([]);
    expect(undescribedReads(schema, paths)).toEqual([]);
  });

  it('report a field that the schema does not describe for the type', () => {
    const { entries, reads } = recordReads([
      entry('class', { glass: 1, xp: 1, speed: {} }),
      entry('language', { tableOrder: 1 }),
    ]);
    const data = entries[0]!.data as { glass?: number; xp?: number; speed: object };
    const language = entries[1]!.data as { tableOrder?: number };

    void [data.glass, data.xp, Object.keys(data.speed), language.tableOrder];

    expect(undescribedReads(schema, reads())).toEqual([
      'class data.glass',
      'class data.speed',
      'class data.speed.*',
      'class data.xp',
      'language data.tableOrder',
    ]);
  });
});

describe('the released schema', () => {
  const manifest = read<PluginManifest>('manifest.json');

  it('has the download address of the release asset of the version as id', () => {
    const { $id, ...rest } = releasedSchema(schema, manifest) as JsonSchema & { $id: string };

    expect($id).toBe(
      `https://github.com/lehmamic/lorewyrm.plugins.dnd2024/releases/download/dnd-2024@${manifest.version}/data.schema.json`,
    );
    expect(rest).toEqual(schema);
    const strict = new Ajv2020({ strictTypes: true, allowUnionTypes: true });
    expect(() => strict.compile(releasedSchema(schema, manifest))).not.toThrow();
  });

  it('is not part of the package', () => {
    const files = Object.entries(unzipSync(packageZip(join(root, 'dist'))));
    const schemas = files.filter(
      ([path, bytes]) => path.includes('schema.json') || strFromU8(bytes).includes(schema.$defs!.Role!.description!),
    );

    expect(files).not.toEqual([]);
    expect(schemas.map(([path]) => path)).toEqual([]);
  });
});
