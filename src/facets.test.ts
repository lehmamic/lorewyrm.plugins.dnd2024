import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { Entry, PluginPack } from '@lorewyrm/plugin-api';

import { withRelationData } from '../tools/compendium/relation-data';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown;
const pack = read('../pack.json') as PluginPack;
const entries = withRelationData(
  readdirSync(new URL('../srd/entries', import.meta.url))
    .sort()
    .flatMap((file) => read(`../srd/entries/${file}`) as Entry[]),
);

const labelsOf = (type: string, key: string) =>
  pack.facets!.find((facet) => facet.type === type && facet.key === key)!.values!;
const valuesOf = (type: string, key: string) => [
  ...new Set(
    entries
      .filter((entry) => entry.type === type && entry.data?.[key] !== undefined)
      .flatMap(({ data }) => [data![key]].flat())
      .map(String),
  ),
];

describe('the facets of the compendium', () => {
  it('are declared in the order in which the app shows the relationships', () => {
    expect(pack.facets!.map(({ type, key }) => `${type}.${key}`)).toEqual([
      'subclass.class',
      'subclass.alwaysPrepared',
      'feature.class',
      'feature.subclass',
      'feature.species',
      'feature.level',
      'spell.school',
      'spell.level',
      'spell.classes',
      'feat.category',
      'feat.prerequisites',
      'background.feat',
      'background.skills',
      'background.tools',
      'weapon.masteryRule',
      'weapon.ammunition',
      'weapon.properties',
      'item.base',
      'item.poisonType',
      'item.conditions',
      'magic-item.attunementClasses',
      'magic-item.base',
      'magic-item.baseWeapon',
      'magic-item.baseArmor',
      'magic-item.baseAmmunition',
      'magic-item.properties',
      'skill.ability',
      'tool.ability',
      'proficiency.ability',
      'rule.category',
      'monster.cr',
      'vehicle.kind',
      'trap.severity',
      'trap.levels',
      'trap.conditions',
      'hazard.severity',
      'hazard.levels',
      'hazard.conditions',
      'environmental-effect.conditions',
      'contagion.creatureTypes',
      'contagion.conditions',
      'contagion.endedBy',
      'curse.conditions',
      'curse.endedBy',
      'blessing.spells',
      'charm.spells',
      'bastion-facility.level',
      'bastion-facility.activities',
      'table.category',
      'table.magicItem',
      'table.spell',
    ]);
  });

  it.each([
    ['spell', 'level'],
    ['spell', 'school'],
    ['feat', 'category'],
    ['feat', 'prerequisites'],
    ['rule', 'category'],
    ['item', 'poisonType'],
    ['trap', 'severity'],
    ['contagion', 'creatureTypes'],
  ])('label exactly the values of the srd for %s.%s', (type, key) => {
    expect(valuesOf(type, key).sort()).toEqual(Object.keys(labelsOf(type, key)).sort());
  });

  it('label the levels of every trap', () => {
    expect(Object.keys(labelsOf('trap', 'levels'))).toEqual(expect.arrayContaining(valuesOf('trap', 'levels')));
  });

  it('label every category of the random tables, also one that the SRD does not use', () => {
    const labelled = Object.keys(labelsOf('table', 'category'));

    expect(labelled).toEqual(['treasure', 'creature', 'event', 'effect', 'place', 'property']);
    expect(labelled).toEqual(expect.arrayContaining(valuesOf('table', 'category')));
  });

  it('label the values of a hazard like those of a trap', () => {
    for (const key of ['severity', 'levels']) expect(labelsOf('hazard', key)).toEqual(labelsOf('trap', key));
  });

  it.each(['skill', 'tool', 'proficiency'])('label the six abilities for the ability of a %s', (type) => {
    const labelled = Object.keys(labelsOf(type, 'ability'));

    expect(labelled).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);
    expect(labelled).toEqual(expect.arrayContaining(valuesOf(type, 'ability')));
  });

  it('find a number as challenge rating in every monster that is worth XP and label exactly the fractions', () => {
    const isRated = (data: Entry['data']) => data?.['cr'] !== undefined || data?.['xp'] !== 0;
    const ratings = entries
      .filter(({ type, data }) => type === 'monster' && isRated(data))
      .map(({ data }) => String(data?.['cr']));

    expect(ratings.filter((rating) => !Number.isFinite(Number(rating)))).toEqual([]);
    expect([...new Set(ratings.filter((rating) => rating.includes('.')))].sort()).toEqual(
      Object.keys(labelsOf('monster', 'cr')).sort(),
    );
  });
});
