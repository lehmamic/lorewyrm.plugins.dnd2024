import type { Entry, HostApiV1 } from '@lorewyrm/plugin-api';

import { systemId } from './tables';

const conditions = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;

/** In the order in which the sheet names them. */
export const saveAdvantages = [...conditions, 'spells', 'magic', 'concentration', 'death'] as const;

export type SaveAdvantage = (typeof saveAdvantages)[number];

export function isSaveAdvantage(value: unknown): value is SaveAdvantage {
  return (saveAdvantages as readonly unknown[]).includes(value);
}

const en = {
  against: (names: string) => `against ${names}`,
  spells: 'spells',
  magic: 'spells and other magical effects',
  concentration: (name: string) => `for ${name}`,
  death: 'Death Saving Throws',
};

const de: typeof en = {
  against: (names) => `gegen ${names}`,
  spells: 'Zauber',
  magic: 'Zauber und andere magische Effekte',
  concentration: (name) => `für ${name}`,
  death: 'Todesrettungswürfe',
};

export function saveAdvantageText(on: readonly SaveAdvantage[], locale: string, host: HostApiV1): string {
  const words = locale.split('-')[0] === 'de' ? de : en;
  const ruleName = (slug: string) =>
    host.localize(host.entries.get<Entry>(`${systemId}:rule:${slug}`)?.name, locale) || slug;
  const has = (wanted: SaveAdvantage) => on.includes(wanted);
  const against = [
    ...conditions.filter(has).map(ruleName),
    ...(has('magic') ? [words.magic] : has('spells') ? [words.spells] : []),
  ];
  return [
    ...(against.length > 0 ? [words.against(against.join(', '))] : []),
    ...(has('concentration') ? [words.concentration(ruleName('concentration'))] : []),
    ...(has('death') ? [words.death] : []),
  ].join('; ');
}
