const fractions: Record<string, string> = { '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' };

export function challengeRatingKey(cr: unknown) {
  if (typeof cr === 'number') {
    return fractions[String(cr)] ?? String(cr);
  }
  return typeof cr === 'string' ? cr.trim() : undefined;
}

export function challengeRatingBonus(key: string | undefined) {
  const rating = key === undefined || key.includes('/') ? 0 : Number(key);
  return 2 + Math.floor(Math.max(0, rating - 1) / 4);
}
