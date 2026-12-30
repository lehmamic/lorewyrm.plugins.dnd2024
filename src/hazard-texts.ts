import type { HazardLevelRange, LocalizedText } from '@lorewyrm/plugin-api';

const areaShapes = {
  cone: { en: 'Cone', de: 'Kegel' },
  cube: { en: 'Cube', de: 'Würfel' },
  cylinder: { en: 'Cylinder', de: 'Zylinder' },
  emanation: { en: 'Emanation', de: 'Ausströmung' },
  line: { en: 'Line', de: 'Linie' },
  sphere: { en: 'Sphere', de: 'Kugel' },
} satisfies Record<string, LocalizedText>;

export type HazardArea = { shape: keyof typeof areaShapes; size: number };

type Change<T> = { from: T; to: T };

export type ValueChanges = {
  dice: Change<string>[];
  difficulty: Change<number>[];
  depth?: Change<number>;
  area?: Change<HazardArea>;
  levels?: HazardLevelRange;
};

export type HazardFact = { label: LocalizedText; value: string };

const higherLevels = /\*\*\*(?:At Higher Levels|Auf höheren Stufen)/;
const subtitleLevels = /^(\*[^*\n]*\((?:Levels|Stufen)\s)\d+[–-]\d+(?=\)[^*\n]*\*)/;
const averageAndDice = /\b(\d+)(\s)\((\d+)([dW])(\d+)\)/g;
const englishDifficulty = /\b(DC\s)(\d+)(\s\w+ saving throw)?/g;
const germanDifficulty = /\b(SG[-\s])(\d+)(-[A-Za-zÄÖÜäöüß]+rettungsw[uü]rf)?/g;
const englishDepth = /\b(\d+)(?=(?:-foot[-\s]|\sfeet\s)deep\b)/g;
const germanDepth = /([\d,]+|[a-zäöüß]+)(?=\sMetern?\stief)/gi;
const englishArea = /\b(\d+)(-foot(?:-radius|-long)?(?:, \d+-foot-\w+)? )(Cone|Cube|Cylinder|Emanation|Line|Sphere)\b/g;
const germanArea =
  /(Kegel|Würfel|Zylinder|Ausströmung|Linie|Kugel)(s?\s(?:von|mit(?:\seinem\sRadius\svon)?)\s)([\d,]+|[a-zäöüß]+)(?=\sMetern?\b)/g;

const subtitle = /^\*[^*\n]+\*$/;
const factLine = /^\*\*([^*:]{1,40}):\*\* [^*]+$/;

const germanNumbers = ['ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];

const metersOf = (feet: number) => Math.round(feet * 3) / 10;
const metersText = (feet: number) => String(metersOf(feet)).replace('.', ',');

function readMeters(text: string): number {
  const word = germanNumbers.indexOf(text.toLowerCase());
  return word >= 0 ? word + 1 : Number(text.replace(',', '.'));
}

function averageOf(dice: string): number {
  const [count, sides] = dice.split('d').map(Number) as [number, number];
  return Math.floor((count * (sides + 1)) / 2);
}

function withDice(text: string, changes: readonly Change<string>[], printed: string): string {
  // Why: the SRD does not round every average the same way, and the text shall agree with its own table.
  const averages = new Map([...printed.matchAll(averageAndDice)].map(([, average, , count, , sides]) => [`${count}d${sides}`, average]));
  return text.replace(averageAndDice, (found: string, _average, space: string, count: string, die: string, sides: string) => {
    const targets = new Set(changes.filter(({ from }) => from === `${count}d${sides}`).map(({ to }) => to));
    const [to] = targets;
    return to === undefined || targets.size > 1 ? found : `${averages.get(to) ?? averageOf(to)}${space}(${to.replace('d', die)})`;
  });
}

function withDifficulty(text: string, changes: readonly Change<number>[]): string {
  const replaced = (found: string, before: string, number: string, save: string | undefined) => {
    const ofNumber = changes.filter(({ from }) => from === Number(number));
    const change = ofNumber.find(({ from, to }) => from !== to);
    const isKeptElsewhere = ofNumber.some(({ from, to }) => from === to);
    return change && (save || !isKeptElsewhere) ? `${before}${change.to}${save ?? ''}` : found;
  };
  return text.replace(englishDifficulty, replaced).replace(germanDifficulty, replaced);
}

function withDepth(text: string, { from, to }: Change<number>): string {
  return text
    .replace(englishDepth, (found) => (Number(found) === from ? String(to) : found))
    .replace(germanDepth, (found) => (readMeters(found) === metersOf(from) ? metersText(to) : found));
}

function withArea(text: string, { from, to }: Change<HazardArea>): string {
  if (from.shape !== to.shape) {
    return text;
  }
  const { en, de } = areaShapes[from.shape];
  return text
    .replace(englishArea, (found: string, size: string, between: string, shape: string) =>
      shape === en && Number(size) === from.size ? `${to.size}${between}${shape}` : found,
    )
    .replace(germanArea, (found: string, shape: string, between: string, size: string) =>
      shape === de && readMeters(size) === metersOf(from.size) ? `${shape}${between}${metersText(to.size)}` : found,
    );
}

export function scaledText(description: string, { dice, difficulty, depth, area, levels }: ValueChanges): string {
  const end = description.search(higherLevels);
  const kept = end < 0 ? '' : description.slice(end);
  let text = end < 0 ? description : description.slice(0, end);
  text = withDifficulty(withDice(text, dice, kept), difficulty);
  text = depth ? withDepth(text, depth) : text;
  text = area ? withArea(text, area) : text;
  text = levels ? text.replace(subtitleLevels, (_found, before: string) => `${before}${levels.min}–${levels.max}`) : text;
  return `${text}${kept}`;
}

const labelsOf = (paragraph: string) => paragraph.split('\n').map((line) => factLine.exec(line)?.[1]);

// Why: the app shows the fact lines at the head of a description in place of the facts of entryViews.
export function withFacts(description: string, facts: readonly HazardFact[], locale: string): string {
  const paragraphs = description.split('\n\n');
  const start = subtitle.test(paragraphs[0]!) ? 1 : 0;
  const found = paragraphs.findIndex((paragraph, index) => index >= start && labelsOf(paragraph).includes(undefined));
  const end = found < 0 ? paragraphs.length : found;
  if (end === start) {
    return description;
  }
  const taken = new Set(paragraphs.slice(start, end).flatMap(labelsOf));
  const added = facts
    .filter(({ label }) => !Object.values(label).some((text) => taken.has(text)))
    .map(({ label, value }) => `**${locale.split('-')[0] === 'de' ? label.de : label.en}:** ${value}`);
  return [...paragraphs.slice(0, end), ...added, ...paragraphs.slice(end)].join('\n\n');
}

export function isAreaShape(shape: unknown): shape is HazardArea['shape'] {
  return typeof shape === 'string' && Object.hasOwn(areaShapes, shape);
}

export function areaShapeName(shape: HazardArea['shape']): LocalizedText {
  return areaShapes[shape];
}
