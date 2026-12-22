import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative addresses, so the built site works from any folder.
const base = process.env.BASE_PATH ?? './';

export default defineConfig({
  base: base.endsWith('/') ? base : `${base}/`,
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
