import { GameError } from './api'

const MESSAGES: Record<string, string> = {
  room_not_found: 'No room has that code. Check the letters and try again.',
  room_full: 'That room is full.',
  name_taken: 'Someone in that room already has that name. Try another.',
  removed_by_host: 'The host removed you from that room.',
  need_4_players: 'You need at least 4 players to start.',
  host_only: 'Only the host can do that.',
  no_free_code: 'Every room code is taken right now. Try again in a minute.',
  rate_limited:
    'Too many new players from this Wi-Fi in the last hour. Try mobile data instead.',
}

export function friendlyMessage(error: unknown) {
  return (
    (error instanceof GameError && MESSAGES[error.code]) ||
    'That didn’t work. Check your connection and try again.'
  )
}
