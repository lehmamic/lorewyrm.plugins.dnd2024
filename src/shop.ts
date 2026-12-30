import type { EntryId, Shop } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { startingMoney } from './higher-start';

const currencies: Shop['currencies'] = [
  { key: 'cp', label: { en: 'CP', de: 'KM' }, value: 1 },
  { key: 'sp', label: { en: 'SP', de: 'SM' }, value: 10 },
  { key: 'ep', label: { en: 'EP', de: 'EM' }, value: 50 },
  { key: 'gp', label: { en: 'GP', de: 'GM' }, value: 100 },
  { key: 'pp', label: { en: 'PP', de: 'PM' }, value: 1000 },
];

const poisonsOfTheGameMaster = [
  'assassins-blood',
  'burnt-othur-fumes',
  'carrion-crawler-mucus',
  'essence-of-ether',
  'lolths-sting',
  'malice',
  'midnight-tears',
  'oil-of-taggit',
  'pale-tincture',
  'purple-worm-poison',
  'serpent-venom',
  'torpor',
  'truth-serum',
  'wyvern-poison',
].map((slug): EntryId => `dnd-2024:item:${slug}`);

export function shopOf({ entries, character }: Pick<ActiveCharacter, 'entries' | 'character'>): Shop {
  return {
    entries: { types: ['weapon', 'armor', 'tool', 'item'], exceptIds: poisonsOfTheGameMaster },
    price: 'cost',
    bundles: { path: 'bundles', count: 'count', price: 'cost', label: 'for' },
    currencies,
    budget: entries
      .flatMap(({ grants }) =>
        grants.flatMap((grant) =>
          grant.type === 'currency' ? [{ currency: grant.currency, amount: grant.amount }] : [],
        ),
      )
      .concat(startingMoney(character)),
  };
}
