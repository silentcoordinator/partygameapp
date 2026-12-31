import { expect, test } from 'vitest'
import { codeInPath } from './path'

test.each([
  ['/j/BCDF', 'BCDF'],
  ['/j/bcdf/', 'BCDF'],
  ['/', undefined],
  ['/j/BCD', undefined],
  ['/j/BCDFG', undefined],
  ['/j/BC1F', undefined],
])('%s holds the code %s', (path, code) => {
  expect(codeInPath(path)).toBe(code)
})
