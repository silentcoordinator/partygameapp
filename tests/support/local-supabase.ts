import { execFileSync } from 'node:child_process'

const KEYS = ['API_URL', 'PUBLISHABLE_KEY', 'DB_URL'] as const

/** Addresses of the local Supabase. Tests only get them from here, so they can never touch the real project. */
export function localSupabase() {
  let status: Record<(typeof KEYS)[number], string>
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
  for (const key of KEYS)
    if (!status[key]) throw new Error(`supabase status did not return ${key}`)
  return status
}
