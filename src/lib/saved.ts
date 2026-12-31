import type { Seat } from './api'

// Some private browsing modes refuse storage. The game still works, but a refresh loses the seat.
function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Nothing to do.
  }
}

/** The last room this phone sat down in. */
export function savedRoom(code: string) {
  const [savedCode, room] = read('seat')?.split(' ') ?? []
  return savedCode === code ? room : undefined
}
export const saveSeat = (seat: Seat) =>
  write('seat', `${seat.code} ${seat.room_id}`)
export const forgetSeat = () => write('seat', '')

export const savedName = () => read('name') ?? ''
export const saveName = (name: string) => write('name', name)
