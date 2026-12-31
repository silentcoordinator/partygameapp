import { expect } from 'vitest'
import type { GameState } from '../../../src/lib/state.ts'
import type { Answers, Phone } from './table.ts'

// If you add a field to get_room_state, add it here only after checking it gives nothing away.
const STATE_KEYS =
  'board code game me phase_ends_at players prompt ready reveal round seq server_now status total_rounds'
const ME_KEYS = 'forge_id id is_host playing role submitted vote'
const PLAYER_KEYS = 'done id is_host name playing score'
const CARD_KEYS = 'hidden player_id text'
const keys = (value: object) => Object.keys(value).sort().join(' ')

/** Before the reveal, everything outside `me` must be identical on every phone. */
export function expectNothingGivenAway(
  states: GameState[],
  secret?: { target: string; forger: string },
) {
  const shared = states.map((state) => ({
    ...state,
    me: null,
    server_now: null,
  }))
  for (const state of shared) expect(state).toEqual(shared[0])

  for (const state of states) {
    expect(keys(state)).toBe(STATE_KEYS)
    expect(keys(state.me)).toBe(ME_KEYS)
    for (const player of state.players) expect(keys(player)).toBe(PLAYER_KEYS)
    for (const card of state.board ?? []) expect(keys(card)).toBe(CARD_KEYS)
    expect(state.reveal).toBeNull()
    expect(state.me.role).toBe(
      state.me.id === secret?.target
        ? 'forged'
        : state.me.id === secret?.forger
          ? 'forger'
          : null,
    )
    if (state.status !== 'writing') expect(state.me.forge_id).toBeNull()
  }
}

/** Searches every byte a phone has been sent for answers it must not have seen yet. */
export function expectNoSecretText(
  phones: Phone[],
  answers: Map<string, Answers>,
  board: GameState['board'],
) {
  const allowed = new Set((board ?? []).map((card) => card.text))
  const secrets = [...answers.values()]
    .flatMap((answer) => [answer.own, answer.forge])
    .filter((text) => !allowed.has(text))
  expect(secrets).toHaveLength(answers.size * 2 - allowed.size)
  for (const phone of phones) {
    const everything = phone.received.join('\n')
    for (const secret of secrets)
      expect(everything.includes(secret), `${phone.name} saw ${secret}`).toBe(
        false,
      )
  }
}
