import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tools/compendium/**/*.test.ts', 'tools/release/**/*.test.ts'],
  },
});
