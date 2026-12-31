import { execFileSync } from 'node:child_process'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  interface ProvidedContext {
    apiUrl: string
    apiKey: string
    dbUrl: string
  }
}

// The addresses always come from the local Supabase, so these tests can never touch the real project.
export default function setup(project: TestProject) {
  let status: Record<string, string>
  try {
    const out = execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    status = JSON.parse(out)
  } catch (cause) {
    throw new Error(
      'The local Supabase is not running. Run `npm run db:start` first.',
      { cause },
    )
  }
  for (const key of ['API_URL', 'PUBLISHABLE_KEY', 'DB_URL'])
    if (!status[key]) throw new Error(`supabase status did not return ${key}`)
  project.provide('apiUrl', status.API_URL)
  project.provide('apiKey', status.PUBLISHABLE_KEY)
  project.provide('dbUrl', status.DB_URL)
}
