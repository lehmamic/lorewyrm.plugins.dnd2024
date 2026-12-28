import type { Entry } from '@lorewyrm/plugin-api';

import { withDisplayData } from './display-data.ts';
import { withItemFacts } from './item-facts.ts';
import { magicVariants } from './magic-variants.ts';
import { withRelationData } from './relation-data.ts';

export function packEntriesOf(maintained: readonly Entry[], itemTypes: readonly string[]): Entry[] {
  const all = [...maintained, ...magicVariants(maintained)];
  return withRelationData(withItemFacts(all).map((entry) => withDisplayData(entry, itemTypes)));
}
