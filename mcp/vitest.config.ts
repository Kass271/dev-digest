import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // test/live needs a running dev stack (and may cost money): only `npm run test:live` runs it.
    exclude: [...configDefaults.exclude, 'test/live/**'],
    environment: 'node',
  },
});
