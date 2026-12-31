import { computed, ref } from 'vue'

const STORAGE_KEY = 'ma_openrouter_api_key'

const sessionKey = ref<string | null>(null)
const isPromptVisible = ref(false)
const isValidating = ref(false)
let pendingResolve: ((key: string | null) => void) | null = null

// Reactive mirror of localStorage so hasKey stays in sync when the stored key is added/removed
function readStoredKey(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}
const storedKey = ref<string | null>(readStoredKey())

// Fires only when another window changed localStorage: the key was entered or
// removed in the detached Koppelingspaneel, or in the main window.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return
  storedKey.value = readStoredKey()
  if (!storedKey.value) sessionKey.value = null
})

// The env key is for local development only. Vite inlines env vars into the
// public JavaScript, so a production build must never read it: the DEV check
// makes the bundler drop the key from the bundle entirely.
function readEnvKey(): string | undefined {
  return import.meta.env.DEV
    ? (import.meta.env.VITE_OPENROUTER_API_KEY as string | undefined)
    : undefined
}

// Reactive mirror of the env var.
// In tests, call syncEnvKey() after vi.stubEnv() so hasKey reacts to the stub.
const envKeyRef = ref<string | undefined>(readEnvKey())

export function syncEnvKey(): void {
  envKeyRef.value = readEnvKey()
}

const hasKey = computed(() => {
  if (envKeyRef.value) return true
  if (storedKey.value) return true
  return !!sessionKey.value
})

export async function validateKey(key: string): Promise<'valid' | 'invalid' | 'unreachable'> {
  isValidating.value = true
  try {
    const response = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${key}` },
    })
    if (response.ok) return 'valid'
    if (response.status === 401 || response.status === 403) return 'invalid'
    return 'unreachable'
  } catch {
    return 'unreachable'
  } finally {
    isValidating.value = false
  }
}

export function useApiKey() {
  async function getKey(): Promise<string | null> {
    const envKey = readEnvKey()
    if (envKey) return envKey

    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) return stored
    } catch {
      // localStorage unavailable (e.g. private browsing) — fall through
    }

    if (sessionKey.value) return sessionKey.value

    isPromptVisible.value = true
    return new Promise((resolve) => {
      pendingResolve = resolve
    })
  }

  function provideKey(key: string): void {
    try {
      localStorage.setItem(STORAGE_KEY, key)
    } catch {
      // localStorage unavailable — key stored in session only
    }
    storedKey.value = key
    sessionKey.value = key
    isPromptVisible.value = false
    pendingResolve?.(key)
    pendingResolve = null
  }

  function cancel(): void {
    isPromptVisible.value = false
    pendingResolve?.(null)
    pendingResolve = null
  }

  function removeStoredKey(): void {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // localStorage unavailable — nothing to remove
    }
    storedKey.value = null
    sessionKey.value = null
  }

  return {
    getKey,
    provideKey,
    cancel,
    removeStoredKey,
    isPromptVisible,
    isValidating,
    validateKey,
    hasKey,
  }
}

export function resetApiKeyState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  storedKey.value = null
  sessionKey.value = null
  isPromptVisible.value = false
  isValidating.value = false
  pendingResolve = null
}
