import type { CharacterDraft, DerivedStats } from '@lorewyrm/plugin-api';

import { describeRolls } from '../../src/describe';
import { deriveStats } from '../../src/stats';
import { createAutoPlayer } from '../../src/test/auto-player';
import { testHost } from '../../src/test/characters';
import { pack, packEntries } from '../../src/test/pack';
import { classOf, ofType, severalClasses } from '../../src/test/play-every-subclass';
import type { PrintedCharacter, SheetTexts } from './sheet-html';

const printedLevels: readonly (number | undefined)[] = [10, 20];
const treasures = ofType(packEntries, 'magic-item').slice(0, 8);
const heavyArmor = ['armor:plate', 'armor:shield'].map((local) => ({ id: `dnd-2024:${local}`, as: 'equipped' }));
const wornItems = [
  'ring-of-protection',
  'gauntlets-of-ogre-power',
  'stone-of-good-luck-luckstone',
  'cloak-of-protection',
  'boots-of-elvenkind',
  'goggles-of-night',
].map((slug, index) => ({
  entry: `dnd-2024:magic-item:${slug}`,
  quantity: 1,
  equipped: true,
  states: { attuned: index < 3 },
}));
const data = {
  details: {
    appearance: 'Tall, with a scar on the left hand and a grey coat that smells of rain.',
    personality: 'Counts the exits of every room. Never leaves a debt open.',
    backstory: 'Grew up at the ferry of a small town and left when the mill burned down. '.repeat(4),
    alignment: 'neutral-good',
  },
};

export const pages = pack.sheet!.print!.pages;

function* playedCharacters(): Generator<{ name: string; character: CharacterDraft }> {
  const { playLevels } = createAutoPlayer(packEntries, testHost());
  const backgrounds = ofType(packEntries, 'background');
  const species = ofType(packEntries, 'species');
  for (const [index, subclass] of ofType(packEntries, 'subclass').entries()) {
    for (const turn of [0, 1]) {
      const plan = {
        classId: classOf(subclass),
        subclassId: subclass.id,
        backgroundId: backgrounds[(index + turn) % backgrounds.length]!.id,
        speciesId: species[(index + 4 * turn) % species.length]!.id,
        turn,
      };
      for (const { finished } of playLevels(plan)) {
        if (printedLevels.includes(finished.level)) {
          const [className, speciesName] = [plan.classId, plan.speciesId].map((id) => id.split(':')[2]);
          const character = { ...finished, data };
          yield { name: `${className}-${speciesName}-${finished.level}`, character };
          if (turn === 0 && finished.level === 10) {
            const inventory = { ...deriveStats(character, testHost()).inventory, ...Object.fromEntries(wornItems.map((item) => [item.entry, item])) };
            yield { name: `${className}-${speciesName}-with-magic-10`, character: { ...character, play: { inventory } } };
          }
          if (turn === 1 && finished.level === 10) {
            const entries = [...finished.entries, ...heavyArmor];
            yield { name: `${className}-${speciesName}-in-plate-10`, character: { ...character, entries } };
          }
        }
      }
    }
  }
  for (const [index, plan] of severalClasses(packEntries).entries()) {
    const origin = { backgroundId: backgrounds[index % backgrounds.length]!.id, speciesId: species[index]!.id };
    const [second] = Object.values(plan.classAt!);
    const classAt = Object.fromEntries(Object.entries(plan.classAt!).filter(([, id]) => id === second));
    for (const { finished } of playLevels({ ...plan, ...origin, classAt })) {
      if (finished.level === 10) {
        const classes = [plan.classId, second!].map((id) => id.split(':')[2]);
        yield { name: `${classes.join('-and-')}-10-several-classes`, character: { ...finished, data } };
      }
    }
  }
}

const characters = [...playedCharacters()];

function itemsOf({ inventory = {} }: DerivedStats, nameOf: (id: string) => string): string[] {
  const items = Object.values(inventory).flatMap((item) =>
    'entry' in item && typeof item.entry === 'string' ? [`${item.quantity} × ${nameOf(item.entry)}`] : [],
  );
  const isWorn = Object.values(inventory).some((item) => 'entry' in item && item.entry === wornItems[0]!.entry);
  const more = treasures.slice(isWorn ? wornItems.length : 0);
  return [...items, ...more.map(({ id }) => `1 × ${nameOf(id)}`)];
}

export function printedCharacters(locale: string): { characters: PrintedCharacter[]; texts: SheetTexts } {
  const host = testHost({ locale });
  const texts: SheetTexts = {
    entryOf: host.entries.get,
    localize: (text) => (text ? host.localize(text) : ''),
  };
  return {
    characters: characters.map(({ name, character }) => {
      const stats = deriveStats(character, host);
      const items = itemsOf(stats, (id) => texts.localize(texts.entryOf(id)?.name) || id);
      return { name, character, stats, rolls: describeRolls({ character }, host), items };
    }),
    texts,
  };
}
