import { afterAll, beforeAll, expect, test } from 'vitest'
import { Phone, sql, Table } from './support/table.ts'

let table: Table
const outsider = new Phone('Outsider')
const signedOut = new Phone('Signed out')

beforeAll(async () => {
  table = await Table.seat(4)
  await outsider.signIn()
  await table.start()
  await table.write()
})
afterAll(async () => {
  await outsider.hangUp()
  await table.leave()
})

test('phones cannot read or change any table directly', async () => {
  const tables = await sql<{ name: string }>(
    `select table_name as name from information_schema.tables where table_schema = 'public'`,
  )
  expect(tables.length).toBeGreaterThanOrEqual(10)
  for (const { name } of tables)
    for (const phone of [table.host, outsider, signedOut]) {
      const read = await phone.client.from(name).select('*')
      expect(read.data ?? [], `${phone.name} read ${name}`).toEqual([])
      const added = await phone.client.from(name).insert({})
      expect(added.error, `${phone.name} added to ${name}`).not.toBeNull()
    }
})

test('every table has row level security on', async () => {
  expect(
    await sql(
      `select relname from pg_class where relnamespace = 'public'::regnamespace
         and relkind in ('r', 'p') and not relrowsecurity`,
    ),
  ).toEqual([])
})

// New database functions are open to everyone by default. This fails if one is left open.
test('phones can only call the intended functions', async () => {
  const open = await sql<{ role: string; name: string }>(
    `select r.role, p.proname as name
     from pg_proc p cross join (values ('anon'), ('authenticated')) r (role)
     where p.pronamespace = 'public'::regnamespace
       and has_function_privilege(r.role, p.oid, 'execute')
     order by p.proname`,
  )
  expect(open.filter((f) => f.role === 'anon')).toEqual([])
  expect(open.map((f) => f.name)).toEqual([
    '_can_hear',
    'advance_room',
    'create_room',
    'get_room_state',
    'hide_answer',
    'join_room',
    'remove_player',
    'report_answer',
    'start_game',
    'submit_entry',
    'submit_vote',
  ])
})

test('someone outside the room gets nothing', async () => {
  const { room, host } = table
  await expect(outsider.state(room)).rejects.toThrow('not_in_room')
  await expect(
    outsider.call('advance_room', { p_room: room, p_seq: 1, p_skip: true }),
  ).rejects.toThrow('not_in_room')
  await expect(
    outsider.call('submit_vote', { p_room: room, p_choice: host.id }),
  ).rejects.toThrow('not_in_room')
  await expect(outsider.call('start_game', { p_room: room })).rejects.toThrow(
    'host_only',
  )
  await expect(
    outsider.call('remove_player', { p_room: room, p_player: host.id }),
  ).rejects.toThrow('host_only')
  expect(await outsider.listen(room)).toBe(false)
  await expect(signedOut.state(room)).rejects.toThrow('permission denied')
})
