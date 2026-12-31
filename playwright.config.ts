import { defineConfig, devices } from '@playwright/test'
import { localSupabase } from './tests/support/local-supabase.ts'

// Workers load this file too, but only the main process starts the web server.
const isWorker = process.env.TEST_WORKER_INDEX !== undefined
const local = isWorker ? undefined : localSupabase()

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: local && {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    // These win over .env.production, so the tested build talks to the local Supabase.
    env: {
      VITE_SUPABASE_URL: local.API_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY,
    },
    // Never reuse a server: it might have been built for the real project.
    reuseExistingServer: false,
  },
})
