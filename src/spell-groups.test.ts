import { describe, expect, it } from 'vitest';

import type { CharacterDraft, DerivedStats } from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';

const id = (local: string) => `dnd-2024:${local}`;

function character(classId: string, level: number, spells: string[] = [], as = 'prepared'): CharacterDraft {
  return fighter({
    level,
    entries: [{ id: id(`class:${classId}`) }, ...spells.map((slug) => ({ id: id(`spell:${slug}`), as }))],
  });
}

function statsOf(draft: CharacterDraft): DerivedStats {
  return deriveStats(draft, testHost());
}

function groupsOf(draft: CharacterDraft) {
  return statsOf(draft)
    .groups!.filter((group) => group.id.startsWith('spell-level-'))
    .map(({ id: group, resources }) => [Number(group.replace('spell-level-', '')), resources ?? []]);
}

const slots = (level: number) => [level, [`spellSlots.level${level}`]];
const levels = (count: number) => Array.from({ length: count }, (_, index) => slots(index + 1));

describe('the groups of the spells', () => {
  it('are one per level with slots for a full caster, and one for the cantrips it has', () => {
    expect(groupsOf(character('wizard', 20, ['fire-bolt']))).toEqual([[0, []], ...levels(9)]);
  });

  it('stop at the highest slot of a half caster', () => {
    expect(groupsOf(character('paladin', 5))).toEqual(levels(2));
  });

  it.each([
    { level: 1, pact: 1 },
    { level: 9, pact: 5 },
  ])('hold the pact slots at level $pact for a Warlock of level $level', ({ level, pact }) => {
    expect(groupsOf(character('warlock', level))).toEqual([[pact, ['pactSlots']]]);
  });

  it('have a level of the Mystic Arcanum without a slot because of its spell', () => {
    expect(groupsOf(character('warlock', 11, ['eyebite'], 'arcanum'))).toEqual([
      [5, ['pactSlots']],
      [6, []],
    ]);
  });

  it('hold both kinds of slots of one level', () => {
    const draft = character('wizard', 2);
    draft.choices['level-up#class'] = { entries: [id('class:warlock')] };

    expect(groupsOf(draft)).toContainEqual([1, ['spellSlots.level1', 'pactSlots']]);
  });

  it('are none for a character without spells', () => {
    const stats = statsOf(character('fighter', 5));

    expect(stats.groups!.filter((group) => group.id.startsWith('spell-level-'))).toEqual([]);
  });

  it('leave out a level whose spells are only in the spellbook', () => {
    const draft = character('wizard', 1, ['fireball'], 'spellbook');
    const stats = statsOf(draft);

    expect(stats.groups!.map((group) => group.id)).not.toContain('spell-level-3');
    expect(stats.entries!.find((entry) => entry.id === id('spell:fireball'))).toMatchObject({ level: 3 });
  });

  it('are named in both languages and are the group of the spell', () => {
    const stats = statsOf(character('wizard', 1, ['fire-bolt', 'sleep']));

    expect(stats.groups!.slice(-2).map(({ label }) => label)).toEqual([
      { en: 'Cantrips', de: 'Zaubertricks' },
      { en: 'Level 1', de: '1. Grad' },
    ]);
    expect(stats.entries!.filter(({ group }) => group?.startsWith('spell-level-'))).toMatchObject([
      { id: id('spell:fire-bolt'), group: 'spell-level-0' },
      { id: id('spell:sleep'), group: 'spell-level-1' },
    ]);
  });
});
