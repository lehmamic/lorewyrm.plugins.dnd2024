import type { EntryId, Shop } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { coins } from './coins';
import { startingMoney } from './higher-start';

const currencies: Shop['currencies'] = coins.map(({ key, label, value }) => ({ key, label, value }));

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
