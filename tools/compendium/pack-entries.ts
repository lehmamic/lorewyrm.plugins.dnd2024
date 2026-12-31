import type { Entry } from '@lorewyrm/plugin-api';

import type { ClassLevels } from './class-levels.ts';
import { withDisplayData } from './display-data.ts';
import { withItemFacts } from './item-facts.ts';
import { magicKinds } from './magic-kinds.ts';
import { magicVariants } from './magic-variants.ts';
import { withRelationData } from './relation-data.ts';

export function packEntriesOf(
  maintained: readonly Entry[],
  itemTypes: readonly string[],
  classLevels?: ClassLevels,
): Entry[] {
  const known = magicKinds(maintained);
  const all = [...known, ...magicVariants(known)];
  return withRelationData(
    withItemFacts(all).map((entry) => withDisplayData(entry, itemTypes)),
    classLevels,
  );
}
