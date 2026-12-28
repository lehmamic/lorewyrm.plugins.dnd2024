export type Row = readonly string[];
export type Table = { place: string; head: Row; body: readonly Row[] };

export const cellsOf = (line: string): Row =>
  line
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

export const tablesOf = (place: string, markdown: string): Table[] =>
  (markdown.match(/(?:^\|.*(?:\n|$))+/gm) ?? []).map((table) => {
    const [head = [], , ...body] = table.trimEnd().split('\n').map(cellsOf);
    return { place, head, body };
  });
