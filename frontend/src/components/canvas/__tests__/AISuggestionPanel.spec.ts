import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AISuggestionPanel from '../AISuggestionPanel.vue'
import {
  useAISuggestions,
  AIServiceError,
  AIKeyRejectedError,
} from '@/composables/useAISuggestions'
import { useMappings } from '@/composables/useMappings'
import { useApiKey, resetApiKeyState, syncEnvKey } from '@/composables/useApiKey'
import { useSuggestionScope } from '@/composables/useSuggestionScope'
import type { AiSuggestion } from '@/types'
import { buildSchema, type Schema, type SchemaFieldNode } from '@/domain/schema'
import { createTargetSpec, mergeTargetSpecs } from '@/domain/targetSpecs'
import { sourceSchemaResource, targetSpecsResource } from '@/api/resources'

const sourceNodes: SchemaFieldNode[] = [
  {
    id: 'src-1',
    name: 'identificatie',
    path: 'Zaak.identificatie',
    dataType: 'string',
    required: true,
  },
]
const targetNodes: SchemaFieldNode[] = [
  { id: 'tgt-1', name: 'uuid', path: 'Zaak.uuid', dataType: 'string', required: true },
  {
    id: 'tgt-2',
    name: 'omschrijving',
    path: 'Zaak.omschrijving',
    dataType: 'string',
    required: true,
  },
]

const sourceSchema = buildSchema('', sourceNodes)
const targetSchema = buildSchema('', targetNodes)

// Schema with container fields for feature 87 tests
const sourceNodesWithContainer: SchemaFieldNode[] = [
  {
    id: 'src-container',
    name: 'Zaak',
    path: 'Zaak',
    dataType: 'object',
    required: false,
    children: [
      {
        id: 'src-1',
        name: 'identificatie',
        path: 'Zaak.identificatie',
        dataType: 'string',
        required: true,
      },
      {
        id: 'src-nested-container',
        name: 'betrokkene',
        path: 'Zaak.betrokkene',
        dataType: 'object',
        required: false,
        children: [
          {
            id: 'src-deep',
            name: 'naam',
            path: 'Zaak.betrokkene.naam',
            dataType: 'string',
            required: false,
          },
        ],
      },
    ],
  },
]
const targetNodesWithContainer: SchemaFieldNode[] = [
  {
    id: 'tgt-container',
    name: 'Zaak',
    path: 'Zaak',
    dataType: 'object',
    required: false,
    children: [
      { id: 'tgt-1', name: 'uuid', path: 'Zaak.uuid', dataType: 'string', required: true },
      {
        id: 'tgt-nested-container',
        name: 'betrokkene',
        path: 'Zaak.betrokkene',
        dataType: 'object',
        required: false,
        children: [
          {
            id: 'tgt-deep',
            name: 'naam',
            path: 'Zaak.betrokkene.naam',
            dataType: 'string',
            required: false,
          },
        ],
      },
    ],
  },
]
const sourceSchemaWithContainers = buildSchema('', sourceNodesWithContainer)
const targetSchemaWithContainers = buildSchema('', targetNodesWithContainer)

// Two independent root containers on the target side, for Task #174 tests
// where restricting to one selected target root must leave the other out.
const targetNodesWithMultipleContainers: SchemaFieldNode[] = [
  {
    id: 'tgt-zaak',
    name: 'Zaak',
    path: 'Zaak',
    dataType: 'object',
    required: false,
    children: [
      { id: 'tgt-zaak-1', name: 'uuid', path: 'Zaak.uuid', dataType: 'string', required: true },
    ],
  },
  {
    id: 'tgt-status',
    name: 'Status',
    path: 'Status',
    dataType: 'object',
    required: false,
    children: [
      {
        id: 'tgt-status-1',
        name: 'statusCode',
        path: 'Status.statusCode',
        dataType: 'string',
        required: true,
      },
    ],
  },
]
const targetSchemaWithMultipleContainers = buildSchema('', targetNodesWithMultipleContainers)

// The spec gets the id "doelschema", as these schemas have no name.
const targetSpecOf = (schema: Schema) => createTargetSpec([], { schema, rawSpec: null })

function mountPanel(
  props = { sourceSchema, targetSchema },
  targetSpecs = [targetSpecOf(props.targetSchema)],
) {
  // The scope store derives leaves from the schema resources, not from props,
  // so tests must seed the resources with the same schemas the panel renders.
  sourceSchemaResource.write({ schema: props.sourceSchema, rawSpec: null })
  targetSpecsResource.write(targetSpecs)
  return mount(AISuggestionPanel, {
    global: { plugins: [createPinia()], stubs: { Teleport: true } },
    props,
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  resetApiKeyState()
  // Explicitly blank the env key and re-sync its reactive mirror rather than
  // relying on it being ambiently absent — a local .env.local with a real key
  // would otherwise leak in, since envKeyRef is only captured at module load.
  vi.stubEnv('VITE_OPENROUTER_API_KEY', '')
  syncEnvKey()
  useApiKey().provideKey('test-key')
  try {
    localStorage.removeItem('ma_suggestion_scope_source_root_ids')
    localStorage.removeItem('ma_suggestion_scope_target_root_ids')
  } catch {
    // ignore
  }
})

afterEach(() => {
  resetApiKeyState()
  vi.unstubAllEnvs()
  syncEnvKey()
})

describe('AISuggestionPanel', () => {
  // Scenario: Panel shows generate button when no suggestions and unmapped fields exist
  it('shows the generate button when there are unmapped target fields and no suggestions', () => {
    const wrapper = mountPanel()
    expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(true)
  })

  // Scenario: Loading state appears while fetching
  it('shows a loading state while fetching', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    aiStore.isLoading = true
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(false)
  })

  // Scenario: Suggestion list shown after generation
  it('shows suggestion cards after suggestions are returned', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    aiStore.suggestions = [
      {
        id: '1',
        sourceFieldId: 'src-1',
        targetFieldId: 'tgt-1',
        confidenceScore: 0.97,
        status: 'pending',
      },
    ] as AiSuggestion[]
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('[data-testid="suggestion-card"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('Zaak.identificatie')
    expect(wrapper.text()).toContain('Zaak.uuid')
  })

  // Task #112: reasoning must be wired through from the store to the card
  it('passes reasoning through to the suggestion card as a Toelichting toggle', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    aiStore.suggestions = [
      {
        id: '1',
        sourceFieldId: 'src-1',
        targetFieldId: 'tgt-1',
        confidenceScore: 0.97,
        reasoning: 'Beide velden bevatten het klant-identificatienummer.',
        status: 'pending',
      },
    ] as AiSuggestion[]
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="toelichting-toggle"]').exists()).toBe(true)
    await wrapper.find('[data-testid="toelichting-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="toelichting-text"]').text()).toBe(
      'Beide velden bevatten het klant-identificatienummer.',
    )
  })

  // Task #112: reasoning must be wired through for low-confidence suggestions too
  it('passes reasoning through to low-confidence suggestion cards', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    aiStore.lowConfidenceSuggestions = [
      {
        id: '1',
        sourceFieldId: 'src-1',
        targetFieldId: 'tgt-1',
        confidenceScore: 0.55,
        reasoning: 'Beide velden bevatten het klant-identificatienummer.',
        status: 'pending',
      },
    ] as AiSuggestion[]
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="toelichting-toggle"]').exists()).toBe(true)
    await wrapper.find('[data-testid="toelichting-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="toelichting-text"]').text()).toBe(
      'Beide velden bevatten het klant-identificatienummer.',
    )
  })

  // Scenario: Empty state when no unmapped target fields
  it('shows empty state when all target fields are already mapped', async () => {
    const wrapper = mountPanel()
    const mappingsStore = useMappings()
    const scopeStore = useSuggestionScope()
    scopeStore.toggle('source', 'src-1')
    scopeStore.toggle('target', 'tgt-1')
    scopeStore.toggle('target', 'tgt-2')
    mappingsStore.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
    // Simulate tgt-2 also mapped
    mappingsStore.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-2' })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(false)
  })

  it('calls generateSuggestions when generate button is clicked', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    const scopeStore = useSuggestionScope()
    scopeStore.toggle('source', 'src-1')
    scopeStore.toggle('target', 'tgt-1')
    await wrapper.vm.$nextTick()
    const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
    await wrapper.find('[data-testid="generate-button"]').trigger('click')
    expect(spy).toHaveBeenCalledOnce()
  })

  // Scenario: AI service unreachable
  describe('error state', () => {
    it('shows an inline error message when the AI service is unreachable', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.error = new AIServiceError('AI service unreachable')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true)
    })

    it('does not show the loading state when an error is present', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.error = new AIServiceError('AI service unreachable')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(false)
    })

    it('shows "Opnieuw genereren" button in error state when unmapped fields exist', async () => {
      const wrapper = mountPanel()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-1')
      scopeStore.toggle('target', 'tgt-1')
      const aiStore = useAISuggestions()
      aiStore.error = new AIServiceError('AI service unreachable')
      await wrapper.vm.$nextTick()
      const btn = wrapper.find('[data-testid="generate-button"]')
      expect(btn.exists()).toBe(true)
      expect(btn.text()).toBe('Opnieuw genereren')
    })

    it('does not show the generate button in error state when no unmapped fields remain', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      const mappingsStore = useMappings()
      mappingsStore.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
      mappingsStore.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-2' })
      aiStore.error = new AIServiceError('AI service unreachable')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(false)
    })

    it('shows existing suggestions below the error banner (preserve on error)', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: '1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.error = new AIServiceError('AI service unreachable')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true)
      expect(wrapper.findAll('[data-testid="suggestion-card"]')).toHaveLength(1)
    })

    it('calls generateSuggestions when retry button in error state is clicked', async () => {
      const wrapper = mountPanel()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-1')
      scopeStore.toggle('target', 'tgt-1')
      const aiStore = useAISuggestions()
      aiStore.error = new AIServiceError('AI service unreachable')
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      expect(spy).toHaveBeenCalledOnce()
    })
  })

  // Scenario: Accepted suggestion appears on the canvas (mapping store updated)
  it('creates a field mapping when Accepteer is clicked on a suggestion card', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    const mappingsStore = useMappings()
    aiStore.suggestions = [
      {
        id: 'sug-1',
        sourceFieldId: 'src-1',
        targetFieldId: 'tgt-1',
        confidenceScore: 0.97,
        status: 'pending',
      },
    ] as AiSuggestion[]
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="accept-button"]').trigger('click')

    expect(mappingsStore.mappings).toHaveLength(1)
    expect(mappingsStore.mappings[0]).toMatchObject({
      sourceFieldId: 'src-1',
      targetFieldId: 'tgt-1',
    })
    expect(aiStore.suggestions).toHaveLength(0)
  })

  // Scenario: Rejected suggestion disappears
  it('removes the suggestion when Afwijzen is clicked', async () => {
    const wrapper = mountPanel()
    const aiStore = useAISuggestions()
    const mappingsStore = useMappings()
    aiStore.suggestions = [
      {
        id: 'sug-1',
        sourceFieldId: 'src-1',
        targetFieldId: 'tgt-1',
        confidenceScore: 0.97,
        status: 'pending',
      },
    ] as AiSuggestion[]
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="reject-button"]').trigger('click')

    expect(aiStore.suggestions).toHaveLength(0)
    expect(mappingsStore.mappings).toHaveLength(0)
  })

  // Acceptance rate: stats button and dialog
  describe('acceptance rate dialog', () => {
    it('shows stats button when totalGenerated > 0', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'sug-1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.totalGenerated = 1
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="stats-button"]').exists()).toBe(true)
    })

    it('does not show stats button before any suggestions are generated', async () => {
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="stats-button"]').exists()).toBe(false)
    })

    it('opens the stats dialog when stats button is clicked', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.totalGenerated = 1
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="stats-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="stats-dialog"]').exists()).toBe(true)
    })

    it('shows "0 geaccepteerd" and "0 afgewezen" in dialog initially', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'sug-1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.totalGenerated = 1
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="stats-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      const dialog = wrapper.find('[data-testid="stats-dialog"]')
      expect(dialog.text()).toContain('0 geaccepteerd')
      expect(dialog.text()).toContain('0 afgewezen')
    })

    // Scenario: Rate is updated after acceptance
    it('updates rate in dialog after accepting a suggestion', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'sug-1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.totalGenerated = 1
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="stats-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="accept-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      const dialog = wrapper.find('[data-testid="stats-dialog"]')
      expect(dialog.text()).toContain('1 geaccepteerd')
      expect(dialog.text()).toContain('0 afgewezen')
    })

    // Scenario: Rate is updated after rejection
    it('updates rate in dialog after rejecting a suggestion', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'sug-1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
        {
          id: 'sug-2',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.8,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.totalGenerated = 2
      aiStore.accepted = 1
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="stats-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="reject-button"]').trigger('click')
      await wrapper.vm.$nextTick()

      const dialog = wrapper.find('[data-testid="stats-dialog"]')
      expect(dialog.text()).toContain('1 geaccepteerd')
      expect(dialog.text()).toContain('1 afgewezen')
    })
  })

  describe('no API key placeholder', () => {
    beforeEach(() => {
      resetApiKeyState() // clear sessionKey, storedKey and localStorage
    })

    it('shows the placeholder when no API key is available', async () => {
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="no-key-placeholder"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(false)
    })

    it('calls getKey when the setup CTA is clicked', async () => {
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()
      const ctaBtn = wrapper.find('[data-testid="setup-key-button"]')
      expect(ctaBtn.exists()).toBe(true)
      await ctaBtn.trigger('click')
      // getKey() is called on the singleton; isPromptVisible should be true
      const { isPromptVisible } = useApiKey()
      expect(isPromptVisible.value).toBe(true)
    })

    it('shows the generate button after a key is provided', async () => {
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="no-key-placeholder"]').exists()).toBe(true)

      const { provideKey } = useApiKey()
      provideKey('new-test-key')
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="no-key-placeholder"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(true)
    })

    it('shows generate button when env var key is configured', async () => {
      vi.stubEnv('VITE_OPENROUTER_API_KEY', 'env-key-123')
      syncEnvKey() // sync reactive mirror so hasKey reacts to the stub
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="no-key-placeholder"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="generate-button"]').exists()).toBe(true)
      vi.unstubAllEnvs()
      syncEnvKey() // restore reactive mirror
    })
  })

  // Confidence threshold: panel renders all store suggestions (filtering is store's responsibility)
  describe('confidence threshold', () => {
    it('renders all suggestions present in the store', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'a',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.9,
          status: 'pending',
        },
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.75,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      expect(wrapper.findAll('[data-testid="suggestion-card"]')).toHaveLength(2)
    })
  })

  // Low-confidence collapsible section
  describe('low confidence section', () => {
    it('shows the low-confidence toggle button when lowConfidenceSuggestions exist', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'a',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.9,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="low-confidence-toggle"]').exists()).toBe(true)
    })

    it('does not show the toggle when there are no low-confidence suggestions', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'a',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.9,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="low-confidence-toggle"]').exists()).toBe(false)
    })

    it('expands the low-confidence section when toggle is clicked', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: 'a',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.9,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="low-confidence-list"]').exists()).toBe(true)
    })

    it('collapses the section when toggle is clicked again', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      aiStore.suggestions = [
        {
          id: 'a',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.9,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()

      expect(wrapper.find('[data-testid="low-confidence-list"]').exists()).toBe(false)
    })

    it('low-confidence cards have accept and reject buttons', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [] as AiSuggestion[]
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()

      const list = wrapper.find('[data-testid="low-confidence-list"]')
      expect(list.find('[data-testid="accept-button"]').exists()).toBe(true)
      expect(list.find('[data-testid="reject-button"]').exists()).toBe(true)
    })

    it('accepting a low-confidence suggestion creates a mapping and removes it', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      const mappingsStore = useMappings()
      aiStore.suggestions = [] as AiSuggestion[]
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper
        .find('[data-testid="low-confidence-list"] [data-testid="accept-button"]')
        .trigger('click')
      await wrapper.vm.$nextTick()

      expect(aiStore.lowConfidenceSuggestions).toHaveLength(0)
      expect(mappingsStore.mappings).toHaveLength(1)
    })

    it('rejecting a low-confidence suggestion removes it without creating a mapping', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      const mappingsStore = useMappings()
      aiStore.suggestions = [] as AiSuggestion[]
      aiStore.lowConfidenceSuggestions = [
        {
          id: 'b',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-2',
          confidenceScore: 0.55,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()

      await wrapper.find('[data-testid="low-confidence-toggle"]').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper
        .find('[data-testid="low-confidence-list"] [data-testid="reject-button"]')
        .trigger('click')
      await wrapper.vm.$nextTick()

      expect(aiStore.lowConfidenceSuggestions).toHaveLength(0)
      expect(mappingsStore.mappings).toHaveLength(0)
    })
  })

  describe('API key affordance', () => {
    it('shows affordance when a key is stored', () => {
      // beforeEach already sets a key via provideKey('test-key')
      const wrapper = mountPanel()
      expect(wrapper.find('[data-testid="api-key-affordance"]').exists()).toBe(true)
    })

    it('hides affordance when no key is stored', async () => {
      resetApiKeyState() // clears key set in beforeEach
      const wrapper = mountPanel()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="api-key-affordance"]').exists()).toBe(false)
    })

    it('removes key and shows placeholder when "Verwijder sleutel" is clicked', async () => {
      const wrapper = mountPanel()
      const { hasKey } = useApiKey()
      expect(hasKey.value).toBe(true)
      await wrapper.find('[data-testid="remove-key-button"]').trigger('click')
      await wrapper.vm.$nextTick()
      expect(hasKey.value).toBe(false)
      expect(wrapper.find('[data-testid="no-key-placeholder"]').exists()).toBe(true)
    })

    it('removes key and opens prompt when "Wijzig sleutel" is clicked', async () => {
      const wrapper = mountPanel()
      const { isPromptVisible } = useApiKey()
      await wrapper.find('[data-testid="change-key-button"]').trigger('click')
      await wrapper.vm.$nextTick()
      expect(isPromptVisible.value).toBe(true)
    })
  })

  describe('key-rejected error state', () => {
    it('shows the key-rejected banner when the suggestion call returns 401/403', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.error = new AIKeyRejectedError()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="key-rejected-state"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
    })

    it('clears the stored key when the key-rejected banner appears', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      const { hasKey } = useApiKey()
      // Key is set in beforeEach
      expect(hasKey.value).toBe(true)
      aiStore.error = new AIKeyRejectedError()
      await wrapper.vm.$nextTick()
      expect(hasKey.value).toBe(false)
    })

    it('shows "Werk je API-sleutel bij" button in the banner', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.error = new AIKeyRejectedError()
      await wrapper.vm.$nextTick()
      const btn = wrapper.find('[data-testid="update-key-button"]')
      expect(btn.exists()).toBe(true)
      expect(btn.text()).toBe('Werk je API-sleutel bij')
    })

    it('opens the key entry prompt when "Werk je API-sleutel bij" is clicked', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      const { isPromptVisible } = useApiKey()
      aiStore.error = new AIKeyRejectedError()
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-testid="update-key-button"]').trigger('click')
      expect(isPromptVisible.value).toBe(true)
    })
  })

  // Scenario: Container fields excluded from AI suggestion candidates
  describe('container field exclusion', () => {
    it('excludes container source fields from generateSuggestions arguments', async () => {
      const wrapper = mountPanel({
        sourceSchema: sourceSchemaWithContainers,
        targetSchema: targetSchemaWithContainers,
      })
      const aiStore = useAISuggestions()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'tgt-container')
      await wrapper.vm.$nextTick()
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      const [sourceArgs] = spy.mock.calls[0]!
      expect(
        sourceArgs.every((f) => sourceSchemaWithContainers.childrenOf(f.id).length === 0),
      ).toBe(true)
      expect(sourceArgs.some((f) => f.id === 'src-container')).toBe(false)
    })

    it('excludes container target fields from generateSuggestions arguments', async () => {
      const wrapper = mountPanel({
        sourceSchema: sourceSchemaWithContainers,
        targetSchema: targetSchemaWithContainers,
      })
      const aiStore = useAISuggestions()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'tgt-container')
      await wrapper.vm.$nextTick()
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      const [, targetArgs] = spy.mock.calls[0]!
      expect(
        targetArgs.every((f) => targetSchemaWithContainers.childrenOf(f.id).length === 0),
      ).toBe(true)
      expect(targetArgs.some((f) => f.id === 'tgt-container')).toBe(false)
    })

    it('excludes container fields at multiple nesting depths', async () => {
      const wrapper = mountPanel({
        sourceSchema: sourceSchemaWithContainers,
        targetSchema: targetSchemaWithContainers,
      })
      const aiStore = useAISuggestions()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'tgt-container')
      await wrapper.vm.$nextTick()
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      const [sourceArgs, targetArgs] = spy.mock.calls[0]!
      expect(sourceArgs.some((f) => f.id === 'src-nested-container')).toBe(false)
      expect(sourceArgs.some((f) => f.id === 'src-deep')).toBe(true)
      expect(targetArgs.some((f) => f.id === 'tgt-nested-container')).toBe(false)
      expect(targetArgs.some((f) => f.id === 'tgt-deep')).toBe(true)
    })
  })

  // Feature #89: scope selection gates suggestion generation
  describe('suggestion scope selection', () => {
    const scopedProps = {
      sourceSchema: sourceSchemaWithContainers,
      targetSchema: targetSchemaWithContainers,
    }

    it('disables generate button until a source root is selected (target is not scope-gated)', async () => {
      const wrapper = mountPanel(scopedProps)
      const scopeStore = useSuggestionScope()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="generate-button"]').attributes('disabled')).toBeDefined()

      scopeStore.toggle('source', 'src-container')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="generate-button"]').attributes('disabled')).toBeUndefined()
    })

    it('only sends leaves under selected source and target roots to generateSuggestions', async () => {
      const wrapper = mountPanel(scopedProps)
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'tgt-container')
      await wrapper.vm.$nextTick()
      const aiStore = useAISuggestions()
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      const [sourceArgs, targetArgs] = spy.mock.calls[0]!
      expect(sourceArgs.map((f) => f.id).sort()).toEqual(['src-1', 'src-deep'])
      expect(targetArgs.map((f) => f.id).sort()).toEqual(['tgt-1', 'tgt-deep'])
    })

    it('keeps existing suggestions visible when scope selection changes', async () => {
      const wrapper = mountPanel(scopedProps)
      const aiStore = useAISuggestions()
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      await wrapper.vm.$nextTick()
      aiStore.suggestions = [
        {
          id: '1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      scopeStore.toggle('source', 'src-container')
      await wrapper.vm.$nextTick()
      expect(aiStore.suggestions).toHaveLength(1)
    })

    it('persists per-side selection to localStorage', async () => {
      const wrapper = mountPanel(scopedProps)
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'tgt-container')
      await wrapper.vm.$nextTick()
      expect(JSON.parse(localStorage.getItem('ma_suggestion_scope_source_root_ids')!)).toContain(
        'src-container',
      )
      expect(JSON.parse(localStorage.getItem('ma_suggestion_scope_target_root_ids')!)).toContain(
        'tgt-container',
      )
    })

    it('shows the "no scope" hint when either side has no selection', async () => {
      const wrapper = mountPanel(scopedProps)
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-testid="scope-required-hint"]').exists()).toBe(true)
    })
  })

  // Feature #159 / Task #174: target-side scoping only applies under the
  // `?targetScope=1` test-mode flag.
  describe('target scope test mode', () => {
    const multiRootSpecs = [targetSpecOf(targetSchemaWithMultipleContainers)]
    const multiRootProps = {
      sourceSchema: sourceSchemaWithContainers,
      targetSchema: mergeTargetSpecs(multiRootSpecs),
    }

    // Scenario: Target scope test mode is inactive
    it('sends every unmapped target field when the flag is absent, ignoring any target selection', async () => {
      const wrapper = mountPanel(multiRootProps, multiRootSpecs)
      const scopeStore = useSuggestionScope()
      scopeStore.toggle('source', 'src-container')
      scopeStore.toggle('target', 'doelschema#/tgt-zaak')
      await wrapper.vm.$nextTick()
      const aiStore = useAISuggestions()
      const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
      await wrapper.find('[data-testid="generate-button"]').trigger('click')
      const [, targetArgs] = spy.mock.calls[0]!
      expect(targetArgs.map((f) => f.id).sort()).toEqual([
        'doelschema#/tgt-status-1',
        'doelschema#/tgt-zaak-1',
      ])
    })

    describe('with the flag active', () => {
      beforeEach(() => {
        window.history.replaceState({}, '', '/?targetScope=1')
      })

      afterEach(() => {
        window.history.replaceState({}, '', '/')
      })

      // Scenario: Suggestion run is restricted to the selected target scope
      it('only sends leaves under the selected target root', async () => {
        const wrapper = mountPanel(multiRootProps, multiRootSpecs)
        const scopeStore = useSuggestionScope()
        scopeStore.toggle('source', 'src-container')
        scopeStore.toggle('target', 'doelschema#/tgt-zaak')
        await wrapper.vm.$nextTick()
        const aiStore = useAISuggestions()
        const spy = vi.spyOn(aiStore, 'generateSuggestions').mockResolvedValue([])
        await wrapper.find('[data-testid="generate-button"]').trigger('click')
        const [, targetArgs] = spy.mock.calls[0]!
        expect(targetArgs.map((f) => f.id)).toEqual(['doelschema#/tgt-zaak-1'])
      })

      // Scenario: Generate suggestions stays disabled until both sides have a selection
      it('keeps generate disabled with only a source selection, and shows a target hint', async () => {
        const wrapper = mountPanel(multiRootProps, multiRootSpecs)
        const scopeStore = useSuggestionScope()
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-testid="generate-button"]').attributes('disabled')).toBeDefined()

        scopeStore.toggle('source', 'src-container')
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-testid="generate-button"]').attributes('disabled')).toBeDefined()
        expect(wrapper.find('[data-testid="scope-required-hint"]').text()).toContain('doelschema')

        scopeStore.toggle('target', 'doelschema#/tgt-zaak')
        await wrapper.vm.$nextTick()
        expect(
          wrapper.find('[data-testid="generate-button"]').attributes('disabled'),
        ).toBeUndefined()
      })

      // Scenario: Selected target scope has nothing to suggest
      it('shows the empty state when the selected target root has no unmapped fields', async () => {
        const mappingsStore = useMappings()
        mappingsStore.mappings = [
          {
            id: 'm1',
            sourceFieldId: 'src-1',
            targetFieldId: 'doelschema#/tgt-zaak-1',
            transformations: [],
            status: 'confirmed',
          },
        ]
        const wrapper = mountPanel(multiRootProps, multiRootSpecs)
        const scopeStore = useSuggestionScope()
        scopeStore.toggle('source', 'src-container')
        scopeStore.toggle('target', 'doelschema#/tgt-zaak')
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
      })

      // Scenario: Changing the target scope invalidates existing suggestions
      it('clears existing suggestions when the target scope selection changes', async () => {
        const wrapper = mountPanel(multiRootProps, multiRootSpecs)
        const aiStore = useAISuggestions()
        const scopeStore = useSuggestionScope()
        scopeStore.toggle('target', 'doelschema#/tgt-zaak')
        await wrapper.vm.$nextTick()
        aiStore.suggestions = [
          {
            id: '1',
            sourceFieldId: 'src-1',
            targetFieldId: 'doelschema#/tgt-zaak-1',
            confidenceScore: 0.97,
            status: 'pending',
          },
        ] as AiSuggestion[]
        aiStore.traceSuggestion('1')

        scopeStore.toggle('target', 'doelschema#/tgt-status')
        await wrapper.vm.$nextTick()

        expect(aiStore.suggestions).toHaveLength(0)
        expect(aiStore.tracedSuggestionId).toBeNull()
      })
    })
  })

  // Scenario: Full path displayed in suggestion cards
  describe('full path display', () => {
    it('shows the full dot-notation path for source and target fields in suggestion cards', async () => {
      const wrapper = mountPanel()
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: '1',
          sourceFieldId: 'src-1',
          targetFieldId: 'tgt-1',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()
      expect(wrapper.text()).toContain('Zaak.identificatie')
      expect(wrapper.text()).toContain('Zaak.uuid')
    })

    it('shows path as-is for top-level fields where path equals name (no dot added)', async () => {
      // Fields named "Zaak" at the top level: path === name, no dot-notation needed
      const topLevelNodes: SchemaFieldNode[] = [
        { id: 'src-top', name: 'Zaak', path: 'Zaak', dataType: 'string', required: true },
      ]
      const topLevelTargetNodes: SchemaFieldNode[] = [
        { id: 'tgt-top', name: 'Zaak', path: 'Zaak', dataType: 'string', required: true },
      ]
      const srcSchema = buildSchema('', topLevelNodes)
      const tgtSchema = buildSchema('', topLevelTargetNodes)
      const wrapper = mountPanel({ sourceSchema: srcSchema, targetSchema: tgtSchema })
      const aiStore = useAISuggestions()
      aiStore.suggestions = [
        {
          id: '1',
          sourceFieldId: 'src-top',
          targetFieldId: 'tgt-top',
          confidenceScore: 0.97,
          status: 'pending',
        },
      ] as AiSuggestion[]
      await wrapper.vm.$nextTick()
      const card = wrapper.find('[data-testid="suggestion-card"]')
      expect(card.exists()).toBe(true)
      expect(card.text()).toContain('Zaak')
      expect(card.text()).not.toContain('Zaak.')
    })
  })
})
