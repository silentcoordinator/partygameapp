import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import pg from 'pg'
import { expect, inject } from 'vitest'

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

/** One simulated phone. `received` holds everything the server has sent it. */
export class Phone {
  readonly received: string[] = []
  readonly client: SupabaseClient
  id = ''

  constructor(readonly name: string) {
    this.client = createClient(inject('apiUrl'), inject('apiKey'), {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          const response = await fetch(input, init)
          this.received.push(await response.clone().text())
          return response
        },
      },
    })
  }

  async signIn() {
    const { error } = await this.client.auth.signInAnonymously()
    if (error) throw error
    return this
  }

  /** Calls a database function. Throws an Error whose message is the game's error code. */
  async call<T = unknown>(name: string, args: object = {}): Promise<T> {
    const { data, error } = await this.client.rpc(name, args)
    if (error) throw new Error(error.message)
    return data as T
  }

  state(room: string) {
    return this.call<GameState>('get_room_state', { p_room: room })
  }

  /** Listens on the room's private channel. Resolves to whether the server allowed it. */
  async listen(room: string): Promise<boolean> {
    await this.client.realtime.setAuth()
    return new Promise((resolve) => {
      this.client
        .channel(`room:${room}`, { config: { private: true } })
        .on('broadcast', { event: '*' }, (message) => {
          this.received.push(JSON.stringify(message))
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') resolve(true)
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
            resolve(false)
        })
    })
  }

  hangUp() {
    return this.client.realtime.disconnect()
  }
}

export interface Answers {
  own: string
  forge: string
  forgeId: string
}

/** A room full of phones, host first. */
export class Table {
  room = ''
  code = ''
  constructor(readonly phones: Phone[]) {}

  static async seat(count: number) {
    const table = new Table(
      Array.from({ length: count }, (_, i) => new Phone(`Player ${i + 1}`)),
    )
    await Promise.all(table.phones.map((phone) => phone.signIn()))
    const made = await table.host.call<{ room_id: string; code: string }>(
      'create_room',
      { p_name: table.host.name },
    )
    table.room = made.room_id
    table.code = made.code
    await Promise.all(table.phones.slice(1).map((phone) => table.join(phone)))
    await Promise.all(
      table.phones.map(async (phone) => {
        phone.id = (await phone.state(table.room)).me.id
      }),
    )
    return table
  }

  get host() {
    return this.phones[0]
  }

  join(phone: Phone) {
    return phone.call('join_room', { p_code: this.code, p_name: phone.name })
  }

  states() {
    return Promise.all(this.phones.map((phone) => phone.state(this.room)))
  }

  start() {
    return this.host.call('start_game', { p_room: this.room })
  }

  /** Every phone writes two answers that appear nowhere else, so a leak is easy to search for. */
  async write(phones = this.phones) {
    const answers = new Map<string, Answers>()
    await Promise.all(
      phones.map(async (phone) => {
        const { me } = await phone.state(this.room)
        const mine = {
          own: `own-${randomUUID()}`,
          forge: `forge-${randomUUID()}`,
          forgeId: me.forge_id!,
        }
        answers.set(phone.id, mine)
        await phone.call('submit_entry', {
          p_room: this.room,
          p_own: mine.own,
          p_forge: mine.forge,
        })
      }),
    )
    return answers
  }

  vote(phone: Phone, choice: string) {
    return phone.call('submit_vote', { p_room: this.room, p_choice: choice })
  }

  /** Asks to move on. Returns true if the game moved. */
  async advance({ skip = false, phone = this.host } = {}) {
    const { seq } = await phone.state(this.room)
    return phone.call<boolean>('advance_room', {
      p_room: this.room,
      p_seq: seq,
      p_skip: skip,
    })
  }

  async leave() {
    await Promise.all(this.phones.map((phone) => phone.hangUp()))
    await sql('delete from public.rooms where id = $1', [this.room])
  }
}

/** Direct database access, for looking behind the curtain and for making a timer run out. */
export async function sql<T extends pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString: inject('dbUrl') })
  await client.connect()
  try {
    return (await client.query<T>(text, values)).rows
  } finally {
    await client.end()
  }
}

export function runOutTheClock(room: string) {
  return sql(
    `update public.rooms set phase_ends_at = now() - interval '1 second' where id = $1`,
    [room],
  )
}

/** Works out the forgery from what the script wrote, without asking the server who did it. */
export function findForgery(answers: Map<string, Answers>, state: GameState) {
  const swapped = state.board!.filter(
    (card) => card.text !== answers.get(card.player_id)!.own,
  )
  expect(swapped).toHaveLength(1)
  const target = swapped[0].player_id
  const [forger, written] = [...answers].find(
    ([, answer]) => answer.forgeId === target,
  )!
  expect(swapped[0].text).toBe(written.forge)
  return { target, forger }
}
