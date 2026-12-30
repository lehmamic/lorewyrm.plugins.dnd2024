import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { createViteServer } from 'vitest/node';

import type { FittedBlock } from './sheet-html';

const papers = { a4: [210, 297], letter: [215.9, 279.4] } as const;
const locales = ['en', 'de'] as const;
const root = join(import.meta.dirname, '../..');
const target = join(import.meta.dirname, 'obj');
const pagesPerSheet = 2;
const mayShorten = ['-in-plate-10', '-20', '-several-classes'];
const programs = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
const run = promisify(execFile);

function findChrome(): string {
  const folders = (process.env.PATH ?? '').split(':').concat('/Applications/Google Chrome.app/Contents/MacOS');
  const found = [
    process.env.CHROME_PATH,
    ...['Google Chrome', ...programs].flatMap((program) => folders.map((folder) => join(folder, program))),
  ].find((path) => path && existsSync(path));
  if (!found) {
    throw new Error('No Chrome or Chromium found. Install one, or set CHROME_PATH to its program.');
  }
  return found;
}

function chrome(...args: string[]) {
  return run(findChrome(), ['--headless', '--no-sandbox', '--disable-gpu', ...args], { maxBuffer: 2 ** 28 });
}

async function print(name: string, html: string): Promise<{ blocks: FittedBlock[]; pages: number }> {
  const [page, pdf] = [join(target, `${name}.html`), join(target, `${name}.pdf`)];
  writeFileSync(page, html);
  const { href } = pathToFileURL(page);
  const { stdout } = await chrome('--dump-dom', href);
  const result = /data-result="([^"]*)"/.exec(stdout)?.[1];
  if (!result) {
    throw new Error(`Chrome did not lay out ${name}.`);
  }
  await chrome('--no-pdf-header-footer', `--print-to-pdf=${pdf}`, href);
  return {
    blocks: JSON.parse(result.replaceAll('&quot;', '"')) as FittedBlock[],
    pages: readFileSync(pdf, 'latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0,
  };
}

const vite = await createViteServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { pages, printedCharacters } = (await vite.ssrLoadModule(
    '/tools/print/characters.ts',
  )) as typeof import('./characters');
  const { sheetHtml } = (await vite.ssrLoadModule('/tools/print/sheet-html.ts')) as typeof import('./sheet-html');
  mkdirSync(target, { recursive: true });

  const sheets = locales.flatMap((locale) => {
    const { characters, texts } = printedCharacters(locale);
    return Object.entries(papers).map(([paper, size]) => ({
      name: `${locale}-${paper}`,
      count: characters.length,
      html: sheetHtml(pages, characters, texts, size),
    }));
  });
  const problems: string[] = [];
  const printed = await Promise.all(sheets.map(async (sheet) => ({ ...sheet, ...(await print(sheet.name, sheet.html)) })));
  for (const { name, count, blocks, pages: printedPages } of printed) {
    if (printedPages !== count * pagesPerSheet) {
      problems.push(`${name}: ${count} sheets have ${printedPages} pages instead of ${count * pagesPerSheet}.`);
    }
    const shortened = blocks.filter(({ share }) => share < 100);
    for (const { character, block, isCut } of blocks) {
      if (isCut) {
        problems.push(`${name}: ${character} has no room for ${block}.`);
      }
    }
    for (const { character, block, share } of shortened) {
      if (mayShorten.every((state) => !character.endsWith(state))) {
        problems.push(`${name}: ${character} has only ${share}% of the texts in ${block}.`);
      }
    }
    const least = Math.min(100, ...shortened.map(({ share }) => share));
    console.log(
      `${name}: ${count} sheets, ${printedPages} pages, ${shortened.length} blocks with shortened texts, at least ${least}% of each text`,
    );
  }
  console.log(`The sheets are in ${relative(root, target)}/.`);
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await vite.close();
}
