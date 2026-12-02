import { defineConfig } from 'vitest/config';

// Unit tests see English: the setup file registers every English namespace, as the app does as its chunks load.
export default defineConfig({ test: { setupFiles: ['./features/i18n/test-setup.ts'], exclude: ['node_modules/**', 'e2e/**', 'dist*/**'] } });
