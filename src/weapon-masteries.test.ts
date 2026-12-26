import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { weaponMasteries } from './option-texts';
import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { packEntries } from './test/pack';
import { masteryTexts } from './weapon-masteries';

const inUse = packEntries.filter(({ type }) => type === 'weapon');

function carrying(weapons: string[], mastered: string[], extra: Entry[] = []) {
  const character = fighter({
    choices: { 'dnd-2024:class:fighter#weapon-mastery-1': { entries: mastered } },
    entries: [{ id: 'dnd-2024:class:fighter' }, ...weapons.map((id) => ({ id, as: 'equipped' }))],
  });
  const host = testHost({ extra });
  const { actions, texts } = deriveStats(character, host);
  return { actions: actions!, text: texts!.weaponMasteries, rolls: describeRolls({ character }, host) };
}

const dagger = 'dnd-2024:weapon:dagger';
const greatsword = 'dnd-2024:weapon:greatsword';

describe('weapon masteries', () => {
  it('have a name and a text in both languages for every weapon of the SRD', () => {
    const used = new Set(inUse.map(({ data }) => (data as { mastery: string }).mastery));

    expect([...used].sort()).toEqual(Object.keys(masteryTexts).sort());
    expect(Object.keys(masteryTexts).sort()).toEqual(Object.keys(weaponMasteries).sort());
    for (const { en, de } of Object.values(masteryTexts)) {
      expect([en, de].every((text) => text!.length > 0 && text!.length <= 1000)).toBe(true);
    }
  });

  it.each(['en', 'de'] as const)('lead to an entry with a text in %s for every weapon of the SRD', (locale) => {
    const used = new Set(inUse.map(({ data }) => (data as { mastery: string }).mastery));
    const missing = [...used].filter((mastery) => {
      const entry = packEntries.find(({ id }) => id === `dnd-2024:rule:weapon-mastery-${mastery}`);
      return !entry?.name[locale] || !entry.description?.[locale];
    });

    expect(used.size).toBe(8);
    expect(missing).toEqual([]);
  });

  it('mark the action of a chosen weapon', () => {
    const { actions, rolls } = carrying([dagger], [dagger]);

    expect(actions[0]).toMatchObject({ id: 'dagger', marks: [{ entry: 'dnd-2024:rule:weapon-mastery-nick' }] });
    expect(actions[0]!.properties!.en).toBe('Finesse, Light, Thrown');
    expect(rolls.find(({ id }) => id === 'dagger-attack')!.notes).toContain('Nick');
  });

  it('are left out without the choice', () => {
    const { actions, text, rolls } = carrying([dagger], []);

    expect(actions[0]!.marks).toBeUndefined();
    expect(rolls.find(({ id }) => id === 'dagger-attack')!.notes).not.toContain('Nick');
    expect(text).toBeUndefined();
  });

  it('are listed for every chosen weapon, also one that is not carried', () => {
    const { text, actions } = carrying([dagger], [dagger, greatsword]);

    expect(actions.map(({ id }) => id)).not.toContain('greatsword');
    expect(text!.en).toBe(`Dagger (Nick): ${masteryTexts.nick!.en}\nGreatsword (Graze): ${masteryTexts.graze!.en}`);
    expect(text!.de).toContain('Dolch (Einkerben): ');
  });

  it('show the key and no text when a pack has one of its own', () => {
    const blade: Entry = {
      id: 'dnd-2024:weapon:glass-blade',
      type: 'weapon',
      name: { en: 'Glass Blade' },
      data: { category: 'simple', properties: [], mastery: 'glimmer' },
    };

    expect(carrying([], [blade.id], [blade]).text!.en).toBe('Glass Blade (glimmer)');
  });
});
