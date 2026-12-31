import { useEffect, useState } from 'react'
import { GameError, getRoomState, supabase } from './api'
import type { GameState } from './state'

const POLL_MS = 4000

/**
 * Keeps this phone's copy of the game up to date. A live message only means "something changed",
 * so every update is a fresh fetch. Calls `onGone` if this phone no longer has a seat.
 */
export function useRoom(room: string, onGone: () => void) {
  const [state, setState] = useState<GameState>()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let stopped = false
    let live = false
    let fetching = false
    let again = false
    let failed = false

    // One fetch at a time, so an older answer can't arrive after a newer one.
    async function refresh() {
      if (fetching) {
        again = true
        return
      }
      fetching = true
      do {
        again = false
        try {
          const next = await getRoomState(room)
          if (stopped) return
          setState((old) => (old && next.seq < old.seq ? old : next))
          setOffline(false)
        } catch (error) {
          if (stopped) return
          if (error instanceof GameError && error.code === 'not_in_room') {
            onGone()
            return
          }
          setOffline(true)
          failed = true
          break
        }
        failed = false
      } while (again)
      fetching = false
    }

    const poll = setInterval(() => {
      if (!live || failed) void refresh()
    }, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onOnline = () => void refresh()
    document.addEventListener('visibilitychange', onVisible)
    addEventListener('online', onOnline)

    async function listen() {
      await supabase().realtime.setAuth()
      if (stopped) return
      supabase()
        .channel(`room:${room}`, { config: { private: true } })
        .on('broadcast', { event: 'state' }, () => void refresh())
        .subscribe((status) => {
          live = status === 'SUBSCRIBED'
          // Catch up on anything missed while not listening.
          if (live && !stopped) void refresh()
        })
    }
    void refresh()
    // If this fails, polling carries on without the live connection.
    listen().catch(() => {})

    return () => {
      stopped = true
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      removeEventListener('online', onOnline)
      void supabase().removeAllChannels()
    }
  }, [room, onGone])

  return { state, offline }
}
