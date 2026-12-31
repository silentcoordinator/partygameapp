import { afterEach, describe, expect, test } from 'vitest'
import {
  findForgery,
  Phone,
  runOutTheClock,
  sql,
  Table,
} from './support/table.ts'

let table: Table
afterEach(() => table.leave())

const seat = async (count: number) => (table = await Table.seat(count))

test('the starter deck has its 40 questions', async () => {
  await seat(1)
  const rows = await sql<{ id: string }>(
    `select id from public.prompts where deck_id = 'starter' and active order by id`,
  )
  expect(rows.map((row) => row.id)).toEqual(
    Array.from(
      { length: 40 },
      (_, i) => `starter-${String(i + 1).padStart(2, '0')}`,
    ),
  )
})

test('only the host can start, and only with four players', async () => {
  await seat(3)
  await expect(table.start()).rejects.toThrow('need_4_players')
  const fourth = await new Phone('Player 4').signIn()
  await table.join(fourth)
  await expect(
    fourth.call('start_game', { p_room: table.room }),
  ).rejects.toThrow('host_only')
  await table.start()
  expect((await fourth.state(table.room)).status).toBe('writing')
})

test('a full room, a taken name and a wrong code are refused', async () => {
  await seat(8)
  const extra = await new Phone('Player 9').signIn()
  await expect(table.join(extra)).rejects.toThrow('room_full')
  await expect(
    extra.call('join_room', { p_code: 'AAAA', p_name: 'Lost' }),
  ).rejects.toThrow('room_not_found')
  await table.host.call('remove_player', {
    p_room: table.room,
    p_player: table.phones[7].id,
  })
  await expect(table.join(table.phones[7])).rejects.toThrow('removed_by_host')
  await expect(
    extra.call('join_room', { p_code: table.code, p_name: 'pLAYER 2' }),
  ).rejects.toThrow('name_taken')
  await table.join(extra)
})

test('joining twice keeps the same seat', async () => {
  await seat(4)
  await table.join(table.phones[2])
  const state = await table.phones[2].state(table.room)
  expect(state.me.id).toBe(table.phones[2].id)
  expect(state.players).toHaveLength(4)
})

test('nothing moves before the timer runs out, and then it does', async () => {
  await seat(4)
  await table.start()
  await table.write(table.phones.slice(0, 3))
  expect(await table.advance()).toBe(false)
  expect(await table.advance({ skip: true })).toBe(false)
  await runOutTheClock(table.room)
  expect(await table.advance({ phone: table.phones[3] })).toBe(true)
  const state = await table.host.state(table.room)
  expect(state.status).toBe('voting')
  const late = state.board!.find((c) => c.player_id === table.phones[3].id)!
  expect(late.text).toBeNull()

  // Only the host can cut the vote short.
  expect(await table.advance({ phone: table.phones[1], skip: true })).toBe(
    false,
  )
  expect(await table.advance({ skip: true })).toBe(true)
})

test('a round with no answers is skipped without a forgery', async () => {
  await seat(4)
  await table.start()
  await runOutTheClock(table.room)
  expect(await table.advance()).toBe(true)
  expect(await table.host.state(table.room)).toMatchObject({
    status: 'reveal',
    board: null,
    reveal: null,
  })
})

describe('leaving mid-vote', () => {
  test.each(['target', 'forger'] as const)(
    'the round is cancelled when the %s goes',
    async (role) => {
      await seat(5)
      await table.start()
      const answers = await table.write()
      await table.advance()
      const secret = findForgery(answers, await table.host.state(table.room))
      const leaver = table.phones.find((p) => p.id === secret[role])!
      await leaver.call('remove_player', {
        p_room: table.room,
        p_player: leaver.id,
      })
      const left = table.phones.find((p) => p !== leaver)!
      const state = await left.state(table.room)
      expect(state).toMatchObject({ status: 'reveal', board: null })
      expect(state.players.map((p) => p.score)).toEqual([0, 0, 0, 0])
      expect(state.players.filter((p) => p.is_host)).toHaveLength(1)
    },
  )
})

test('eight phones acting at the same instant move the game exactly once', async () => {
  await seat(8)
  const { phones, room } = table
  await table.start()
  for (let round = 1; round <= 4; round++) {
    const answers = await table.write()
    for (const phase of ['writing', 'voting', 'reveal']) {
      if (phase === 'voting')
        await Promise.all(
          phones.map((p, i) => table.vote(p, phones[(i + 1) % 8].id)),
        )
      if (phase === 'reveal') await runOutTheClock(room)
      const before = await table.host.state(room)
      expect(before.status).toBe(phase)
      if (phase === 'voting') findForgery(answers, before)
      const moved = await Promise.all(
        phones.map((p) =>
          p.call<boolean>('advance_room', { p_room: room, p_seq: before.seq }),
        ),
      )
      expect(moved.filter(Boolean)).toHaveLength(1)
      expect((await table.host.state(room)).seq).toBe(before.seq + 1)
    }
  }
  expect((await table.host.state(room)).status).toBe('finished')
})
