import Ajv2020 from 'ajv/dist/2020.js';

import type { Entry } from '@lorewyrm/plugin-api';

function placeOf(entry: Entry, path: string): string {
  const index = /^\/data\/choiceRules\/(\d+)/.exec(path)?.[1];
  const rules = (entry.data as { choiceRules?: { choice?: string }[] } | undefined)?.choiceRules;
  return index === undefined ? path : `the rule for the choice ${rules?.[Number(index)]?.choice} (${path})`;
}

export function checkData(entries: readonly Entry[], schema: object): void {
  const validate = new Ajv2020({ allErrors: true, strictTypes: true, allowUnionTypes: true }).compile(schema);
  const failures = entries.flatMap((entry) => {
    validate(entry);
    return (validate.errors ?? []).map(({ instancePath, message, params }) => {
      const unknown = typeof params.additionalProperty === 'string' ? `: ${params.additionalProperty}` : '';
      return `${entry.id} ${placeOf(entry, instancePath)} ${message}${unknown}`;
    });
  });
  if (failures.length > 0) {
    throw new Error(`The data of the entries does not match schema/data.schema.json.\n${failures.join('\n')}`);
  }
}
