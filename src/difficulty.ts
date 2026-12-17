import type { DifficultyRequest, DifficultyResult, Entry, HostApiV1 } from '@dm-tool/system-api';

import { xpBudgetByLevel, xpByChallengeRating } from './tables';

type MonsterData = { xp?: unknown; cr?: unknown };

const fractions: Record<string, string> = { '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' };

function challengeRatingKey(cr: unknown) {
  if (typeof cr === 'number') {
    return fractions[String(cr)] ?? String(cr);
  }
  return typeof cr === 'string' ? cr.trim() : undefined;
}

function experienceOf(opponent: DifficultyRequest['opponents'][number], host: HostApiV1) {
  const data = (opponent.data ??
    (opponent.entry ? host.entries.get<Entry>(opponent.entry)?.data : undefined) ??
    {}) as MonsterData;
  if (typeof data.xp === 'number' && Number.isInteger(data.xp)) {
    return data.xp;
  }
  const key = challengeRatingKey(data.cr);
  const xp = key === undefined ? undefined : xpByChallengeRating[key];
  if (xp === undefined) {
    throw new Error(`The opponent ${opponent.entry ?? '(no entry)'} has no XP and no known challenge rating.`);
  }
  return xp;
}

export function difficulty(request: DifficultyRequest, host: HostApiV1): DifficultyResult {
  const thresholds = { low: 0, moderate: 0, high: 0 };
  for (const member of request.party) {
    const [low, moderate, high] = xpBudgetByLevel[Math.min(20, Math.max(1, member.level)) - 1]!;
    thresholds.low += low;
    thresholds.moderate += moderate;
    thresholds.high += high;
  }

  let value = 0;
  let opponents = 0;
  for (const opponent of request.opponents) {
    const quantity = opponent.quantity ?? 1;
    value += experienceOf(opponent, host) * quantity;
    opponents += quantity;
  }

  const rating =
    value > thresholds.high
      ? 'extreme'
      : value > thresholds.moderate
        ? 'high'
        : value > thresholds.low
          ? 'moderate'
          : value > 0
            ? 'low'
            : 'trivial';
  return { rating, value, thresholds, details: { partySize: request.party.length, opponents } };
}
