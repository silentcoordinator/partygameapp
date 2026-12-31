import { useState } from 'react'
import { GAME } from '../config'
import { joinRoom, type Seat } from '../lib/api'
import { go } from '../lib/path'
import { saveName, savedName } from '../lib/saved'
import { useAction } from '../lib/useAction'
import { NameField } from './NameField'

interface Props {
  code: string
  notice: string
  onSeated: (seat: Seat) => void
}

/** Where the QR code lands. */
export function Join({ code, notice, onSeated }: Props) {
  const [name, setName] = useState(savedName)
  const { busy, error, run } = useAction()
  const cleanName = name.trim()

  return (
    <main className="sheet">
      <h1 className="stamp">{GAME.name}</h1>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (cleanName)
            void run(async () => {
              const seat = await joinRoom(code, cleanName)
              saveName(cleanName)
              onSeated(seat)
            })
        }}
      >
        <p className="tagline">
          Join room <strong>{code}</strong>
        </p>
        <NameField value={name} onChange={setName} />
        <button disabled={busy || !cleanName}>
          {busy ? 'Joining…' : 'Join'}
        </button>
        <p className="error" role="alert">
          {error || notice}
        </p>
        <button type="button" className="quiet" onClick={() => go('/')}>
          Use a different code
        </button>
      </form>
    </main>
  )
}
