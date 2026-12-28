import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Entry } from '@lorewyrm/plugin-api';

import { checkData } from './check-data.ts';

const schema = JSON.parse(readFileSync(join(import.meta.dirname, '../../schema/data.schema.json'), 'utf8')) as object;

const feature = (rule: object): Entry => ({
  id: 'dnd-2024:feature:glass-gift',
  type: 'feature',
  name: { en: 'Glass Gift' },
  data: { choiceRules: [{ choice: 'glass', ...rule }] },
});

describe('the data check of the build', () => {
  it('accepts a rule that the plugin reads', () => {
    const rule = { lacksRole: 'cantrip', change: 'level', byLevel: { '4': { maxChallengeRating: '1/2' } } };

    expect(() => checkData([feature(rule)], schema)).not.toThrow();
  });

  it.each([
    ['an unknown rule', { needsMoonlight: true }, 'needsMoonlight'],
    ['an unknown change', { change: 'full-moon' }, '/change'],
    ['an unknown limit of a level', { byLevel: { '4': { maxWingspan: 10 } } }, 'maxWingspan'],
  ])('refuses %s and names the entry and the rule', (_name, rule, found) => {
    const check = () => checkData([feature(rule)], schema);

    expect(check).toThrow('dnd-2024:feature:glass-gift the rule for the choice glass');
    expect(check).toThrow(found);
  });
});
