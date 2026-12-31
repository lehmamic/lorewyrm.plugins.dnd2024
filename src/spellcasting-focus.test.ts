import { describe, expect, it } from 'vitest';

import type { ActionMark, CharacterDraft, Entry, InventoryItem } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { armored, type Armored } from './test/armored';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const id = (local: string) => `dnd-2024:${local}`;
const rule = id('rule:spellcasting-focus');

const druidicStaff = 'item:druidic-focus-quarterstaff';
const arcaneStaff = 'item:arcane-focus-quarterstaff';

const reedCrown: Entry = {
  id: id('magic-item:reed-crown'),
  type: 'magic-item',
  name: { en: 'Reed Crown', de: 'Schilfkrone' },
  data: { category: 'wondrous-item', attunement: true, spellcastingFocus: ['arcane'] },
};

const reedCourt: Entry = {
  id: id('subclass:reed-court'),
  type: 'subclass',
  name: { en: 'Reed Court' },
  data: { class: 'fighter', spellcastingFocuses: ['arcane'] },
};
const reedLore: Entry = {
  id: id('feature:reed-lore'),
  type: 'feature',
  name: { en: 'Reed Lore' },
  data: { class: 'fighter', level: 1, spellcastingFocuses: ['arcane'] },
};

const host = testHost({ extra: [reedCrown, reedCourt, reedLore] });
const entryOf = (mark: ActionMark) => ('entry' in mark ? mark.entry : undefined);

type Carried = { item: string; equipped?: boolean; attuned?: boolean };

function rowsOf(items: readonly Carried[]): Record<string, InventoryItem> {
  return Object.fromEntries(
    items.map(({ item, equipped = false, attuned = false }, index) => [
      `row-${index}`,
      { entry: id(item), quantity: 1, equipped, ...(attuned ? { states: { attuned: true } } : {}) },
    ]),
  );
}

function sheet(as: Partial<Armored> & { classId: string }, items: readonly Carried[]) {
  return sheetFor(armored(as), items);
}

function sheetFor(draft: CharacterDraft, items: readonly Carried[]) {
  const character: CharacterDraft = { ...draft, play: { inventory: rowsOf(items) } };
  const stats = deriveStats(character, host);
  const rolls = describeRolls({ character }, host);
  const action = (slug: string) => stats.actions!.find((found) => found.id === slug);
  return {
    stats,
    focus: stats.texts!.spellcastingFocus,
    isRuleListed: stats.entries!.some((entry) => entry.id === rule),
    inactive: stats.texts!.inactiveItems,
    action,
    marks: (slug: string) => action(slug)?.marks?.map(entryOf) ?? [],
    attack: (slug: string) => {
      const { dice, damage } = rolls.find((roll) => roll.id === `${slug}-attack`)!;
      return [dice, ...damage!.map((part) => part.text)];
    },
    rollIds: rolls.map((roll) => roll.id),
  };
}

describe('a focus that is a Quarterstaff', () => {
  it('attacks like a Quarterstaff with one hand and two hands', () => {
    const druid = sheet({ classId: 'druid' }, [{ item: druidicStaff, equipped: true }]);
    const plain = sheet({ classId: 'druid' }, [{ item: 'weapon:quarterstaff', equipped: true }]);

    expect(druid.attack('druidic-focus-quarterstaff')).toEqual(plain.attack('quarterstaff'));
    expect(druid.attack('druidic-focus-quarterstaff')).toEqual(['1d20+4', '1d6+2 bludgeoning', '1d8+2 bludgeoning']);
    expect(druid.action('druidic-focus-quarterstaff')?.properties).toEqual(plain.action('quarterstaff')?.properties);
  });

  it('keeps the single row of a stored inventory, not equipped until the player equips it', () => {
    const stored = sheet({ classId: 'druid' }, [{ item: druidicStaff }]);

    expect(Object.values(stored.stats.inventory!)).toEqual([
      { entry: id(druidicStaff), quantity: 1, equipped: false },
    ]);
    expect(stored.action('druidic-focus-quarterstaff')).toBeUndefined();
  });

  it('has the mastery that was chosen for the Quarterstaff', () => {
    const draft = armored({ classId: 'fighter' });
    const mastered = { ...draft, entries: [...draft.entries, { id: id('weapon:quarterstaff'), as: 'mastery' }] };

    const fighter = sheetFor(mastered, [{ item: arcaneStaff, equipped: true }]);

    expect(fighter.marks('arcane-focus-quarterstaff')).toEqual([id('rule:weapon-mastery-topple')]);
  });

  it('keeps the ids of the rolls apart from those of other staffs', () => {
    const druid = sheet({ classId: 'druid' }, [
      { item: 'weapon:quarterstaff', equipped: true },
      { item: druidicStaff, equipped: true },
      { item: 'magic-item:quarterstaff-2', equipped: true },
    ]);

    expect(new Set(druid.rollIds).size).toBe(druid.rollIds.length);
    expect(druid.attack('quarterstaff-2')).toEqual(['1d20+6', '1d6+4 bludgeoning', '1d8+4 bludgeoning']);
  });
});

describe('the Spellcasting Focus on the sheet', () => {
  it.each([
    ['druid', druidicStaff, 'Druidic Focus (Quarterstaff): Spellcasting Focus for Druid', 'Druidischer Fokus (Kampfstab): Zauberfokus für Druide'],
    ['ranger', druidicStaff, 'Druidic Focus (Quarterstaff): Spellcasting Focus for Ranger', 'Druidischer Fokus (Kampfstab): Zauberfokus für Waldläufer'],
    ['wizard', arcaneStaff, 'Arcane Focus (Quarterstaff): Spellcasting Focus for Wizard', 'Arkaner Fokus (Kampfstab): Zauberfokus für Magier'],
    ['wizard', 'item:spellbook', 'Spellbook: Spellcasting Focus for Wizard', 'Zauberbuch: Zauberfokus für Magier'],
    ['bard', 'tool:lute', 'Lute: Spellcasting Focus for Bard', 'Laute: Zauberfokus für Barde'],
    ['paladin', 'item:holy-symbol-amulet', 'Holy Symbol (amulet): Spellcasting Focus for Paladin', 'Heiliges Symbol (Amulett): Zauberfokus für Paladin'],
  ])('tells a %s that %s serves as one, with a link to the rule', (classId, item, en, de) => {
    const found = sheet({ classId }, [{ item }]);

    expect(found.focus).toEqual({ en, de });
    expect(found.stats.entries).toContainEqual({ id: rule, roles: ['spellcasting-focus'] });
  });

  it.each([
    ['fighter', druidicStaff],
    ['fighter', arcaneStaff],
    ['druid', arcaneStaff],
    ['wizard', druidicStaff],
    ['wizard', 'weapon:quarterstaff'],
    ['wizard', 'magic-item:quarterstaff-2'],
    ['sorcerer', 'item:spellbook'],
  ])('shows a %s nothing for %s', (classId, item) => {
    const found = sheet({ classId }, [{ item, equipped: true }]);

    expect(found.focus).toBeUndefined();
    expect(found.isRuleListed).toBe(false);
    expect(found.stats.actions!.flatMap((action) => action.marks ?? []).map(entryOf)).not.toContain(rule);
  });

  it('names each class that an item serves', () => {
    const druidWizard = leveled([
      ['druid', 1],
      ['wizard', 1],
    ]);

    const found = sheetFor(druidWizard, [{ item: druidicStaff }, { item: arcaneStaff }]);

    expect(found.focus?.en).toBe(
      'Druidic Focus (Quarterstaff): Spellcasting Focus for Druid\nArcane Focus (Quarterstaff): Spellcasting Focus for Wizard',
    );
  });

  it.each(['subclass:reed-court', 'feature:reed-lore'])('names the class for the kinds of its %s', (brought) => {
    const fighter = sheet({ classId: 'fighter', level: 3, owned: [brought] }, [{ item: arcaneStaff }]);

    expect(fighter.focus?.en).toBe('Arcane Focus (Quarterstaff): Spellcasting Focus for Fighter');
  });

  it('marks the attack of a held focus', () => {
    const druid = sheet({ classId: 'druid' }, [{ item: druidicStaff, equipped: true }]);

    expect(druid.marks('druidic-focus-quarterstaff')).toContain(rule);
  });
});

describe('a feature that asks for a Quarterstaff', () => {
  it('counts a focus staff for Shillelagh', () => {
    const draft = armored({ classId: 'druid', owned: ['spell:shillelagh'] });

    const druid = sheetFor(draft, [{ item: druidicStaff, equipped: true }]);

    expect(druid.rollIds).toContain('shillelagh-druidic-focus-quarterstaff-attack');
  });

  it('gives a monk the Martial Arts die with a focus staff', () => {
    const monk = sheet({ classId: 'monk', level: 5 }, [{ item: arcaneStaff, equipped: true }]);

    expect(monk.attack('arcane-focus-quarterstaff')).toEqual(['1d20+6', '1d8+3 bludgeoning', '1d8+3 bludgeoning']);
  });
});

describe('a magic staff', () => {
  it('is an Arcane Focus and a Quarterstaff, also while it is not attuned', () => {
    const wizard = sheet({ classId: 'wizard' }, [{ item: 'magic-item:staff-of-fire', equipped: true }]);

    expect(wizard.focus?.de).toBe('Stab des Feuers: Zauberfokus für Magier');
    expect(wizard.attack('staff-of-fire')).toEqual(['1d20+4', '1d6+2 bludgeoning', '1d8+2 bludgeoning']);
    expect(wizard.marks('staff-of-fire')).toContain(rule);
    expect(wizard.inactive?.en).toBe('Staff of Fire (not attuned)');
  });

  it('keeps its own weapon bonus only while attuned', () => {
    const item = 'magic-item:staff-of-power';
    const open = sheet({ classId: 'wizard' }, [{ item, equipped: true }]);
    const attuned = sheet({ classId: 'wizard' }, [{ item, equipped: true, attuned: true }]);

    expect(open.attack('staff-of-power')[0]).toBe('1d20+4');
    expect(attuned.attack('staff-of-power')[0]).toBe('1d20+6');
    expect([open.focus, attuned.focus].map((text) => text?.en)).toEqual([
      'Staff of Power: Spellcasting Focus for Wizard',
      'Staff of Power: Spellcasting Focus for Wizard',
    ]);
  });
});

describe('a magic rod or wand', () => {
  it.each([
    ['rod-of-rulership', 'Rod of Rulership'],
    ['wand-of-fear', 'Wand of Fear'],
    ['wand-of-the-war-mage-2', 'Wand of the War Mage +2'],
  ])('is an Arcane Focus without attunement: %s', (slug, name) => {
    const wizard = sheet({ classId: 'wizard' }, [{ item: `magic-item:${slug}`, equipped: true }]);

    expect(wizard.focus?.en).toBe(`${name}: Spellcasting Focus for Wizard`);
  });

  it('is not listed as inactive for being a focus', () => {
    expect(sheet({ classId: 'wizard' }, [{ item: 'magic-item:rod-of-absorption', equipped: true }]).inactive).toBeUndefined();
  });
});

describe('a focus that requires attunement', () => {
  const hat = 'magic-item:hat-of-many-spells';

  it.each([
    ['worn', { equipped: true }],
    ['carried', {}],
  ])('serves nobody while it is %s and not attuned', (_, state) => {
    expect(sheet({ classId: 'wizard' }, [{ item: hat, ...state }]).focus).toBeUndefined();
  });

  it('serves its wizard once attuned', () => {
    const found = sheet({ classId: 'wizard' }, [{ item: hat, equipped: true, attuned: true }]);

    expect(found.focus?.en).toBe('Hat of Many Spells: Spellcasting Focus for Wizard');
  });

  it('is a Holy Symbol for a cleric attuned to the talisman', () => {
    const item = 'magic-item:talisman-of-pure-good';
    const focusOf = (attuned: boolean) => sheet({ classId: 'cleric' }, [{ item, equipped: true, attuned }]).focus?.en;

    expect([focusOf(false), focusOf(true)]).toEqual([
      undefined,
      'Talisman of Pure Good: Spellcasting Focus for Cleric',
    ]);
  });

  it('serves by the data of a content pack', () => {
    const open = sheet({ classId: 'wizard' }, [{ item: 'magic-item:reed-crown', equipped: true }]);
    const attuned = sheet({ classId: 'wizard' }, [{ item: 'magic-item:reed-crown', equipped: true, attuned: true }]);

    expect(open.focus).toBeUndefined();
    expect(attuned.focus?.de).toBe('Schilfkrone: Zauberfokus für Magier');
  });
});
