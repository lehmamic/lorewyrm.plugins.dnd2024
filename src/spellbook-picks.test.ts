import { describe, expect, it } from 'vitest';

import { type CharacterDraft, type Entry, matchesFilter } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { offeredChoices } from './choices';
import { createAutoPlayer } from './test/auto-player';
import { testHost } from './test/characters';
import { packEntries } from './test/pack';
import { classOf, ofType } from './test/play-every-subclass';
import { validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const sigil: Entry = {
  id: id('feat:glass-sigil'),
  type: 'feat',
  name: { en: 'Glass Sigil' },
  grants: ['spell:blink', 'spell:blur'].map((spell) => ({ type: 'entry', entry: id(spell), as: 'always-prepared' })),
};
const host = testHost({ extra: [sigil] });
const signature = `${id('feature:wizard-signature-spells')}#signature-spells`;
const masteryOne = `${id('feature:wizard-spell-mastery')}#level-1-spell`;
const masteryTwo = `${id('feature:wizard-spell-mastery')}#level-2-spell`;

function wizard(): CharacterDraft {
  const { playToLevel20 } = createAutoPlayer(packEntries, host);
  const subclass = ofType(packEntries, 'subclass').find((found) => classOf(found) === id('class:wizard'))!;
  const { draft } = playToLevel20({
    classId: id('class:wizard'),
    subclassId: subclass.id,
    backgroundId: id('background:sage'),
    speciesId: id('species:human'),
  });
  return {
    ...draft,
    entries: [...draft.entries, { id: sigil.id }],
    choices: {
      ...draft.choices,
      [`${id('class:wizard')}#spellbook-1`]: {
        entries: ['alarm', 'burning-hands', 'charm-person', 'chromatic-orb', 'color-spray', 'comprehend-languages'].map(
          (slug) => id(`spell:${slug}`),
        ),
      },
      [`${id('feat:magic-initiate-wizard')}#level-1-spell`]: { entries: [id('spell:color-spray')] },
      [`${id('class:wizard')}#spellbook-3`]: { entries: [id('spell:blindness-deafness'), id('spell:blur')] },
      [`${id('class:wizard')}#spellbook-5`]: { entries: [id('spell:blink'), id('spell:clairvoyance')] },
    },
  };
}

describe('a choice that draws from the spellbook', () => {
  const before = wizard();
  const picked = {
    ...before,
    choices: {
      ...before.choices,
      [signature]: { entries: [id('spell:blink'), id('spell:clairvoyance')] },
      [masteryOne]: { entries: [id('spell:color-spray')] },
      [masteryTwo]: { entries: [id('spell:blur')] },
    },
  };

  it.each([
    [signature, 'spell:blink'],
    [masteryOne, 'spell:color-spray'],
    [masteryTwo, 'spell:blur'],
  ])('%s offers and takes %s, which another source always prepares', (key, spell) => {
    const offered = offeredChoices(activeCharacter(before, host)).find((found) => found.key === key)!.choice;
    const issues = ['class', 'spells'].flatMap((step) =>
      validateStep({ workflow: 'create', step, character: picked }, host),
    );
    const entry = packEntries.find((found) => found.id === id(spell))!;

    expect(offered.type === 'pick' && matchesFilter(entry, offered.from!)).toBe(true);
    const held = activeCharacter(picked, host).entries.find((found) => found.entry.id === id(spell))!;

    expect(issues.filter(({ choice }) => choice === key)).toEqual([]);
    expect(held.sources).toContainEqual(expect.objectContaining({ from: key, role: 'always-prepared' }));
  });
});
