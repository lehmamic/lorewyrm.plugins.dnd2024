import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { createViteServer } from 'vitest/node';

const root = join(import.meta.dirname, '../..');
const target = join(import.meta.dirname, 'obj/requests.ndjson');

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
  let count = 0;
  for (const request of engineRequests()) {
    writeSync(file, `${JSON.stringify(request)}\n`);
    count++;
  }
  closeSync(file);
  console.log(`Wrote ${count} requests in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
} finally {
  await vite.close();
}
