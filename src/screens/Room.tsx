import { useCallback, useState } from 'react'
import { forgetSeat, savedRoom, saveSeat } from '../lib/saved'
import { useRoom } from '../lib/useRoom'
import { Join } from './Join'
import { Lobby } from './Lobby'

/** Shows the room to phones with a seat, and asks everyone else for a name. */
export function Room({ code }: { code: string }) {
  const [room, setRoom] = useState(() => savedRoom(code))
  const [notice, setNotice] = useState('')

  const onGone = useCallback(() => {
    forgetSeat()
    setRoom(undefined)
    setNotice('You’re not in this room. It closed, or the host removed you.')
  }, [])

  if (room) return <SeatedRoom room={room} onGone={onGone} />
  return (
    <Join
      code={code}
      notice={notice}
      onSeated={(seat) => {
        saveSeat(seat)
        setRoom(seat.room_id)
      }}
    />
  )
}

function SeatedRoom({ room, onGone }: { room: string; onGone: () => void }) {
  const { state, offline } = useRoom(room, onGone)
  return (
    <main className="sheet">
      {offline && (
        <p className="error" role="status">
          Can’t reach the game. Trying again…
        </p>
      )}
      {!state && !offline && <p className="tagline">Finding your seat…</p>}
      {state?.status === 'lobby' && <Lobby room={room} state={state} />}
      {/* Milestone 4 replaces this with the write, vote and reveal screens. */}
      {state && state.status !== 'lobby' && (
        <>
          <h1 className="stamp">Started</h1>
          <p className="tagline">
            Everyone’s in. The rounds aren’t built yet, so this is as far as the
            game goes for now.
          </p>
        </>
      )}
    </main>
  )
}
