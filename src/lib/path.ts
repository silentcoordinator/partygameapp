import { useSyncExternalStore } from 'react'

export const roomPath = (code: string) => `/j/${code}`

/** The room code in a link such as /j/BCDF, or undefined for every other page. */
export const codeInPath = (path: string) =>
  /^\/j\/([a-z]{4})\/?$/i.exec(path)?.[1].toUpperCase()

export function go(path: string) {
  history.pushState(null, '', path)
  dispatchEvent(new PopStateEvent('popstate'))
}

function subscribe(onChange: () => void) {
  addEventListener('popstate', onChange)
  return () => removeEventListener('popstate', onChange)
}
export const usePath = () =>
  useSyncExternalStore(subscribe, () => location.pathname)
