import { describe, expect, it } from 'vitest';

import { describeRolls } from './describe';
import { testHost } from './test/characters';
import { leveled } from './test/leveled';

const id = (local: string) => `dnd-2024:${local}`;

function rowsOf(caster: string, spell: string): string[] {
  const character = leveled([[caster, 1]], {
    choices: { [id(`class:${caster}#prepared-spells-1`)]: { entries: [id(`spell:${spell}`)] } },
    values: { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 10 },
  });
  return describeRolls({ character }, testHost())
    .filter(({ entry }) => entry === id(`spell:${spell}`))
    .map(({ label, stat, type, onSuccess, text, damage }) =>
      type === 'save'
        ? `${label}: ${stat} ${onSuccess}: ${damage!.map((part) => part.text).join(', ') || '-'}`
        : `${label}: ${type} ${text}`,
    );
}

const layers = '12d6 fire, 12d6 acid, 12d6 lightning, 12d6 poison, 12d6 cold';

describe('a spell with several saving throws', () => {
  it.each([
    [
      'bigbys-hand',
      'wizard',
      ['Arcane Hand: attack 1d20+5', 'Forceful Hand: STR none: -', 'Grasping Hand: DEX none: 4d6+3 bludgeoning'],
    ],
    ['prismatic-spray', 'wizard', [`Prismatic Spray: DEX half: ${layers}`, 'Indigo: CON none: -', 'Violet: WIS none: -']],
    [
      'prismatic-wall',
      'wizard',
      ['Blinded: CON none: -', `Prismatic Layers: DEX half: ${layers}`, 'Indigo: CON none: -', 'Violet: WIS none: -'],
    ],
    [
      'storm-of-vengeance',
      'druid',
      [
        'Thunder: CON none: 2d6 thunder',
        'Storm of Vengeance: damage 4d6 acid',
        'Lightning: DEX half: 10d6 lightning',
        'Storm of Vengeance: damage 2d6 bludgeoning',
        'Storm of Vengeance: damage 1d6 cold',
      ],
    ],
    [
      'symbol',
      'wizard',
      [
        'Death: CON half: 10d10 necrotic',
        'Pain: CON none: -',
        'Discord: WIS none: -',
        'Fear: WIS none: -',
        'Sleep: WIS none: -',
        'Stunning: WIS none: -',
      ],
    ],
    ['wall-of-ice', 'wizard', ['Wall of Ice: DEX half: 10d6 cold', 'Frigid Air: CON half: 5d6 cold']],
  ])('shows at each of those of %s only its own damage', (spell, caster, rows) => {
    expect(rowsOf(caster, spell)).toEqual(rows);
  });
});
