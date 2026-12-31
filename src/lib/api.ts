import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { GameState } from './state'

const REQUEST_TIMEOUT_MS = 10_000

let client: SupabaseClient | undefined
export function supabase() {
  client ??= createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  )
  return client
}

/** `code` is one of the game's error codes, `rate_limited`, or something unexpected. */
export class GameError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

async function call<T>(name: string, args: object): Promise<T> {
  const { data, error } = await supabase()
    .rpc(name, args)
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS))
  if (error) throw new GameError(error.message)
  return data as T
}

/** Signs in once. The saved session is what gives a refreshed phone its seat back. */
async function signIn() {
  const { auth } = supabase()
  const { data } = await auth.getSession()
  if (data.session) return
  const { error } = await auth.signInAnonymously()
  if (error)
    throw new GameError(error.status === 429 ? 'rate_limited' : error.message)
}

export interface Seat {
  room_id: string
  code: string
}

export async function createRoom(name: string) {
  await signIn()
  return call<Seat>('create_room', { p_name: name })
}

export async function joinRoom(code: string, name: string) {
  await signIn()
  return call<Seat>('join_room', { p_code: code, p_name: name })
}

export const getRoomState = (room: string) =>
  call<GameState>('get_room_state', { p_room: room })

export const startGame = (room: string) =>
  call<null>('start_game', { p_room: room })

export const removePlayer = (room: string, player: string) =>
  call<null>('remove_player', { p_room: room, p_player: player })
