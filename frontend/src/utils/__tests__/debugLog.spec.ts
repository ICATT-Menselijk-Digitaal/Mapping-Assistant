import { afterEach, describe, expect, it, vi } from 'vitest'
import { debugLog } from '../debugLog'

afterEach(() => {
  window.history.replaceState({}, '', '/')
  vi.restoreAllMocks()
})

describe('debugLog', () => {
  it.each([
    ['/?debug=1', 1],
    ['/', 0],
    ['/?debug=true', 0],
  ])('at %s logs %i time(s)', (url, times) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    window.history.replaceState({}, '', url)
    debugLog('message', { a: 1 })
    expect(log).toHaveBeenCalledTimes(times)
  })
})
