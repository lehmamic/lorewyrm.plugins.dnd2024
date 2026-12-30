import type { CharacterDraft } from '@lorewyrm/plugin-api';

const classId = (slug: string) => (slug.includes(':') ? slug : `dnd-2024:class:${slug}`);

export function leveled(
  blocks: readonly (readonly [string, number])[],
  { choices, ...rest }: Partial<CharacterDraft> = {},
): CharacterDraft {
  const classes = blocks.flatMap(([slug, count]) => Array.from({ length: count }, () => slug));
  const later = classes.flatMap((slug, index) =>
    slug === classes[0] ? [] : [[`level-up@${index + 1}#class`, { entries: [classId(slug)] }]],
  );
  return {
    systemId: 'dnd-2024',
    level: classes.length,
    values: { str: 14, dex: 14, con: 14, int: 13, wis: 16, cha: 16 },
    entries: [{ id: classId(classes[0]!) }],
    choices: { ...Object.fromEntries(later), ...choices },
    ...rest,
  };
}
