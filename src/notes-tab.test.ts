import { describe, expect, it } from 'vitest';

import { pack } from './test/pack';

const sections = pack.sheet!.sections.filter(({ tab }) => tab === 'notes');

describe('the notes tab', () => {
  it('has its groups in order, the first one bound to the notes that characters already have', () => {
    expect(sections.flatMap(({ fields }) => fields.map(({ widget, bind, label }) => [widget, bind, label]))).toEqual([
      ['notes', 'notes', { en: 'General', de: 'Allgemein' }],
      ['notes', 'notes.organizations', { en: 'Organizations', de: 'Organisationen' }],
      ['notes', 'notes.allies', { en: 'Allies', de: 'Verbündete' }],
      ['notes', 'notes.enemies', { en: 'Enemies', de: 'Feinde' }],
    ]);
  });
});
