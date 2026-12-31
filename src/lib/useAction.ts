import { useState } from 'react'
import { friendlyMessage } from './messages'

/** Runs one server request at a time and keeps a friendly message if it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(friendlyMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
