import { describe, expect, it } from 'vitest';

import { alignments } from './alignments';
import { deriveStats } from './stats';
import { fighter, testHost } from './test/characters';
import { pack } from './test/pack';

const offered = pack
  .workflows!.find(({ id }) => id === 'create')!
  .steps.find(({ id }) => id === 'details')!
  .fields!.find(({ id }) => id === 'alignment')!.options!;

const shown = (details?: Record<string, string | undefined>) =>
  deriveStats(fighter(details ? { data: { details } } : {}), testHost()).texts!.alignment;

describe('the alignment', () => {
  it('has the names of the options of the step', () => {
    expect(alignments).toEqual(Object.fromEntries(offered.map(({ id, label }) => [id, label])));
  });

  it('is shown by its name in both languages', () => {
    expect(shown({ alignment: 'lawful-evil' })).toEqual({ en: 'Lawful Evil', de: 'Rechtschaffen böse' });
  });

  it.each(['mostly kind', 'constructor'])('shows the unknown text %s as it is', (text) => {
    expect(shown({ alignment: text })).toEqual({ en: text, de: text });
  });

  it.each([undefined, {}, { alignment: '' }])('is missing for %o', (details) => {
    expect(shown(details)).toBeUndefined();
  });
});
