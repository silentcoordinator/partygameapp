import { defineConfig } from 'vitest/config'

// Needs the local Supabase: `npm run db:start` first.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/engine/**/*.test.ts'],
    globalSetup: 'tests/engine/support/setup.ts',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
