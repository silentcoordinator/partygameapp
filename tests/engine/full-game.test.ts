import { afterAll, beforeAll, expect, test } from 'vitest'
import { expectNoSecretText, expectNothingGivenAway } from './support/leaks.ts'
import { scoreRound } from './support/score.ts'
import { findForgery, Phone, sql, Table } from './support/table.ts'

let table: Table
const watcher = new Phone('Watcher')

beforeAll(async () => {
  table = await Table.seat(6)
  const allowed = await Promise.all(
    table.phones.map((phone) => phone.listen(table.room)),
  )
  expect(allowed).toEqual(Array(6).fill(true))
})
afterAll(() => table.leave())

test('six players finish a game, the scores add up and no secret gets out', async () => {
  const { phones, room, host } = table
  const totals = new Map(phones.map((phone) => [phone.id, 0]))
  const prompts = new Set<string>()
  const targets = new Set<string>()
  await table.start()

  for (let round = 1; round <= 4; round++) {
    // Write
    let states = await table.states()
    expect(states[0]).toMatchObject({ status: 'writing', round, ready: false })
    expectNothingGivenAway(states)
    prompts.add(states[0].prompt!)
    // Everyone imitates exactly one friend, and never themselves.
    expect(new Set(states.map((s) => s.me.forge_id)).size).toBe(6)
    for (const { me } of states) expect(me.forge_id).not.toBe(me.id)

    const answers = await table.write()
    states = await table.states()
    expect(states[0]).toMatchObject({ status: 'writing', ready: true })
    expectNothingGivenAway(states)
    expectNoSecretText(phones, answers, null)

    // Someone who arrives in the last round watches, and must learn nothing either.
    if (round === 4) {
      await watcher.signIn()
      await table.join(watcher)
      expect(await watcher.listen(room)).toBe(true)
    }
    const everyone = round === 4 ? [...phones, watcher] : phones

    // Vote
    expect(await table.advance()).toBe(true)
    states = await Promise.all(everyone.map((phone) => phone.state(room)))
    expect(states[0].status).toBe('voting')
    const secret = findForgery(answers, states[0])
    targets.add(secret.target)
    expectNothingGivenAway(states, secret)
    expectNoSecretText(everyone, answers, states[0].board)

    const votes = new Map<string, string>()
    const others = phones
      .map((phone) => phone.id)
      .filter((id) => id !== secret.target && id !== secret.forger)
    // Round 1 fools nobody, round 4 fools three people, the rest fall in between.
    others.forEach((id, i) =>
      votes.set(id, i < round - 1 ? secret.forger : secret.target),
    )
    votes.set(secret.forger, secret.target)
    votes.set(secret.target, round % 2 ? secret.forger : others[0])
    for (const phone of phones) {
      await expect(table.vote(phone, phone.id)).rejects.toThrow('bad_choice')
      await table.vote(phone, votes.get(phone.id)!)
      states = await Promise.all(everyone.map((p) => p.state(room)))
      expectNothingGivenAway(states, secret)
    }
    if (round === 4)
      await expect(table.vote(watcher, host.id)).rejects.toThrow('not_now')
    for (const player of states[0].players)
      expect(player.score).toBe(totals.get(player.id) ?? 0)
    expect(states[0].ready).toBe(true)
    // The last look at everything received before the reveal, live messages and errors included.
    expectNoSecretText(everyone, answers, states[0].board)

    // Reveal
    expect(await table.advance()).toBe(true)
    const shown = await host.state(room)
    expect(shown.status).toBe('reveal')
    expect(shown.reveal).toMatchObject({
      target_id: secret.target,
      forger_id: secret.forger,
      real_text: answers.get(secret.target)!.own,
    })
    expect(new Map(shown.reveal!.votes.map((v) => [v.by, v.for]))).toEqual(
      votes,
    )
    expect(shown.reveal!.other_forgeries.map((f) => f.text).sort()).toEqual(
      [...answers]
        .filter(([id]) => id !== secret.forger)
        .map(([, answer]) => answer.forge)
        .sort(),
    )
    for (const [id, points] of scoreRound(secret.target, secret.forger, votes))
      totals.set(id, totals.get(id)! + points)
    for (const player of shown.players)
      expect(player.score, `${player.name}, round ${round}`).toBe(
        totals.get(player.id) ?? 0,
      )
    expect(await table.advance({ skip: true })).toBe(true)
  }

  const end = await host.state(room)
  expect(end.status).toBe('finished')
  expect(Object.fromEntries(end.players.map((p) => [p.id, p.score]))).toEqual({
    ...Object.fromEntries(totals),
    [(await watcher.state(room)).me.id]: 0,
  })
  expect(prompts.size).toBe(4)
  expect(targets.size).toBe(4)

  // Live messages really arrived, and say nothing but "something changed".
  await expect
    .poll(() => phones.every((p) => liveMessages(p).length > 0))
    .toBe(true)
  for (const phone of [...phones, watcher])
    for (const message of liveMessages(phone)) {
      expect(message.event).toBe('state')
      expect(
        Object.keys(message.payload).filter((key) => key !== 'id'),
      ).toEqual(['seq'])
    }
  expect(
    await sql('select 1 from public.game_log where room_id = $1', [room]),
  ).toHaveLength(1)
  await watcher.hangUp()

  // Play again
  await table.start()
  const again = await host.state(room)
  expect(again).toMatchObject({ status: 'writing', game: 2, round: 1 })
  expect(again.players.map((p) => p.score)).toEqual(Array(7).fill(0))
})

function liveMessages(phone: Phone) {
  return phone.received
    .filter((text) => text.includes('"type":"broadcast"'))
    .map(
      (text) =>
        JSON.parse(text) as { event: string; payload: Record<string, unknown> },
    )
}
