import {
  type CharacterDraft,
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type HostApiV1,
  type Shop,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';
import type { ActiveCharacter } from './character';
import { choiceIssues, type Kept } from './choices';
import collectiveItems from './collective-items.json';
import { experienceByLevel } from './tables';

type Rarity = keyof typeof collectiveItems;

type StartingGold = { base: number; perPip: number };

type Row = { from: number; gold?: StartingGold; magicItems: Partial<Record<Rarity, number>> };

const higherStartRows: readonly Row[] = [
  { from: 2, magicItems: { common: 1 } },
  { from: 5, gold: { base: 500, perPip: 25 }, magicItems: { common: 1, uncommon: 1 } },
  { from: 11, gold: { base: 5000, perPip: 250 }, magicItems: { common: 2, uncommon: 3, rare: 1 } },
  { from: 17, gold: { base: 20000, perPip: 250 }, magicItems: { common: 2, uncommon: 4, rare: 3, 'very-rare': 1 } },
];

const die = 10;
const rollResults = Array.from({ length: die }, (_, index) => index + 1);
const magicItemsRule = 'starting-magic-items';
const goldId = 'starting-gold';
const goldKey = choiceKey(createWorkflow, goldId);
const picksId = 'magic-items';
const picksPrefix = choiceKey(createWorkflow, `${picksId}-`);

type ChoiceState = NonNullable<StepOptions['states']>[string];

export type HigherStartOffer = {
  key: string;
  choice: Choice;
  /** What validateStep checks. Narrower than the offered choice when picks may only stay. */
  checked: Choice;
  state: ChoiceState;
};

type Request = Pick<StepRequest, 'ruleOptions' | 'kept'>;

const en = {
  label: (gold: string) => `Starting gold (${gold})`,
  money: (base: string, gold: string) => `On top of your packages you get ${base} and ${gold}. You can spend the money in the shop.`,
  gp: 'GP',
  d: 'd',
  thousands: ',',
  items:
    'The magic items are in your inventory at the start. Picked armor and shields count as worn before bought ones. An item that requires attunement works once you attune to it on the sheet.',
  stored:
    'You have changed the inventory on the sheet, so a change here no longer reaches it. Add or remove the items on the sheet.',
  off: 'Your game master has switched the starting magic items off.',
};

const de: typeof en = {
  label: (gold) => `Startgeld (${gold})`,
  money: (base, gold) =>
    `Zusätzlich zu deinen Paketen erhältst du ${base} und ${gold}. Das Geld kannst du im Shop ausgeben.`,
  gp: 'GM',
  d: 'W',
  thousands: '.',
  items:
    'Die magischen Gegenstände hast du zu Beginn im Inventar. Gewählte Rüstungen und Schilde gelten vor gekauften als getragen. Ein Gegenstand, der Einstimmung erfordert, wirkt, sobald du dich auf dem Bogen auf ihn eingestimmt hast.',
  stored:
    'Du hast das Inventar auf dem Bogen geändert. Eine Änderung hier kommt deshalb nicht mehr hinein. Füge die Gegenstände auf dem Bogen hinzu oder entferne sie dort.',
  off: 'Dein Spielleiter hat die magischen Gegenstände zu Beginn ausgeschaltet.',
};

const rarityLabels: Record<Rarity, { en: string; de: string }> = {
  common: { en: 'Common magic items', de: 'Gewöhnliche magische Gegenstände' },
  uncommon: { en: 'Uncommon magic items', de: 'Ungewöhnliche magische Gegenstände' },
  rare: { en: 'Rare magic items', de: 'Seltene magische Gegenstände' },
  'very-rare': { en: 'Very rare magic items', de: 'Sehr seltene magische Gegenstände' },
};

function textsOf({ locale }: Pick<HostApiV1, 'locale'>) {
  return locale.split('-')[0] === 'de' ? de : en;
}

function rowOf({ startLevel = 1 }: CharacterDraft): Row | undefined {
  return higherStartRows.findLast(({ from }) => from <= startLevel);
}

function goldRoll({ choices }: CharacterDraft): number | undefined {
  const results = choices[goldKey]?.options ?? [];
  return results.length === 1 ? rollResults.find((roll) => String(roll) === results[0]) : undefined;
}

export function startingExperience({ startLevel = 1 }: CharacterDraft): number | undefined {
  return startLevel > 1 ? experienceByLevel[startLevel - 1] : undefined;
}

export function startingMoney(character: CharacterDraft): Shop['budget'] {
  const gold = rowOf(character)?.gold;
  if (!gold) {
    return [];
  }
  const roll = goldRoll(character);
  const amounts = [gold.base, ...(roll === undefined ? [] : [roll * gold.perPip])];
  return amounts.map((amount) => ({ currency: 'gp', amount }));
}

export function isStartingPick(from: string): boolean {
  return from.startsWith(picksPrefix);
}

function goldOffer({ base, perPip }: StartingGold, host: HostApiV1): HigherStartOffer {
  const amount = (value: number, texts: typeof en) =>
    `${String(value).replace(/\B(?=(\d{3})+$)/g, texts.thousands)} ${texts.gp}`;
  const dice = (texts: typeof en) => `1${texts.d}${die} × ${amount(perPip, texts)}`;
  const texts = textsOf(host);
  // Why: only a table lets the player enter the result of an own die, a roll does not.
  const choice: Choice = {
    id: goldId,
    type: 'table',
    label: { en: en.label(dice(en)), de: de.label(dice(de)) },
    dice: [`1d${die}`],
    allowPick: true,
    rows: rollResults.map((roll) => ({
      when: [roll],
      result: {
        id: String(roll),
        label: { en: `${roll}: ${amount(roll * perPip, en)}`, de: `${roll}: ${amount(roll * perPip, de)}` },
      },
    })),
  };
  return {
    key: goldKey,
    choice,
    checked: choice,
    state: { description: texts.money(amount(base, texts), dice(texts)) },
  };
}

function pickOffer(
  { character }: ActiveCharacter,
  rarity: Rarity,
  count: number,
  { ruleOptions, kept }: Request,
  host: HostApiV1,
): HigherStartOffer | undefined {
  const { level = 1, startLevel = 1 } = character;
  const id = `${picksId}-${rarity}`;
  const key = choiceKey(createWorkflow, id);
  const texts = textsOf(host);
  const choice: Choice = {
    id,
    type: 'pick',
    label: rarityLabels[rarity],
    // Why: the levels of the creation after the first one have kept choices too.
    count: kept && level >= startLevel ? { min: 0, max: count } : count,
    from: {
      types: ['magic-item'],
      tags: [rarity],
      exceptIds: collectiveItems[rarity].map((slug) => `dnd-2024:magic-item:${slug}`),
    },
  };
  if (ruleOptions?.[magicItemsRule] !== false) {
    return { key, choice, checked: choice, state: {} };
  }
  const before = kept?.choices[key]?.entries ?? [];
  const options = [...new Set([...before, ...(character.choices[key]?.entries ?? [])])];
  if (options.length === 0) {
    return undefined;
  }
  const staying: Choice = { ...choice, count: { min: 0, max: count } };
  return {
    key,
    choice: { ...staying, from: { ids: options } },
    checked: { ...staying, from: { ids: before } },
    state: { limits: [{ options, max: 0, sparesKept: true, reason: texts.off }] },
  };
}

/** What the equipment step asks a character who starts above level 1: the result for the gold, then the magic items. */
export function higherStartOffers(active: ActiveCharacter, request: Request, host: HostApiV1): HigherStartOffer[] {
  const row = rowOf(active.character);
  if (!row) {
    return [];
  }
  const picks = (Object.keys(rarityLabels) as Rarity[]).flatMap((rarity) => {
    const count = row.magicItems[rarity];
    return count === undefined ? [] : (pickOffer(active, rarity, count, request, host) ?? []);
  });
  const texts = textsOf(host);
  const description = active.character.play?.inventory ? texts.stored : texts.items;
  const explained = picks.map((pick, index) =>
    index === 0 ? { ...pick, state: { ...pick.state, description } } : pick,
  );
  return [...(row.gold ? [goldOffer(row.gold, host)] : []), ...explained];
}

export function higherStartIssues(
  active: ActiveCharacter,
  offers: readonly HigherStartOffer[],
  kept: Kept | undefined,
): ChoiceIssue[] {
  return offers.flatMap(({ key, checked }): ChoiceIssue[] => {
    if (checked.type === 'table') {
      return goldRoll(active.character) === undefined ? [{ choice: key, code: 'missing' }] : [];
    }
    return choiceIssues(active, [{ key, choice: checked, step: 'equipment', isBlocked: false }], { kept });
  });
}
