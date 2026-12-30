import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { createViteServer } from 'vitest/node';

const root = join(import.meta.dirname, '../..');
const target = join(import.meta.dirname, 'obj/requests.ndjson');
const listTarget = join(import.meta.dirname, 'obj/offered.ndjson');

const started = performance.now();
const vite = await createViteServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { engineRequests } = (await vite.ssrLoadModule('/tools/engine/requests.ts')) as typeof import('./requests');
  mkdirSync(dirname(target), { recursive: true });
  const file = openSync(target, 'w');
  const listFile = openSync(listTarget, 'w');
  // Why: thousands of requests share a few long lists, so each request names the line of its lists.
  const lines = new Map<readonly string[], number>();
  const lineOf = (ids: readonly string[]) => {
    const line = lines.get(ids) ?? lines.size;
    if (line === lines.size) {
      lines.set(ids, line);
      writeSync(listFile, `${JSON.stringify(ids)}\n`);
    }
    return line;
  };
  let count = 0;
  for (const { offered, ...request } of engineRequests()) {
    const lists = offered && Object.fromEntries(Object.entries(offered).map(([key, ids]) => [key, lineOf(ids)]));
    writeSync(file, `${JSON.stringify({ ...request, offered: lists })}\n`);
    count++;
  }
  closeSync(file);
  closeSync(listFile);
  console.log(`Wrote ${count} requests in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
} finally {
  await vite.close();
}
