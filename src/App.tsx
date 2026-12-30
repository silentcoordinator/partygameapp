import { GAME } from './config'

export function App() {
  return (
    <main className="sheet">
      <h1 className="stamp">{GAME.name}</h1>
      <p className="tagline">{GAME.tagline}</p>
      <p className="note">Not playable yet. Rooms and rounds come next.</p>
    </main>
  )
}
