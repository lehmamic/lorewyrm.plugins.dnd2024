import { describe, expect, it } from 'vitest';

import type { Entry } from '@dm-tool/system-api';

import { describeRolls } from './describe';
import { fighter, testHost, wizard } from './test/characters';

describe('describeRolls', () => {
  it('describes a save without DC by its stat in German', () => {
    const [save] = describeRolls(
      { rolls: [{ id: 'save', type: 'save', stat: 'dex' }], character: fighter() },
      testHost({ locale: 'de' }),
    );

    expect(save).toMatchObject({ stat: 'GES', text: 'Rettungswurf GES' });
  });

  it('keeps an unknown damage type as it is', () => {
    const [damage] = describeRolls(
      { rolls: [{ id: 'hit', type: 'damage', dice: '2d6-1', damageType: 'sonic' }] },
      testHost({ locale: 'de' }),
    );

    expect(damage).toMatchObject({ dice: '2d6-1', modifier: -1, text: '2d6-1 sonic' });
  });

  it('describes a check without DC with the dice of the character', () => {
    const [check] = describeRolls(
      { rolls: [{ id: 'climb', type: 'check', stat: 'str', skill: 'dnd-2024:skill:athletics' }], character: fighter() },
      testHost(),
    );

    expect(check).toMatchObject({ dice: '1d20+2', text: '1d20+2', stat: 'STR' });
  });

  it('lists only equipped weapons of a character', () => {
    const rolls = (equipped: boolean) =>
      describeRolls(
        {
          character: fighter({
            entries: [
              { id: 'dnd-2024:class:fighter' },
              equipped ? { id: 'dnd-2024:weapon:longbow', as: 'equipped' } : { id: 'dnd-2024:weapon:longbow' },
            ],
          }),
        },
        testHost(),
      ).map((roll) => roll.id);

    expect(rolls(true)).toContain('longbow-attack');
    expect(rolls(false)).not.toContain('longbow-attack');
  });

  it('applies disadvantage to the dice text', () => {
    const [attack] = describeRolls(
      { rolls: [{ id: 'bite', type: 'attack', stat: 'attack', bonus: 3 }], options: { advantage: 'disadvantage' } },
      testHost(),
    );

    expect(attack!.text).toBe('2d20kl1+3');
  });

  describe('weapon proficiency', () => {
    const attackOf = (draft: Parameters<typeof describeRolls>[0]['character'], weapon: string, extra: Entry[] = []) =>
      describeRolls({ character: draft }, testHost({ extra })).find((roll) => roll.id === `${weapon}-attack`)!.text;

    it('adds no proficiency bonus to a martial weapon of a wizard', () => {
      const draft = wizard({
        entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:weapon:longbow', as: 'equipped' }],
      });

      expect(attackOf(draft, 'longbow')).toBe('1d20+1');
    });

    it('adds the proficiency bonus to a simple weapon of a wizard', () => {
      const draft = wizard({
        entries: [{ id: 'dnd-2024:class:wizard' }, { id: 'dnd-2024:weapon:dagger', as: 'equipped' }],
      });

      expect(attackOf(draft, 'dagger')).toBe('1d20+3');
    });

    it('adds the proficiency bonus to a martial weapon of a fighter', () => {
      const draft = fighter({
        entries: [{ id: 'dnd-2024:class:fighter' }, { id: 'dnd-2024:weapon:longbow', as: 'equipped' }],
      });

      expect(attackOf(draft, 'longbow')).toBe('1d20+4');
    });

    it('adds the proficiency bonus when a grant makes the character proficient with the weapon', () => {
      const training: Entry = {
        id: 'dnd-2024:feat:test-bow-training',
        type: 'feat',
        name: { en: 'Test Bow Training' },
        grants: [{ type: 'entry', entry: 'dnd-2024:weapon:longbow', as: 'proficiency' }],
      };
      const draft = wizard({
        entries: [
          { id: 'dnd-2024:class:wizard' },
          { id: training.id },
          { id: 'dnd-2024:weapon:longbow', as: 'equipped' },
        ],
      });

      expect(attackOf(draft, 'longbow', [training])).toBe('1d20+3');
    });
  });
});
