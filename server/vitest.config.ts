import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    globalSetup: ['./tests/globalSetup.ts'],
    env: {
      DATABASE_URL: 'file:./test.db',
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
    },
    // Test files share one SQLite database, so run them one at a time.
    singleThread: true,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
