// The AI knows which API each target field is in, and its answer is only used
// when it is clear which API it means.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { SchemaField } from '@/types'
import type { SchemaSpec } from '@/domain/schema'
import { useAISuggestions } from '../useAISuggestions'
import { useMappings } from '../useMappings'
import { useTransformationSuggestions } from '../useTransformationSuggestions'

const field = (id: string, path: string, specId?: string): SchemaField => ({
  id,
  path,
  name: path.split('.').pop()!,
  dataType: 'string',
  required: false,
  ...(specId ? { specId } : {}),
})
const source = [field('nr', 'nummer')]
const specs: SchemaSpec[] = [
  { id: 'zaken', name: 'Zaken API', color: '#000000' },
  { id: 'klanten', name: 'Klanten API', color: '#111111' },
]
const targets = [
  field('zaken#/Zaak.id', 'Zaak.id', 'zaken'),
  field('zaken#/Zaak.nr', 'Zaak.nr', 'zaken'),
  field('zaken#/Zaak.ref', 'Zaak.ref', 'zaken'),
  field('klanten#/Zaak.id', 'Zaak.id', 'klanten'),
]

type Answer = { targetField: string; targetApi?: unknown; confidenceScore?: number }
let request: { messages: { content: string | { text: string }[] }[] }

function answer(content: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn<(url: string, init: RequestInit) => Promise<Response>>((_url, init) => {
      request = JSON.parse(init.body as string)
      const message = { content: JSON.stringify(content) }
      return Promise.resolve(new Response(JSON.stringify({ choices: [{ message }] })))
    }),
  )
}
async function suggest(answers: Answer[], withSpecs = specs) {
  answer({
    suggestions: answers.map((a) => ({
      sourceField: 'nummer',
      confidenceScore: 0.9,
      reasoning: 'Beide velden bevatten het nummer van de zaak.',
      ...a,
    })),
  })
  const result = await useAISuggestions().generateSuggestions(source, targets, withSpecs)
  return result.map((s) => s.targetFieldId).sort()
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-api-key')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('AI suggestions with several target APIs', () => {
  it('sends the API of every target field and asks for it back', async () => {
    await suggest([])
    const [system, user] = request.messages
    expect((system!.content as { text: string }[])[0]!.text).toContain('"targetApi"')
    const sent = JSON.parse(
      (user!.content as string).split('Unmapped target fields: ')[1]!.split('\n\n')[0]!,
    )
    expect(sent.map((f: { api: string; path: string }) => [f.api, f.path])).toEqual([
      ['Zaken API', 'Zaak.id'],
      ['Zaken API', 'Zaak.nr'],
      ['Zaken API', 'Zaak.ref'],
      ['Klanten API', 'Zaak.id'],
    ])
  })

  it.each<[string, Answer, string[]]>([
    ['uses the named API', { targetField: 'Zaak.id', targetApi: 'Klanten API' }, [targets[3]!.id]],
    ['accepts a path that is in one API only', { targetField: 'Zaak.nr' }, [targets[1]!.id]],
    ['drops an ambiguous path without API', { targetField: 'Zaak.id' }, []],
    ['drops an unknown API', { targetField: 'Zaak.id', targetApi: 'Iets anders' }, []],
    [
      'drops a field not in the named API',
      { targetField: 'Zaak.nr', targetApi: 'Klanten API' },
      [],
    ],
  ])('%s', async (_case, given, expected) => {
    expect(await suggest([given])).toEqual(expected)
  })

  it('limits the suggestions per source field for each API separately', async () => {
    const result = await suggest([
      { targetField: 'Zaak.id', targetApi: 'Zaken API', confidenceScore: 0.95 },
      { targetField: 'Zaak.nr', targetApi: 'Zaken API', confidenceScore: 0.94 },
      { targetField: 'Zaak.ref', targetApi: 'Zaken API', confidenceScore: 0.93 },
      { targetField: 'Zaak.id', targetApi: 'Klanten API', confidenceScore: 0.8 },
    ])
    expect(result).toEqual(['klanten#/Zaak.id', 'zaken#/Zaak.id', 'zaken#/Zaak.nr'])
  })

  it.each([
    ['target spec', () => useAISuggestions().removeSuggestionsOfSpec('zaken'), [targets[3]!.id]],
    ['source schema', () => useAISuggestions().removeAllSuggestions(), []],
  ])('ignores matches for a %s removed during the request', async (_case, remove, expected) => {
    const running = suggest([
      { targetField: 'Zaak.nr' },
      { targetField: 'Zaak.id', targetApi: 'Klanten API' },
    ])
    remove()
    expect(await running).toEqual(expected)
    // The next request isn't affected.
    expect(await suggest([{ targetField: 'Zaak.nr' }])).toEqual([targets[1]!.id])
  })

  it('names the API in the prompt for a transformation suggestion', async () => {
    answer({ expression: 'nummer', label: 'x', explanation: 'y' })
    const mapping = useMappings().createMapping({
      sourceFieldId: 'nr',
      targetFieldId: targets[0]!.id,
    })!
    await useTransformationSuggestions().generateSuggestion(
      mapping.id,
      source[0]!,
      targets[0]!,
      undefined,
      'Zaken API',
    )
    expect(request.messages[0]!.content).toContain('API van het doelveld: Zaken API')
  })
})
