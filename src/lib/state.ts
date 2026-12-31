/** What `get_room_state` returns: everything this phone is allowed to know. */
export type Status = 'lobby' | 'writing' | 'voting' | 'reveal' | 'finished'

export interface GameState {
  code: string
  status: Status
  seq: number
  game: number
  round: number
  total_rounds: number
  server_now: string
  phase_ends_at: string | null
  ready: boolean
  prompt: string | null
  me: {
    id: string
    is_host: boolean
    playing: boolean
    forge_id: string | null
    submitted: boolean | null
    role: 'forged' | 'forger' | null
    vote: string | null
  }
  players: {
    id: string
    name: string
    score: number
    is_host: boolean
    playing: boolean
    done: boolean | null
  }[]
  board: { player_id: string; hidden: boolean; text: string | null }[] | null
  reveal: {
    target_id: string
    forger_id: string
    real_text: string
    votes: { by: string; for: string }[]
    other_forgeries: { by: string; as: string; text: string }[]
  } | null
}
