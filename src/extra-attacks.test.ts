import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Entry } from '@lorewyrm/plugin-api';

import { describeRolls } from './describe';
import { deriveStats } from './stats';
import { type Armored, armored } from './test/armored';
import { testHost } from './test/characters';

const weaponId = (slug: string) => `dnd-2024:weapon:${slug}`;
const style = 'feat:two-weapon-fighting';
const extraId = 'extra-attack';
const lightRow = 'attack-light-attack';

function feat(slug: string, valueRules: unknown[]): Entry {
  return { id: `dnd-2024:feat:${slug}`, type: 'feat', name: { en: slug }, data: { valueRules } };
}

const glassHands = (rule: object = {}) => feat('glass-hands', [{ kind: 'second-weapon', ...rule }]);

function sheet(draft: CharacterDraft, extra: Entry[] = [], locale?: string) {
  const host = testHost({ extra, ...(locale ? { locale } : {}) });
  const known = { ...draft, entries: [...draft.entries, ...extra.map(({ id }) => ({ id }))] };
  const actions = deriveStats(known, host).actions!;
  const rolls = new Map(describeRolls({ character: known }, host).map((roll) => [roll.id, roll]));
  const found = actions.filter(({ id }) => id.endsWith(extraId));
  return {
    actions,
    rolls,
    extra: found,
    rows: found.map(({ id, group, rolls: own = [] }) => {
      const { dice, damage } = rolls.get(own[0]!)!;
      return `${id.slice(0, -extraId.length - 1)} ${group} ${dice} ${damage!.map(({ dice: ofDamage }) => ofDamage).join()}`;
    }),
  };
}

const fighter = (weapons: string[], rest: Partial<Armored> = {}) => armored({ classId: 'fighter', weapons, ...rest });

const mastering = (...weapons: string[]) => ({
  'dnd-2024:class:fighter#weapon-mastery-1': { entries: weapons.map(weaponId) },
});

function holding(...rows: [entry: string, quantity: number, equipped: boolean][]): CharacterDraft {
  const inventory = Object.fromEntries(
    rows.map(([entry, quantity, equipped], index) => [`row-${index}`, { entry, quantity, equipped }]),
  );
  return { ...fighter([]), play: { inventory } };
}

describe('the extra attack of two Light weapons', () => {
  it('is a bonus action with each of them, without the ability modifier in the damage', () => {
    const { rows, extra, rolls, actions } = sheet(fighter(['shortsword', 'dagger']));

    expect(rows.sort()).toEqual(['dagger bonus-action 1d20+5 1d4', 'shortsword bonus-action 1d20+5 1d6']);
    expect(extra.find(({ id }) => id.startsWith('dagger'))).toMatchObject({
      label: { en: 'Dagger (Extra Attack)', de: 'Dolch (Zusatzangriff)' },
      range: { en: '5 ft. or 20/60 ft.' },
      properties: { en: 'After an attack with a different Light weapon' },
      rolls: ['dagger-extra-attack-attack'],
      entry: weaponId('dagger'),
    });
    expect(rolls.get('dagger-extra-attack-attack')).toMatchObject({ label: 'Dagger (Extra Attack)', type: 'attack' });
    expect(rolls.get('dagger-attack')!.damage![0]!.dice).toBe('1d4+3');
    expect(actions.map(({ id }) => id)).not.toContain(lightRow);
  });

  it('counts a negative modifier', () => {
    const { rows } = sheet(fighter(['club', 'sickle'], { abilities: { str: 6, dex: 8 } }));

    expect(rows.sort()).toEqual(['club bonus-action 1d20 1d4-2', 'sickle bonus-action 1d20 1d4-2']);
  });

  it('adds the modifier once with the fighting style', () => {
    const { rows, extra } = sheet(fighter(['shortsword', 'dagger'], { owned: [style] }));

    expect(rows.sort()).toEqual(['dagger bonus-action 1d20+5 1d4+3', 'shortsword bonus-action 1d20+5 1d6+3']);
    expect(extra[0]!.marks).toContainEqual(expect.objectContaining({ entry: `dnd-2024:${style}` }));
    expect(extra[0]!.description!.en).not.toContain('modifier');
  });

  it('counts a negative modifier once with the fighting style', () => {
    const { rows } = sheet(fighter(['club', 'sickle'], { abilities: { str: 6, dex: 8 }, owned: [style] }));

    expect(rows.sort()).toEqual(['club bonus-action 1d20 1d4-2', 'sickle bonus-action 1d20 1d4-2']);
  });

  it('is an action once per turn with the chosen mastery Nick, and only with that weapon', () => {
    const { rows, extra } = sheet(fighter(['shortsword', 'dagger'], { choices: mastering('dagger', 'shortsword') }));

    expect(rows.sort()).toEqual(['dagger action 1d20+5 1d4', 'shortsword bonus-action 1d20+5 1d6']);
    const nick = extra.find(({ id }) => id.startsWith('dagger'))!;
    expect(nick.properties).toEqual({
      en: 'Once per turn: after an attack with a different Light weapon',
      de: 'Einmal pro Zug: nach einem Angriff mit einer anderen leichten Waffe',
    });
    expect(nick.marks).toContainEqual(expect.objectContaining({ entry: 'dnd-2024:rule:weapon-mastery-nick' }));
  });

  it('keeps the bonus of a magic weapon and its mastery', () => {
    const venom = 'dnd-2024:magic-item:dagger-of-venom';
    const draft = holding([venom, 1, true], [weaponId('shortsword'), 1, true]);
    const { rows, extra } = sheet({ ...draft, choices: mastering('dagger') });

    expect(rows.sort()).toEqual(['dagger-of-venom action 1d20+6 1d4+1', 'shortsword bonus-action 1d20+5 1d6']);
    expect(extra.find(({ entry }) => entry === venom)!.rolls).toEqual([
      'dagger-of-venom-extra-attack-attack',
      'dagger-of-venom-save',
      'dagger-of-venom-poison',
    ]);
  });

  it('keeps the bonus of magic ammunition', () => {
    const bolts = 'dnd-2024:magic-item:bolt-1';
    const { rows } = sheet(holding([weaponId('hand-crossbow'), 2, true], [bolts, 20, true]));

    expect(rows).toEqual(['hand-crossbow bonus-action 1d20+6 1d6+1']);
  });

  it('keeps the martial arts die of a monk', () => {
    const { rows } = sheet(armored({ classId: 'monk', level: 5, weapons: ['shortsword', 'dagger'] }));

    expect(rows.sort()).toEqual(['dagger bonus-action 1d20+6 1d8', 'shortsword bonus-action 1d20+6 1d8']);
  });

  it('is there with two pieces of one weapon, in one row or in two', () => {
    const dagger = weaponId('dagger');

    expect(sheet(holding([dagger, 2, true])).rows).toEqual(['dagger bonus-action 1d20+5 1d4']);
    expect(sheet(holding([dagger, 1, true], [dagger, 1, true])).rows).toEqual(['dagger bonus-action 1d20+5 1d4']);
    expect(sheet(holding([dagger, 1, true], [dagger, 1, false])).rows).toEqual([]);
  });

  it('is described in German', () => {
    const { rolls } = sheet(fighter(['shortsword', 'dagger']), [], 'de');

    expect(rolls.get('dagger-extra-attack-attack')).toMatchObject({
      label: 'Dolch (Zusatzangriff)',
      notes: 'Bonusaktion',
    });
  });
});

describe('without two suitable weapons', () => {
  it.each([[['dagger']], [['dagger', 'longsword']], [['longsword', 'rapier']]])('%j has no extra attack', (weapons) => {
    const { rows, actions, rolls } = sheet(fighter(weapons, { owned: [style], choices: mastering('dagger') }));

    expect(rows).toEqual([]);
    expect([...rolls.keys()].filter((id) => id.includes(extraId))).toEqual([]);
    expect(actions.some(({ id }) => id === lightRow)).toBe(weapons.includes('dagger'));
  });
});

describe('a value rule second-weapon', () => {
  it('allows a second weapon that is not Light, after a Light one', () => {
    const { rows, rolls } = sheet(fighter(['shortsword', 'longsword']), [glassHands()]);

    expect(rows).toEqual(['longsword bonus-action 1d20+4 1d8']);
    expect(rolls.get('longsword-extra-attack-attack')!.damage).toHaveLength(1);
  });

  it('needs a Light first weapon', () => {
    expect(sheet(fighter(['longsword', 'rapier']), [glassHands()]).rows).toEqual([]);
  });

  it.each([
    { rule: { range: 'melee' }, slugs: ['greatsword', 'longsword'] },
    { rule: { range: 'ranged' }, slugs: ['longbow'] },
    { rule: { range: 'melee', without: ['two-handed'] }, slugs: ['longsword'] },
  ])('allows with $rule only $slugs', ({ rule, slugs }) => {
    const { extra } = sheet(fighter(['dagger', 'longsword', 'greatsword', 'longbow']), [glassHands(rule)]);

    expect(extra.map(({ entry }) => entry!.split(':')[2]).sort()).toEqual(slugs);
  });

  it.each([{ range: 'near' }, { without: [] }, { without: 'heavy' }, { from: 5 }])('is not read or in use as %j', (rule) => {
    expect(sheet(fighter(['dagger', 'longsword']), [glassHands(rule)]).rows).toEqual([]);
  });
});
