import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteDB } from 'idb'
import {
  _closeDB,
  getVersioned,
  isStorageAvailable,
  requestPersistentStorage,
  setVersioned,
} from '../localBackend'

beforeEach(async () => {
  _closeDB()
  await deleteDB('mapping-assistent')
})

describe('getVersioned', () => {
  it('returns data null and rev "" when the key is absent', async () => {
    const result = await getVersioned('k-missing')
    expect(result).toEqual({ rev: '', updatedAt: 0, data: null })
  })

  it('reads back the envelope written by setVersioned', async () => {
    const written = await setVersioned('k-read', [1, 2, 3])
    const read = await getVersioned<number[]>('k-read')
    expect(read.data).toEqual([1, 2, 3])
    expect(read.rev).toBe(written.rev)
  })

  it('wraps a legacy raw value (non-envelope) with rev ""', async () => {
    const { openDB } = await import('idb')
    const raw = await openDB('mapping-assistent', 1, {
      upgrade(d) {
        d.createObjectStore('kv')
      },
    })
    await raw.put('kv', [9, 9], 'k-legacy')
    raw.close()

    const result = await getVersioned<number[]>('k-legacy')
    expect(result.data).toEqual([9, 9])
    expect(result.rev).toBe('')
  })
})

describe('getVersioned when storage is broken', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('rejects instead of pretending there is no data', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('blocked')
      },
    })
    await expect(getVersioned('k-any')).rejects.toThrow('blocked')
  })
})

describe('requestPersistentStorage', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubStorage(persisted: boolean, granted: boolean) {
    const persist = vi.fn<() => Promise<boolean>>().mockResolvedValue(granted)
    vi.stubGlobal('navigator', {
      storage: { persisted: () => Promise.resolve(persisted), persist },
    })
    return persist
  }

  it('asks the browser and returns its answer', async () => {
    const persist = stubStorage(false, true)
    expect(await requestPersistentStorage()).toBe(true)
    expect(persist).toHaveBeenCalledOnce()
  })

  it('does not ask again when storage is already persistent', async () => {
    const persist = stubStorage(true, true)
    expect(await requestPersistentStorage()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('returns false when the browser does not support it', async () => {
    vi.stubGlobal('navigator', {})
    expect(await requestPersistentStorage()).toBe(false)
  })
})

describe('setVersioned', () => {
  it('writes a versioned envelope and returns it', async () => {
    const env = await setVersioned('k-write', { foo: 'bar' })
    expect(env.data).toEqual({ foo: 'bar' })
    expect(env.rev).toBeTruthy()
    expect(env.updatedAt).toBeGreaterThan(0)
  })

  it('generates a unique rev on each write', async () => {
    const a = await setVersioned('k-rev', { v: 1 })
    const b = await setVersioned('k-rev', { v: 1 })
    expect(b.rev).not.toBe(a.rev)
  })
})

describe('isStorageAvailable', () => {
  it('returns true in a normal test environment', async () => {
    expect(await isStorageAvailable()).toBe(true)
  })
})
