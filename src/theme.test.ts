import { contrastRatio, resolveTheme, themeContrastErrors, themeModes } from '@lorewyrm/plugin-api/theme';
import type { ThemeMode, ThemeToken } from '@lorewyrm/plugin-api/theme';
import { describe, expect, it } from 'vitest';

import { pack } from './test/pack';

const theme = pack.theme!;

const readingAreas: ThemeToken[] = ['surface', 'surface-2', 'surface-3', 'surface-overlay', 'hover', 'active'];
const controlAreas: ThemeToken[] = ['bg', 'surface', 'surface-2', 'surface-3', 'surface-overlay'];

const requirements: { foregrounds: ThemeToken[]; backgrounds: ThemeToken[]; minimum: number }[] = [
  {
    foregrounds: ['text', 'text-2', 'muted', 'accent-text', 'header-text', 'success', 'warning', 'danger', 'info'],
    backgrounds: readingAreas,
    minimum: 4.5,
  },
  { foregrounds: ['accent-text', 'accent-hover'], backgrounds: ['bg', 'surface'], minimum: 4.5 },
  { foregrounds: ['header-text'], backgrounds: ['header'], minimum: 4.5 },
  { foregrounds: ['accent-contrast'], backgrounds: ['accent', 'accent-filled-hover'], minimum: 4.5 },
  { foregrounds: ['border', 'border-strong', 'accent', 'brand'], backgrounds: controlAreas, minimum: 3 },
  { foregrounds: ['divider'], backgrounds: ['surface'], minimum: 3 },
];

function tooLow(mode: ThemeMode): string[] {
  const { tokens } = resolveTheme(theme, mode);
  return requirements.flatMap(({ foregrounds, backgrounds, minimum }) =>
    foregrounds.flatMap((foreground) =>
      backgrounds.flatMap((background) => {
        const ratio = contrastRatio(tokens[foreground], tokens[background]);
        const shown = (Math.floor(ratio * 100) / 100).toFixed(2);
        return ratio < minimum ? [`${mode}: ${foreground} on ${background} is ${shown}, needs ${minimum}`] : [];
      }),
    ),
  );
}

describe('the theme', () => {
  it('passes the contrast check of the upload, so the app keeps it', () => {
    expect(themeContrastErrors(theme)).toEqual([]);
  });

  it.each(themeModes)('meets WCAG AA for text and controls in %s mode', (mode) => {
    expect(tooLow(mode)).toEqual([]);
  });

  it.each(themeModes)('colors titles and dividers unlike the text in %s mode', (mode) => {
    const { tokens } = resolveTheme(theme, mode);

    expect(tokens['header-text']).not.toBe(tokens.text);
    expect(tokens.divider).not.toBe(tokens.text);
  });
});
