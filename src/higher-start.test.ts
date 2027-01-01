import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type CharacterDraft,
  type Entry,
  type Inventory,
  matchesFilter,
  type Shop,
  shopAccount,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { deriveStats } from './stats';
import { appWith } from './test/app';
import { tablesOf } from './test/book-tables';
import { fighter, testHost } from './test/characters';
import { options, validateStep } from './workflow';

const id = (local: string) => `dnd-2024:${local}`;
const item = (slug: string) => id(`magic-item:${slug}`);

const experience = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000,
  265000, 305000, 355000,
];

const goldKey = 'create#starting-gold';
const rolledAs = (result: number) => ({ rolls: [result], options: [String(result)] });
const keyOf = (rarity: string) => `create#magic-items-${rarity}`;

const germanRarities: [RegExp, string][] = [
  [/^sehr selten/, 'very-rare'],
  [/^selten/, 'rare'],
  [/^ungewöhnlich/, 'uncommon'],
  [/^gewöhnlich/, 'common'],
];

function bookRows(locale: 'en' | 'de') {
  const path = join(import.meta.dirname, `../srd/book/${locale}/03-character-creation.md`);
  const title = locale === 'en' ? 'Starting Level' : 'Anfangsstufe';
  const table = tablesOf(path, readFileSync(path, 'utf8')).find(({ head }) => head[0] === title)!;
  return table.body.map(([levels = '', money = '', items = '']) => {
    const [from = 0, to = 0] = levels.split('–').map(Number);
    const amounts = money.replace(/(\d)[.,](\d{3})/g, '$1$2').match(/\d+/g)?.map(Number);
    const counts = Object.fromEntries(
      items.split(', ').map((part) => {
        const [, count = '', word = ''] = /^(\d+) (.+)$/.exec(part)!;
        const rarity =
          locale === 'en'
            ? word.toLowerCase().replace(' ', '-')
            : germanRarities.find(([pattern]) => pattern.test(word))![1];
        return [rarity, Number(count)];
      }),
    );
    // Why: "500 GP plus 1d10 × 25 GP" has the numbers 500, 1, 10, and 25.
    const gold = amounts && { base: amounts[0]!, perPip: amounts[3]! };
    return { from, to, gold, counts };
  });
}

const rows = bookRows('en');
const rowAt = (level: number) => rows.find(({ from, to }) => level >= from && level <= to);

const picks: Record<string, string[]> = {
  common: ['potion-of-climbing', 'bead-of-nourishment'],
  uncommon: ['bag-of-holding', 'cloak-of-elvenkind', 'boots-of-elvenkind', 'goggles-of-night'],
  rare: ['ring-of-protection', 'cloak-of-displacement', 'boots-of-speed'],
  'very-rare': ['amulet-of-the-planes'],
};

function picksFor(level: number): CharacterDraft['choices'] {
  return Object.fromEntries(
    Object.entries(rowAt(level)?.counts ?? {}).map(([rarity, count]) => [
      keyOf(rarity),
      { entries: picks[rarity]!.slice(0, count).map(item) },
    ]),
  );
}

function hero(startLevel: number | undefined, choices: CharacterDraft['choices'] = {}): CharacterDraft {
  return fighter({
    ...(startLevel === undefined ? {} : { startLevel }),
    entries: [{ id: id('class:fighter') }, { id: id('background:soldier') }],
    choices: {
      [id('class:fighter#equipment')]: { options: ['c'] },
      [id('background:soldier#equipment')]: { options: ['b'] },
      ...choices,
    },
  });
}

const packageGold = 155 + 50;

type Request = Partial<Pick<StepRequest, 'workflow' | 'ruleOptions' | 'kept'>> & { extra?: Entry[]; locale?: string };

function requestOf(character: CharacterDraft, { extra, locale, ...request }: Request) {
  const step: StepRequest = { workflow: 'create', step: 'equipment', character, ...request };
  return [step, testHost({ extra, locale })] as const;
}

const offered = (character: CharacterDraft, request: Request = {}) => options(...requestOf(character, request));

function higherChoices(character: CharacterDraft, request: Request = {}) {
  return (offered(character, request).choices ?? []).filter(({ key }) => key.startsWith('create#'));
}

function countsOf(character: CharacterDraft, request: Request = {}) {
  return Object.fromEntries(
    higherChoices(character, request).flatMap(({ key, choice }) =>
      choice.type === 'pick' ? [[key.replace(keyOf(''), ''), choice.count]] : [],
    ),
  );
}

function issuesOf(character: CharacterDraft, request: Request = {}) {
  return validateStep(...requestOf(character, request))
    .filter(({ choice }) => choice?.startsWith('create#'))
    .map(({ code, choice }) => [choice, code]);
}

const goldOf = ({ budget }: Shop) => budget.reduce((total, { amount }) => total + amount, 0);

const derived = (character: CharacterDraft, extra?: Entry[]) => deriveStats(character, testHost({ extra }));

function rowOf(character: CharacterDraft, entry: string, extra?: Entry[]) {
  const inventory = derived(character, extra).inventory as Inventory;
  return Object.values(inventory).find((found) => 'entry' in found && found.entry === entry);
}

describe.each([...experience.keys()].map((index) => index + 1))('a character who starts on level %i', (level) => {
  const startLevel = level === 1 ? undefined : level;
  const row = rowAt(level);
  const fresh = hero(startLevel);
  const rolled = hero(startLevel, row?.gold ? { [goldKey]: rolledAs(7) } : {});
  const complete = hero(startLevel, { ...rolled.choices, ...picksFor(level) });
  const more = row?.gold ? row.gold.base + 7 * row.gold.perPip : 0;

  it('has the XP of the level', () => {
    expect(derived(complete).values.experience).toBe(startLevel && experience[level - 1]);
  });

  it('has the money of the table in the shop before and after the roll, and in the purse', () => {
    expect(goldOf(offered(fresh).shop!)).toBe(packageGold + (row?.gold?.base ?? 0));
    expect(goldOf(offered(rolled).shop!)).toBe(packageGold + more);
    expect(shopAccount(offered(rolled).shop!, rolled, testHost().entries.get).left).toBe((packageGold + more) * 100);
    expect(derived(rolled).values.gold).toBe(packageGold + more);
  });

  it('is asked for the roll and the magic items of the table', () => {
    expect(countsOf(fresh)).toEqual(row?.counts ?? {});
    expect(higherChoices(fresh).some(({ key }) => key === goldKey)).toBe(!!row?.gold);
    expect(issuesOf(fresh)).toEqual([
      ...(row?.gold ? [[goldKey, 'missing']] : []),
      ...Object.keys(row?.counts ?? {}).map((rarity) => [keyOf(rarity), 'missing']),
    ]);
    expect(issuesOf(complete)).toEqual([]);
  });

  it('has the picked items in the inventory', () => {
    for (const { entries = [] } of Object.values(picksFor(level))) {
      for (const entry of entries) {
        expect(rowOf(complete, entry)).toMatchObject({ quantity: 1 });
      }
    }
  });
});

describe('the table of the book', () => {
  it('is the same in both languages and covers the levels 2 to 20', () => {
    expect(bookRows('de')).toEqual(rows);
    expect(rows.map(({ from, to }) => [from, to])).toEqual([
      [2, 4],
      [5, 10],
      [11, 16],
      [17, 20],
    ]);
  });
});

describe('the roll for the starting gold', () => {
  it.each([undefined, { options: [] }, { rolls: [3] }, rolledAs(0), rolledAs(11), { options: ['3', '4'] }])('refuses %o', (roll) => {
    const character = hero(5, { ...picksFor(5), ...(roll ? { [goldKey]: roll } : {}) });

    expect(issuesOf(character)).toEqual([[goldKey, 'missing']]);
    expect(derived(character).values.gold).toBe(packageGold + 500);
  });

  it.each([
    ['a roll of the app', 1, rolledAs(1), 'create'],
    ['a result that the player enters', 4, { options: ['4'] }, 'create'],
    ['the highest roll', 10, rolledAs(10), 'change-choices'],
  ])('takes %s', (_, roll, selection, workflow) => {
    const character = hero(5, { ...picksFor(5), [goldKey]: selection });

    expect(issuesOf(character, { workflow })).toEqual([]);
    expect(derived(character).values.gold).toBe(packageGold + 500 + roll * 25);
  });

  it('is named with its dice and amounts in both languages', () => {
    const [roll] = higherChoices(hero(17), { locale: 'de' });

    expect(roll!.choice).toMatchObject({
      dice: ['1d10'],
      allowPick: true,
      label: { en: 'Starting gold (1d10 × 250 GP)', de: 'Startgeld (1W10 × 250 GM)' },
    });
    expect(roll!.choice.type === 'table' && roll!.choice.rows.map(({ result }) => result.label)).toEqual(
      Array.from({ length: 10 }, (_, index) => index + 1).map((result) => ({
        en: `${result}: ${(result * 250).toLocaleString('en-US')} GP`,
        de: `${result}: ${(result * 250).toLocaleString('de-DE')} GM`,
      })),
    );
    expect(offered(hero(17), { locale: 'de' }).states![goldKey]!.description).toContain('20.000 GM');
  });
});

describe('the magic items of a higher start', () => {
  const lantern: Entry = {
    id: 'sample:magic-item:orchard-lantern',
    type: 'magic-item',
    name: { en: 'Orchard Lantern' },
    tags: ['wondrous-item', 'uncommon'],
  };
  const withPick = (rarity: string, ...entries: string[]) =>
    hero(5, { ...picksFor(5), [goldKey]: rolledAs(1), [keyOf(rarity)]: { entries } });

  it('can be an item of a content pack with the tag of the rarity', () => {
    const character = withPick('uncommon', lantern.id);

    expect(issuesOf(character, { extra: [lantern] })).toEqual([]);
    expect(rowOf(character, lantern.id, [lantern])).toMatchObject({ quantity: 1, equipped: true });
  });

  it.each([
    ['of another rarity', item('ring-of-protection')],
    ['that stands for its variants', item('weapon-1-2-or-3')],
    ['that stands for its variants and has one rarity', item('bag-of-tricks')],
    ['of the gear table', id('item:potion-of-healing')],
  ])('cannot be one %s', (_, entry) => {
    expect(issuesOf(withPick('uncommon', entry))).toEqual([[keyOf('uncommon'), 'not-allowed']]);
  });

  describe('with a collective entry of a content pack', () => {
    const glassItem = (slug: string, tags: string[], data: Entry['data'] = {}): Entry => ({
      id: `sample:magic-item:${slug}`,
      type: 'magic-item',
      name: { en: slug },
      tags,
      data,
    });
    const blade = glassItem('glass-blade', ['uncommon', 'rare']);
    const variants = [
      glassItem('glass-blade-short', ['uncommon'], { base: blade.id }),
      glassItem('glass-blade-long', ['rare'], { base: blade.id }),
    ];
    const extra = [blade, ...variants, lantern];
    const { at } = appWith(extra);
    const ask = (rarity: string, picked: Entry) => {
      const character = { ...withPick(rarity, picked.id), startLevel: 11 };
      const { choices = [], issues } = at({ workflow: 'create', step: 'equipment', character });
      const { choice } = choices.find(({ key }) => key === keyOf(rarity))!;
      return {
        offered: extra.filter((entry) => matchesFilter(entry, choice.type === 'pick' ? choice.from! : {})),
        codes: issues.filter(({ choice: key }) => key === keyOf(rarity)).map(({ code }) => code),
      };
    };

    it.each([
      ['uncommon', [variants[0], lantern]],
      ['rare', [variants[1]]],
    ])('offers its variants instead of it as %s', (rarity, expected) => {
      expect(ask(rarity, expected[0]!).offered).toEqual(expected);
      expect(ask(rarity, blade).codes).toContain('not-allowed');
      expect(ask(rarity, expected[0]!).codes).not.toContain('not-allowed');
    });

    it('knows the collective entry by its slug too', () => {
      const ring = { ...glassItem('glass-ring', ['rare']), id: 'dnd-2024:magic-item:glass-ring' };
      const band = glassItem('glass-band', ['rare'], { base: 'glass-ring' });
      const character = { ...withPick('rare', ring.id), startLevel: 11 };
      const { issues } = appWith([ring, band]).at({ workflow: 'create', step: 'equipment', character });

      expect(issues.filter(({ choice }) => choice === keyOf('rare')).map(({ code }) => code)).toContain('not-allowed');
    });

    it('offers an entry that no other names as its base', () => {
      const alone = appWith([blade]).at({ workflow: 'create', step: 'equipment', character: withPick('uncommon', blade.id) });

      expect(alone.issues.filter(({ choice }) => choice === keyOf('uncommon'))).toEqual([]);
    });
  });

  it('explains them once, above the first rarity', () => {
    const { states = {} } = offered(hero(17));

    expect(Object.keys(picksFor(17)).filter((key) => states[key]?.description)).toEqual([keyOf('common')]);
  });

  it('takes exactly as many as the table says, and fewer once the character is finished', () => {
    const none = { ...withPick('uncommon'), level: 5 };
    const kept = { choices: none.choices, entries: [] };

    expect(issuesOf(none)).toEqual([[keyOf('uncommon'), 'count-mismatch']]);
    expect(issuesOf(none, { workflow: 'change-choices', kept })).toEqual([]);
    expect(countsOf(none, { workflow: 'change-choices', kept })).toEqual({
      common: { min: 0, max: 1 },
      uncommon: { min: 0, max: 1 },
    });
  });

  it('are still all asked for on the levels before the start level', () => {
    const none = { ...withPick('uncommon'), level: 4 };
    const kept = { choices: none.choices, entries: [] };

    expect(issuesOf(none, { kept })).toEqual([[keyOf('uncommon'), 'count-mismatch']]);
  });

  it('say the same of a changed inventory, because the app brings the change there too', () => {
    const character = withPick('uncommon', item('bag-of-holding'));
    const changed = { ...character, play: { inventory: derived(character).inventory as Inventory } };
    const textOf = (draft: CharacterDraft) => offered(draft).states![keyOf('common')]!.description;

    expect(textOf(character)).toContain('in your inventory at the start');
    expect(textOf(changed)).toBe(textOf(character));
  });

  it('are not asked for at a level-up', () => {
    const character = { ...hero(5), level: 2 };

    for (const step of ['hit-points', 'features', 'spells']) {
      const { choices = [] } = options({ workflow: 'level-up', step, character }, testHost());
      expect(choices.filter(({ key }) => key.startsWith('create#'))).toEqual([]);
    }
  });

  it.each([
    ['armor', 'chain-mail-1', 'chain-mail'],
    ['shield', 'shield-1', 'shield'],
  ])('wears picked magic %s instead of that of a package', (_, magic, mundane) => {
    const character = hero(5, {
      [id('class:fighter#equipment')]: { options: ['a'] },
      [keyOf('uncommon')]: { entries: [item(magic)] },
    });
    const withShield = {
      ...character,
      entries: [...character.entries, { id: id('armor:shield'), as: 'purchased', quantity: 1 }],
    };
    const worn = magic.startsWith('shield') ? withShield : character;

    expect(rowOf(worn, item(magic))).toMatchObject({ equipped: true });
    expect(rowOf(worn, id(`armor:${mundane}`))).toMatchObject({ equipped: false });
  });
});

describe('the rule option for the starting magic items', () => {
  const off = { ruleOptions: { 'starting-magic-items': false } };
  const complete = hero(5, { ...picksFor(5), [goldKey]: rolledAs(1) });
  const uncommon = keyOf('uncommon');

  it('asks for the roll alone when it is off', () => {
    expect(higherChoices(hero(5), off).map(({ key }) => key)).toEqual([goldKey]);
    expect(issuesOf(hero(5, { [goldKey]: rolledAs(1) }), off)).toEqual([]);
    expect(goldOf(offered(complete, off).shop!)).toBe(packageGold + 525);
  });

  it('is on when the request names no rule options or switches it on', () => {
    expect(countsOf(hero(5), { ruleOptions: { 'starting-magic-items': true } })).toEqual(countsOf(hero(5)));
  });

  it('lets a finished character keep its items', () => {
    const kept = { choices: complete.choices, entries: [] };
    const request = { ...off, workflow: 'change-choices', kept };
    const state = offered(complete, request).states![uncommon]!;

    expect(issuesOf(complete, request)).toEqual([]);
    expect(state.limits).toEqual([
      { options: picksFor(5)[uncommon]!.entries, max: 0, sparesKept: true, reason: expect.any(String) },
    ]);
  });

  it('refuses another item than the kept one, and every item of a new character', () => {
    const kept = { choices: complete.choices, entries: [] };
    const other = hero(5, { ...complete.choices, [uncommon]: { entries: [item('cloak-of-elvenkind')] } });
    const refused = [[uncommon, 'not-allowed']];

    expect(issuesOf(other, { ...off, workflow: 'change-choices', kept })).toEqual(refused);
    expect(issuesOf(complete, off)).toEqual([[keyOf('common'), 'not-allowed'], ...refused]);
  });
});
