import { defineConfig } from 'vitest/config';

/** Opt-in live suite against a running dev stack: `npm run test:live`. */
export default defineConfig({
  test: {
    include: ['test/live/**/*.test.ts'],
    environment: 'node',
  },
});
