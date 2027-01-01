import type { Entry, StepRequest } from '@lorewyrm/plugin-api';

import { offeredLists } from '../../tools/release/offered-lists.ts';
import { options, validateStep } from '../workflow';
import { testHost } from './characters';
import { pack, packEntries } from './pack';

/** Calls the steps as the app does, with the lists of the entries that it offers. */
export function appWith(extra: Entry[], locale?: string) {
  const host = testHost({ extra, locale });
  const replaced = new Set(extra.map((entry) => entry.id));
  const withOffered = offeredLists({
    pack,
    entries: [...packEntries.filter((entry) => !replaced.has(entry.id)), ...extra],
    options: (request) => options(request, host),
  });
  return {
    host,
    withOffered,
    at: (request: StepRequest) => {
      const sent = withOffered(request);
      return { ...options(sent, host), issues: validateStep(sent, host) };
    },
  };
}
