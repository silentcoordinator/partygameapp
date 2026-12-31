import { useState } from 'react'
import { GAME } from '../config'
import { createRoom, joinRoom, type Seat } from '../lib/api'
import { go, roomPath } from '../lib/path'
import { saveName, savedName, saveSeat } from '../lib/saved'
import { useAction } from '../lib/useAction'
import { NameField } from './NameField'

export function Home() {
  const [name, setName] = useState(savedName)
  const [code, setCode] = useState('')
  const { busy, error, run } = useAction()
  const cleanName = name.trim()

  const enter = (getSeat: () => Promise<Seat>) =>
    run(async () => {
      const seat = await getSeat()
      saveName(cleanName)
      saveSeat(seat)
      go(roomPath(seat.code))
    })

  return (
    <main className="sheet">
      <h1 className="stamp">{GAME.name}</h1>
      <p className="tagline">{GAME.tagline}</p>
      <div className="form">
        <NameField value={name} onChange={setName} />
        <button
          disabled={busy || !cleanName}
          onClick={() => enter(() => createRoom(cleanName))}
        >
          Host a game
        </button>
        <p className="or">or join a friend’s</p>
        <form
          className="join-row"
          onSubmit={(event) => {
            event.preventDefault()
            if (code.length === 4 && cleanName)
              void enter(() => joinRoom(code, cleanName))
          }}
        >
          <label className="field">
            Room code
            <input
              className="code-input"
              value={code}
              onChange={(event) =>
                setCode(
                  event.target.value
                    .replace(/[^a-z]/gi, '')
                    .slice(0, 4)
                    .toUpperCase(),
                )
              }
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
            />
          </label>
          <button disabled={busy || !cleanName || code.length < 4}>Join</button>
        </form>
        <p className="error" role="alert">
          {error}
        </p>
      </div>
    </main>
  )
}
