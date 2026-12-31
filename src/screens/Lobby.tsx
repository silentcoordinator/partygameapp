import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { removePlayer, startGame } from '../lib/api'
import { roomPath } from '../lib/path'
import type { GameState } from '../lib/state'
import { useAction } from '../lib/useAction'

const MIN_PLAYERS = 4

export function Lobby({ room, state }: { room: string; state: GameState }) {
  const { code, players, me } = state
  const [removing, setRemoving] = useState<string>()
  const { busy, error, run } = useAction()
  const missing = MIN_PLAYERS - players.length
  const host = players.find((player) => player.is_host)

  return (
    <div className="lobby">
      <h1 className="code" aria-label={`Room code ${code.split('').join(' ')}`}>
        {code}
      </h1>
      <QRCodeSVG
        className="qr"
        value={location.origin + roomPath(code)}
        marginSize={4}
        level="M"
        title={`QR code to join room ${code}`}
      />
      <p className="note">
        Scan to join, or enter the code at <strong>{location.host}</strong>
      </p>

      <h2>Players ({players.length})</h2>
      <ul className="players">
        {players.map((player) => (
          <li key={player.id}>
            {removing === player.id ? (
              <>
                <span>Remove {player.name}? They can’t come back.</span>
                <span className="choices">
                  <button
                    className="small danger"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await removePlayer(room, player.id)
                        setRemoving(undefined)
                      })
                    }
                  >
                    Remove
                  </button>
                  <button
                    className="small quiet"
                    onClick={() => setRemoving(undefined)}
                  >
                    Keep
                  </button>
                </span>
              </>
            ) : (
              <>
                <span>
                  <strong>{player.name}</strong>
                  {player.id === me.id && ' (you)'}
                  {player.is_host && ' · host'}
                </span>
                {me.is_host && player.id !== me.id && (
                  <button
                    className="small quiet"
                    aria-label={`Remove ${player.name}`}
                    onClick={() => setRemoving(player.id)}
                  >
                    Remove
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      <p className="note" role="status">
        {missing > 0
          ? `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}.`
          : me.is_host
            ? 'Start when everyone’s here.'
            : `Waiting for ${host?.name ?? 'the host'} to start.`}
      </p>
      {me.is_host && (
        <button
          disabled={busy || missing > 0}
          onClick={() => run(() => startGame(room))}
        >
          Start the game
        </button>
      )}
      <p className="error" role="alert">
        {error}
      </p>
    </div>
  )
}
