import type { CharacterDraft, LocalizedText } from '@lorewyrm/plugin-api';

export const alignments: Record<string, { en: string; de: string }> = {
  'lawful-good': { en: 'Lawful Good', de: 'Rechtschaffen gut' },
  'neutral-good': { en: 'Neutral Good', de: 'Neutral gut' },
  'chaotic-good': { en: 'Chaotic Good', de: 'Chaotisch gut' },
  'lawful-neutral': { en: 'Lawful Neutral', de: 'Rechtschaffen neutral' },
  neutral: { en: 'Neutral', de: 'Neutral' },
  'chaotic-neutral': { en: 'Chaotic Neutral', de: 'Chaotisch neutral' },
  'lawful-evil': { en: 'Lawful Evil', de: 'Rechtschaffen böse' },
  'neutral-evil': { en: 'Neutral Evil', de: 'Neutral böse' },
  'chaotic-evil': { en: 'Chaotic Evil', de: 'Chaotisch böse' },
};

export function alignmentText({ data }: CharacterDraft): LocalizedText | undefined {
  const stored = (data as { details?: { alignment?: unknown } } | undefined)?.details?.alignment;
  if (typeof stored !== 'string' || stored === '') {
    return undefined;
  }
  return Object.hasOwn(alignments, stored) ? alignments[stored] : { en: stored, de: stored };
}
