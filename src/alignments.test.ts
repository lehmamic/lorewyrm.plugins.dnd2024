import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { CharacterDraft, Choice } from '@lorewyrm/plugin-api';

import { alignments } from './alignments';
import { deriveStats } from './stats';
import plugin from './system';
import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

const shown = (details?: Record<string, string | undefined>) =>
  deriveStats(fighter(details ? { data: { details } } : {}), testHost()).texts!.alignment;

describe('the alignment', () => {
  it('explains each of the nine with the text of the book in both languages', () => {
    for (const locale of ['en', 'de'] as const) {
      const chapter = readFileSync(`${import.meta.dirname}/../srd/book/${locale}/03-character-creation.md`, 'utf8');

      expect(Object.keys(alignments)).toHaveLength(9);
      for (const { description, summary } of Object.values(alignments)) {
        expect(chapter).toContain(`*** ${description[locale]}\n`);
        expect(summary[locale]).toMatch(/^.{1,300}\.$/);
      }
    }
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

describe('the choice of the alignment', () => {
  const key = 'create#alignment';
  const draft = (options?: string[], data?: CharacterDraft['data']) =>
    fighter({ choices: options ? { [key]: { options } } : {}, ...(data ? { data } : {}) });
  const codes = (character: CharacterDraft, workflow = 'create', kept?: CharacterDraft['choices']) =>
    validateStep(
      { workflow, step: 'details', character, ...(kept ? { kept: { choices: kept, entries: [] } } : {}) },
      testHost(),
    ).map(({ code }) => code);

  it('offers the nine alignments with a note on evil in the details', () => {
    for (const workflow of ['create', 'change-choices']) {
      const { choices } = options({ workflow, step: 'details', character: draft() }, testHost());
      const [offered] = choices!;
      const choice = offered!.choice as Extract<Choice, { type: 'pick' }>;

      expect(offered!.key).toBe(key);
      expect(choice.options!.map(({ id }) => id)).toEqual(Object.keys(alignments));
      expect(choice.description!.en).toContain('evil alignment');
    }
  });

  it('is required of a new character', () => {
    expect(codes(draft())).toEqual(['missing']);
    expect(codes(draft(['neutral']))).toEqual([]);
    expect(codes(draft(['kind']))).toEqual(['not-allowed']);
  });

  it('is not required of a finished character that never picked one', () => {
    expect(codes(draft(), 'create', {})).toEqual([]);
    expect(codes(draft(), 'change-choices', {})).toEqual([]);
    expect(codes(draft(), 'change-choices', { [key]: { options: ['neutral'] } })).toEqual(['missing']);
  });

  it('is shown before a typed one', () => {
    const character = draft(['lawful-good'], { details: { alignment: 'mostly kind' } });

    expect(deriveStats(character, testHost()).texts!.alignment).toEqual({ en: 'Lawful Good', de: 'Rechtschaffen gut' });
  });

  it.each(Object.keys(alignments))('takes over %s from the details of an earlier version', (id) => {
    const migrated = plugin.migrate!(draft(undefined, { details: { alignment: id, faith: 'none' } }), '1.23.0', testHost());

    expect(migrated.choices[key]).toEqual({ options: [id] });
    expect(migrated.data).toEqual({ details: { faith: 'none' } });
    expect(plugin.migrate!(migrated, '1.23.0', testHost())).toEqual(migrated);
  });

  it('keeps a typed text that is none of the nine', () => {
    const migrated = plugin.migrate!(draft(undefined, { details: { alignment: 'mostly kind' } }), '1.23.0', testHost());

    expect(migrated.choices[key]).toBeUndefined();
    expect(migrated.data).toEqual({ details: { alignment: 'mostly kind' } });
  });
});
