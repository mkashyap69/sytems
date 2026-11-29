import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Browser e2e that needs TypeScript sources of the workspace (services/api), so it runs under vitest.
export default defineConfig({
  root: path.resolve(__dirname, '..'),
  test: { include: ['e2e/sync.e2e.ts'], testTimeout: 300_000, hookTimeout: 300_000, fileParallelism: false },
});
