import type { TestProject } from 'vitest/node'
import { localSupabase } from '../../support/local-supabase.ts'

declare module 'vitest' {
  interface ProvidedContext {
    apiUrl: string
    apiKey: string
    dbUrl: string
  }
}

export default function setup(project: TestProject) {
  const local = localSupabase()
  project.provide('apiUrl', local.API_URL)
  project.provide('apiKey', local.PUBLISHABLE_KEY)
  project.provide('dbUrl', local.DB_URL)
}
