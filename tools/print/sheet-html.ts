import { readFileSync } from 'node:fs';

import type {
  CharacterDraft,
  DerivedStats,
  Entry,
  LocalizedText,
  PrintField,
  PrintPage,
  PrintPart,
  RollDescription,
} from '@lorewyrm/plugin-api';

export type PrintedCharacter = {
  name: string;
  character: CharacterDraft;
  stats: DerivedStats;
  rolls: RollDescription[];
  items: string[];
};

export type FittedBlock = { character: string; block: string; size: number; share: number; isCut: boolean };

export type SheetTexts = { entryOf: (id: string) => Entry | null; localize: (text: LocalizedText | undefined) => string };

const margin = 8;
const roundingSlack = 0.1;
const textSizes = { normalText: 7.5, smallestText: 6, step: 0.25 };
const listKinds = ['attacks', 'entries', 'spells', 'inventory', 'text'];

const style = `
* { box-sizing: border-box; }
body { margin: 0; font: ${textSizes.normalText}pt/1.2 'Liberation Sans', Arial, sans-serif; }
.page { position: relative; margin: ${margin}mm; break-after: page; }
.page:last-of-type { break-after: auto; }
.block { position: absolute; border: .5pt solid #777; border-radius: 3pt; padding: 1pt 3pt; overflow: hidden; }
h2, h3, p { margin: 0; }
h2 { font-size: 6.5pt; text-align: center; text-transform: uppercase; }
h3 { font-size: 6pt; color: #555; }
table { width: 100%; border-collapse: collapse; }
td { height: 1.45em; padding: .3pt 2pt .3pt 0; border-bottom: .3pt solid #bbb; vertical-align: top; }
.fields { position: relative; }
.field { position: absolute; line-height: 1.05; }
.field b { display: block; min-height: 1em; border-bottom: .3pt solid #777; }
.field small { font-size: 5pt; }
.large b { font-size: 11pt; }
.with-summaries p { margin-bottom: .25em; }`;

const escaped = (text: unknown) => String(text).replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const paragraph = (text: string) => `<p>${text}</p>`;
const marks = (count: number) => '◇'.repeat(count);

function valueAt(source: unknown, path: string[]): unknown {
  return path.reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], source);
}

function table(rows: unknown[][], leastRows = 0): string {
  const blank = Array.from({ length: Math.max(0, leastRows - rows.length) }, () => ['', '', '', '']);
  const lines = [...rows, ...blank].map((cells) => `<tr>${cells.map((cell) => `<td>${escaped(cell)}</td>`).join('')}</tr>`);
  return `<table>${lines.join('')}</table>`;
}

function partsOf({ character, stats, rolls, items }: PrintedCharacter, { entryOf, localize }: SheetTexts) {
  const owned = (stats.entries ?? []).flatMap(({ id, roles }) => {
    const entry = entryOf(id);
    return entry ? [{ entry, roles }] : [];
  });

  function boundEntries({ bind, roles, exceptRoles, tags }: Pick<PrintPart, 'bind' | 'roles' | 'exceptRoles' | 'tags'>) {
    return owned
      .filter(
        ({ entry, roles: held }) =>
          bind === `entries:${entry.type}` &&
          (!roles || roles.some((role) => held?.includes(role))) &&
          !(exceptRoles && held?.every((role) => exceptRoles.includes(role))) &&
          (!tags || tags.some((tag) => entry.tags?.includes(tag))),
      )
      .map(({ entry }) => entry);
  }

  function valueOf(bind: string): string {
    const [scope = '', ...path] = bind.split('.');
    const key = path.join('.');
    switch (scope) {
      case 'texts':
        return localize(stats.texts?.[key]);
      case 'resources':
        return String(stats.resources?.[key]?.max ?? '');
      case 'values':
        return String(key === 'level' ? character.level : (stats.values[key] ?? ''));
      case 'data':
        return String(valueAt(character.data, path) ?? '');
      default:
        return boundEntries({ bind })
          .map(({ name }) => localize(name))
          .join(', ');
    }
  }

  function field({ bind, label, marks: count = 0, signed, size = 'medium', width, x = 0, y = 0 }: PrintField): string {
    const value = bind ? valueOf(bind) : '';
    const shown = signed && Number(value) >= 0 ? `+${value}` : value || marks(count);
    const place = `left:calc(${x} * var(--x));top:calc(${y} * var(--y));width:${width ? `calc(${width} * var(--x))` : '100%'}`;
    return `<div class="field ${size}" style="${place}"><b>${escaped(shown)}</b><small>${escaped(localize(label))}</small></div>`;
  }

  function contentOf(part: PrintPart): string {
    const { fields = [], rows } = part;
    switch (part.kind) {
      case 'fields':
        return `<div class="fields" style="height:calc(${part.height ?? 0} * var(--y))">${fields.map(field).join('')}</div>`;
      case 'ability':
        return [
          `<b>${escaped(valueOf(part.bind!))}</b>`,
          ...rolls
            .filter(({ id }) => part.rolls?.includes(id))
            .map(({ label, modifier }) => escaped(`${modifier} ${label}`)),
        ]
          .map(paragraph)
          .join('');
      case 'checks':
        return paragraph(
          fields
            .map(({ entry, label }) => `${owned.some((held) => held.entry.id === entry) ? '◆' : '◇'} ${escaped(localize(label))}`)
            .join(' '),
        );
      case 'slots':
        return paragraph(fields.map(({ bind, label }) => escaped(`${localize(label)}: ${valueOf(bind!) || '–'}`)).join(' · '));
      case 'text':
        return fields
          .flatMap(({ bind }) => valueOf(bind!).split('\n'))
          .filter(Boolean)
          .map((text) => paragraph(`<span class="text">${escaped(text)}</span>`))
          .join('');
      case 'entries':
        return `<div class="${part.summaries ? 'with-summaries' : ''}" style="columns:${part.columns ?? 1};column-gap:6pt">${boundEntries(part)
          .map(({ name, summary }) => {
            const text = part.summaries && summary ? ` <span class="text">${escaped(localize(summary))}</span>` : '';
            return paragraph(`<b>${escaped(localize(name))}</b>${text}`);
          })
          .join('')}</div>`;
      case 'attacks':
        return table(
          rolls
            .filter(({ type }) => type === 'attack')
            .map(({ label, modifier, damage = [], notes }) => [
              label,
              modifier,
              damage.map(({ text }) => text).join(', '),
              notes ?? '',
            ]),
          rows,
        );
      case 'spells':
        return table(
          boundEntries(part).map(({ name, data }) => [
            valueAt(data, ['level']),
            localize(name),
            valueAt(data, ['castingTime']) ?? '',
            valueAt(data, ['range']) ?? '',
          ]),
          rows,
        );
      case 'inventory':
        return items.map((item) => paragraph(escaped(item))).join('');
      default:
        throw new Error(`The check does not know the part ${part.kind}.`);
    }
  }

  return (part: PrintPart) => {
    const content = contentOf(part);
    const isEmpty = part.kind === 'text' && content === '';
    const label = part.label ? `<h3>${escaped(localize(part.label))}</h3>` : '';
    const height = part.height && part.kind !== 'fields' ? ` style="height:calc(${part.height} * var(--y))"` : '';
    return isEmpty ? '' : `<div class="part"${height}><div>${label}${content}</div></div>`;
  };
}

function pageHtml(page: PrintPage, printed: PrintedCharacter, texts: SheetTexts, [width, height]: readonly [number, number]) {
  const [x, y] = [(width - 2 * margin) / page.width, (height - 2 * margin) / page.height];
  const htmlOf = partsOf(printed, texts);
  const blocks = page.blocks.map((block) => {
    const isList = block.parts.some(({ kind }) => listKinds.includes(kind));
    const heading = block.label ? `<h2>${escaped(texts.localize(block.label))}</h2>` : '';
    const box = [block.x, block.y, block.width, block.height].join();
    const place = `left:calc(${block.x} * var(--x));width:calc(${block.width} * var(--x))`;
    return `<div class="block" data-id="${block.id}" data-box="${box}" ${isList ? 'data-list' : ''} style="${place}"><div>${heading}${block.parts.map(htmlOf).join('')}</div></div>`;
  });
  const size = `width:${width - 2 * margin}mm;height:${height - 2 * margin - roundingSlack}mm;--x:${x}mm;--y:${y}mm`;
  return `<div class="page" data-character="${printed.name}" data-height="${page.height}" style="${size}">${blocks.join('')}</div>`;
}

export function sheetHtml(
  pages: readonly PrintPage[],
  characters: readonly PrintedCharacter[],
  texts: SheetTexts,
  paper: readonly [number, number],
): string {
  const script = readFileSync(new URL('fit-blocks.js', import.meta.url), 'utf8');
  return `<!doctype html><meta charset="utf-8"><style>@page { size: ${paper[0]}mm ${paper[1]}mm; margin: 0; }${style}</style>
${characters.flatMap((printed) => pages.map((page) => pageHtml(page, printed, texts, paper))).join('\n')}
<script>${script}
document.documentElement.dataset.result = JSON.stringify(fitBlocks(${JSON.stringify(textSizes)}));</script>`;
}
