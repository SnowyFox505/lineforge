import { expect, it } from 'vitest'
import { fullHeight } from './appHeight'

it('fills the strip of the status bar that iOS leaves out, and nothing else', () => {
  expect(fullHeight(393, 852, 393, 793, 59)).toBe(852)
  expect(fullHeight(393, 852, 393, 852, 59)).toBeNull()
  // the keyboard is open
  expect(fullHeight(393, 852, 393, 500, 59)).toBeNull()
  // turned sideways, or half of an iPad's screen
  expect(fullHeight(393, 852, 852, 393, 0)).toBeNull()
  expect(fullHeight(1024, 1366, 507, 1342, 24)).toBeNull()
})
