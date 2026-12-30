import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

type Field = { id: string; widget: string; bind: string; signed?: boolean };

const { sheet, workflows } = JSON.parse(readFileSync(new URL('../pack.json', import.meta.url), 'utf8')) as {
  sheet: { sections: { id: string; fields: Field[] }[]; print: object };
  workflows: { id: string; preview?: string[] }[];
};
const fields = sheet.sections.flatMap((section) => section.fields);

describe('the layout of the sheet', () => {
  it('has Heroic Inspiration as the last of the six cards of the overview, and in no section of its own', () => {
    const overview = sheet.sections.find(({ id }) => id === 'overview')!.fields;

    expect(overview.map(({ id }) => id)).toEqual([
      'armor-class',
      'initiative',
      'proficiency-bonus',
      'speed',
      'passive-perception',
      'heroic-inspiration',
    ]);
    expect(fields.filter(({ bind }) => bind === 'values.heroicInspiration')).toHaveLength(1);
    expect(sheet.sections.map(({ id }) => id)).not.toContain('inspiration');
    expect(workflows.filter(({ preview }) => !preview?.includes('overview'))).toEqual([]);
  });

  it('shows the proficiency bonus with its sign', () => {
    expect(fields.find(({ id }) => id === 'proficiency-bonus')).toMatchObject({ signed: true });
  });

  it('explains the weapon masteries only in print, because the sheet shows them at their feature', () => {
    expect(fields.filter(({ bind }) => bind === 'texts.weaponMasteries')).toEqual([]);
    expect(JSON.stringify(sheet.print)).toContain('"texts.weaponMasteries"');
  });
});
