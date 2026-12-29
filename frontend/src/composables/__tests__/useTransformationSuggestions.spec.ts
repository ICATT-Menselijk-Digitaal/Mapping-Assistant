import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useTransformationSuggestions } from '../useTransformationSuggestions'
import { useMappings } from '../useMappings'
import type { SchemaField } from '@/types'

function field(overrides: Partial<SchemaField> = {}): SchemaField {
  return {
    id: crypto.randomUUID(),
    name: 'field',
    path: 'field',
    dataType: 'string',
    required: false,
    ...overrides,
  }
}

function makeApiResponse(content: string): Response {
  return {
    ok: true,
    json: () => Promise.resolve({ choices: [{ message: { content } }] }),
  } as unknown as Response
}

const srcLong = field({
  id: 'src',
  name: 'omschrijving',
  dataType: 'string',
  maxLength: 200,
  required: false,
})
const tgtShort = field({
  id: 'tgt',
  name: 'label',
  dataType: 'string',
  maxLength: 50,
  required: false,
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('useTransformationSuggestions — generateSuggestion', () => {
  // Scenario: AI Suggestie generates a rule covering all detected mismatches
  it('offers the generated rule as a proposal, without adding it to the coupling', async () => {
    const payload = JSON.stringify({
      expression: '$substring($, 0, 47) & "..."',
      label: 'Afkappen',
      explanation: 'Kap de tekst af op 47 tekens.',
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeApiResponse(payload)))

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    const rules = mappingsStore.mappings.find((m) => m.id === mapping.id)!.transformations
    expect(rules).toHaveLength(0)
    expect(store.proposals[mapping.id]).toEqual(JSON.parse(payload))
    expect(store.errors[mapping.id]).toBeUndefined()

    store.discardProposal(mapping.id)
    expect(store.proposals[mapping.id]).toBeUndefined()
  })

  async function promptFor(
    source: SchemaField | null,
    instruction?: string,
    current?: string,
  ): Promise<string> {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue({ ok: false } as unknown as Response)
    vi.stubGlobal('fetch', fetchSpy)
    const store = useTransformationSuggestions()
    await store.generateSuggestion('m1', source, tgtShort, current, undefined, instruction)
    const body = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string) as {
      messages: Array<{ content: string }>
    }
    return body.messages[0]!.content
  }

  it("adds the user's instruction to the prompt, and only when there is one", async () => {
    const wish = 'Als de datum leeg is, vul dan de datum van vandaag in'
    expect(await promptFor(srcLong, `  ${wish}  `)).toContain(
      `Instructie van de gebruiker (volg deze; gaat voor op je eigen inschatting):\n${wish}\n`,
    )
    expect(await promptFor(srcLong, '   ')).not.toContain('Instructie van de gebruiker')
  })

  it('tells the AI how to refer to a source field with special characters', async () => {
    expect(await promptFor(field({ path: 'zaak.zaak-type' }))).toContain('zaak.`zaak-type`')
  })

  it('tells the AI which fixed values a field accepts', async () => {
    expect(await promptFor(field({ enumValues: ['open', 'dicht'] }))).toContain(
      'alleen deze waarden: ["open","dicht"]',
    )
  })

  it('can write a value for a target without a source field', async () => {
    const prompt = await promptFor(null, 'de datum van vandaag')
    expect(prompt).toContain('Bronveld: geen')
    expect(prompt).toContain('Standaardwaarde vereist')
  })

  it('tells the user when the API key is rejected', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    const store = useTransformationSuggestions()
    await store.generateSuggestion('m1', srcLong, tgtShort, undefined)
    expect(store.errors.m1).toContain('API-sleutel')
  })

  it('asks the AI to take over the current expression, as the answer replaces it', async () => {
    const withCurrent = await promptFor(srcLong, '', '$uppercase(field)')
    expect(withCurrent).toContain('Huidige expressie')
    expect(withCurrent).toContain('$uppercase(field)')
    expect(await promptFor(srcLong)).not.toContain('Huidige expressie')
  })

  it('logs the full prompt and raw response, only with ?debug=1', async () => {
    const rawResponse = JSON.stringify({
      expression: '$string($)',
      label: 'Cast',
      explanation: 'Naar tekst',
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeApiResponse(rawResponse)))

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)
    expect(consoleSpy).not.toHaveBeenCalled()

    window.history.replaceState({}, '', '/?debug=1')
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)
    window.history.replaceState({}, '', '/')

    const loggedStrings = consoleSpy.mock.calls.map((args) => String(args[0]))
    expect(loggedStrings.some((s) => s.includes('[AI Suggestie]') && s.includes('Bronveld'))).toBe(
      true,
    )
    expect(loggedStrings.some((s) => s.includes('[AI Suggestie]') && s.includes(rawResponse))).toBe(
      true,
    )
  })

  // Scenario: An invalid AI expression is refused with a message
  it('shows an error when AI returns a syntactically invalid JSONata expression', async () => {
    const payload = JSON.stringify({
      expression: ')invalid(',
      label: 'bad',
      explanation: 'test',
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeApiResponse(payload)))

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    expect(store.proposals[mapping.id]).toBeUndefined()
    expect(store.errors[mapping.id]).toBeTruthy()
  })

  // Scenario: AI service unreachable
  it('shows an error and does not throw when the AI API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')))

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await expect(
      store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined),
    ).resolves.toBeUndefined()
    expect(store.proposals[mapping.id]).toBeUndefined()
    expect(store.errors[mapping.id]).toBeTruthy()
  })

  it('uses max_tokens 800 in the API request', async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue({ ok: false } as unknown as Response)
    vi.stubGlobal('fetch', fetchSpy)

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    const body = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string) as { max_tokens: number }
    expect(body.max_tokens).toBe(800)
  })

  it('shows an error when the AI response has no expression field', async () => {
    const payload = JSON.stringify({ label: 'no expr', explanation: 'x' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeApiResponse(payload)))

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    expect(store.proposals[mapping.id]).toBeUndefined()
    expect(store.errors[mapping.id]).toBeTruthy()
  })

  it('shows an error when the AI response is not valid JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(makeApiResponse('Sure! Here is a great expression for you.')),
    )

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    await store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    expect(store.proposals[mapping.id]).toBeUndefined()
    expect(store.errors[mapping.id]).toBeTruthy()
  })

  it('sets isLoading true while the request is in flight and false after', async () => {
    let resolve!: (v: Response) => void
    const pending = new Promise<Response>((r) => (resolve = r))
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending))

    const mappingsStore = useMappings()
    const mapping = mappingsStore.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!

    const store = useTransformationSuggestions()
    const gen = store.generateSuggestion(mapping.id, srcLong, tgtShort, undefined)

    expect(store.isLoading).toBe(true)

    const payload = JSON.stringify({
      expression: '$string($)',
      label: 'cast',
      explanation: 'x',
    })
    resolve(makeApiResponse(payload))
    await gen

    expect(store.isLoading).toBe(false)
  })
})
