import { codeInPath, usePath } from './lib/path'
import { Home } from './screens/Home'
import { Room } from './screens/Room'

export function App() {
  const code = codeInPath(usePath())
  return code ? <Room key={code} code={code} /> : <Home />
}
