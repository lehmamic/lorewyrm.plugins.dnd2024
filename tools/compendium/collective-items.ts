import type { Entry } from '@lorewyrm/plugin-api';

import { slugOf } from './magic-variants.ts';

const rarities = ['common', 'uncommon', 'rare', 'very-rare'];

/** The magic items that others name in `data.base`, by rarity. Players pick the variants instead. */
export function collectiveItemTable(entries: readonly Entry[]): string {
  const bases = new Set(entries.flatMap(({ data }) => (typeof data?.base === 'string' ? [data.base] : [])));
  const collective = entries.filter(({ id }) => bases.has(id)).sort((left, right) => (left.id < right.id ? -1 : 1));
  const lines = rarities.map((rarity) => {
    const slugs = collective.filter(({ tags }) => tags?.includes(rarity)).map(slugOf);
    return `  "${rarity}": ${JSON.stringify(slugs)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

/** The ids of all magic items of the SRD without their prefix, as one text, because the engine pays for each string. */
export function magicItemIds(entries: readonly Entry[]): string {
  const slugs = entries.filter(({ type }) => type === 'magic-item').map(slugOf).sort();
  return `${JSON.stringify({ slugs: slugs.join(' ') })}\n`;
}
