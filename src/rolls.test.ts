import { describe, expect, it } from 'vitest';

import { resolveRoll } from './rolls';
import { fighter, testHost, wizard } from './test/characters';

describe('resolveRoll', () => {
  it('needs spellcasting for a spell attack', () => {
    expect(() =>
      resolveRoll({ roll: { id: 'bolt', type: 'attack', stat: 'spellAttack' }, character: fighter() }, testHost()),
    ).toThrow('The character has no spellcasting.');
  });

  it('rolls a spell attack without a character with its flat bonus only', () => {
    const result = resolveRoll({ roll: { id: 'bolt', type: 'attack', stat: 'spellAttack', bonus: 2 } }, testHost());

    expect(result.total).toBe(result.dice[0]!.value + 2);
  });

  it('uses the target difficulty when the save has none', () => {
    const result = resolveRoll(
      { roll: { id: 'save', type: 'save', stat: 'int' }, character: wizard(), target: { difficulty: 30 } },
      testHost(),
    );

    expect(result.outcome).toBe('failure');
    expect(result.total).toBe(result.dice[0]!.value + 5);
  });

  it('keeps damage at zero or more', () => {
    const result = resolveRoll({ roll: { id: 'hit', type: 'damage', dice: '1d4', bonus: -10 } }, testHost());

    expect(result.total).toBe(0);
  });

  it('refuses roll types D&D does not use', () => {
    expect(() => resolveRoll({ roll: { id: 'fate', type: 'duality', stat: 'str' } }, testHost())).toThrow(
      'Unknown roll type duality',
    );
  });
});
