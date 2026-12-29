import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MappingCanvas from '../MappingCanvas.vue'
import { useMappings } from '@/composables/useMappings'
import { alternativeStorageName } from '@/domain/mappingOps'
import { useAISuggestions } from '@/composables/useAISuggestions'
import type { AiSuggestion } from '@/types'
import {
  buildSchema,
  EMPTY_SCHEMA,
  type SchemaFieldNode,
  withSpec,
  type Schema,
} from '@/domain/schema'

const sourceNodes: SchemaFieldNode[] = [
  { id: 'src-1', name: 'zaakId', path: 'zaakId', dataType: 'string', required: true },
  { id: 'src-2', name: 'omschrijving', path: 'omschrijving', dataType: 'string', required: false },
]

const targetNodes: SchemaFieldNode[] = [
  { id: 'tgt-1', name: 'uuid', path: 'uuid', dataType: 'string', required: true },
  { id: 'tgt-2', name: 'titel', path: 'titel', dataType: 'string', required: false },
]

const sourceSchema = buildSchema('', sourceNodes)
const targetSchema = buildSchema('', targetNodes)

function mountCanvas(overrides: { attachTo?: Element } = {}) {
  return mount(MappingCanvas, {
    global: { plugins: [createPinia()] },
    props: { sourceSchema, targetSchema },
    ...overrides,
  })
}

const coverageSourceNodes: SchemaFieldNode[] = Array.from({ length: 15 }, (_, i) => ({
  id: `src-${i + 1}`,
  name: `srcField${i + 1}`,
  path: `srcField${i + 1}`,
  dataType: 'string' as const,
  required: false,
}))

const coverageTargetNodes: SchemaFieldNode[] = Array.from({ length: 8 }, (_, i) => ({
  id: `tgt-${i + 1}`,
  name: `tgtField${i + 1}`,
  path: `tgtField${i + 1}`,
  dataType: 'string' as const,
  required: i < 5,
}))

const coverageSourceSchema = buildSchema('', coverageSourceNodes)
const coverageTargetSchema = buildSchema('', coverageTargetNodes)

function mountCoverageCanvas() {
  return mount(MappingCanvas, {
    global: { plugins: [createPinia()] },
    props: {
      sourceSchema: coverageSourceSchema,
      targetSchema: coverageTargetSchema,
      sourceLabel: 'Bron',
      targetLabel: 'Doel',
    },
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('MappingCanvas', () => {
  // Scenario: Upload UI visible when no source schema loaded
  it('shows source upload area when no schemas are loaded', () => {
    const wrapper = mount(MappingCanvas, {
      global: { plugins: [createPinia()] },
      props: { sourceSchema: EMPTY_SCHEMA, targetSchema: EMPTY_SCHEMA },
    })
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(true)
  })

  it('hides source upload area when source fields are present', () => {
    const wrapper = mountCanvas()
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(false)
  })

  // Scenario: Source field nodes visible after loading source schema
  it('shows all source fields in the source panel', () => {
    const wrapper = mountCanvas()
    const sourceColumn = wrapper.find('[data-testid="source-column"]')
    expect(sourceColumn.text()).toContain('zaakId')
    expect(sourceColumn.text()).toContain('omschrijving')
  })

  // Scenario: Target field nodes visible after loading target schema
  it('shows all target fields in the target panel', () => {
    const wrapper = mountCanvas()
    const targetColumn = wrapper.find('[data-testid="target-column"]')
    expect(targetColumn.text()).toContain('uuid')
  })

  // Scenario: Select source field and map to target field
  it('emits FieldMappingCreated after source then target field are clicked', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    expect(wrapper.emitted('FieldMappingCreated')).toBeTruthy()
    expect(wrapper.emitted('FieldMappingCreated')![0]![0]).toMatchObject({
      sourceFieldId: 'src-1',
      targetFieldId: 'tgt-1',
    })
  })

  it('clicking only a source field does not emit FieldMappingCreated', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    expect(wrapper.emitted('FieldMappingCreated')).toBeFalsy()
  })

  it('clicking target with no source selected does nothing', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    expect(store.mappings).toHaveLength(0)
    expect(wrapper.emitted('FieldMappingCreated')).toBeFalsy()
  })

  describe('default-value coupling (Feature #163)', () => {
    // Selecting a mapping triggers the scroll-into-view watcher above, which
    // jsdom doesn't implement — stub it so that's not what these tests cover.
    beforeEach(() => {
      window.HTMLElement.prototype.scrollIntoView = vi.fn<() => void>()
    })

    // Scenario: Confirming the dialogue creates a source-less coupling and opens its detail view
    it('double-clicking an unmapped target field opens a confirmation dialogue', async () => {
      const wrapper = mountCanvas()
      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')

      expect(wrapper.find('[data-testid="default-value-confirm-overlay"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="default-value-confirm-field"]').text()).toContain('uuid')
    })

    it('confirming creates a source-less coupling and selects it', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]).toMatchObject({ sourceFieldId: null, targetFieldId: 'tgt-1' })
      expect(store.selectedMappingId).toBe(store.mappings[0]!.id)
      expect(wrapper.find('[data-testid="default-value-confirm-overlay"]').exists()).toBe(false)
    })

    it('cancelling the confirmation dialogue creates nothing', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(store.mappings).toHaveLength(0)
      expect(wrapper.find('[data-testid="default-value-confirm-overlay"]').exists()).toBe(false)
    })

    // Edge Case: Target field already has a coupling
    it('double-clicking an already-mapped target selects it instead of opening the dialogue', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      const existingId = store.mappings[0]!.id
      store.selectMapping(null)

      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')

      expect(wrapper.find('[data-testid="default-value-confirm-overlay"]').exists()).toBe(false)
      expect(store.mappings).toHaveLength(1)
      expect(store.selectedMappingId).toBe(existingId)
    })

    it('double-clicking an already-existing default-value coupling selects it instead of creating another', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')
      await wrapper.find('[data-testid="save-button"]').trigger('click')
      const createdId = store.mappings[0]!.id
      store.selectMapping(null)

      await wrapper.find('[data-field-id="tgt-1"]').trigger('dblclick')

      expect(wrapper.find('[data-testid="default-value-confirm-overlay"]').exists()).toBe(false)
      expect(store.mappings).toHaveLength(1)
      expect(store.selectedMappingId).toBe(createdId)
    })
  })

  describe('alternative-storage coupling (Feature #194)', () => {
    beforeEach(() => {
      window.HTMLElement.prototype.scrollIntoView = vi.fn<() => void>()
    })

    // Scenario: Confirming the dialogue creates an alternative-storage coupling and opens its detail view
    it('double-clicking an unmapped source field opens a confirmation dialogue', async () => {
      const wrapper = mountCanvas()
      await wrapper.find('[data-field-id="src-2"]').trigger('dblclick')

      expect(wrapper.find('[data-testid="alternative-storage-confirm-overlay"]').exists()).toBe(
        true,
      )
      expect(wrapper.find('[data-testid="alternative-storage-confirm-field"]').text()).toContain(
        'omschrijving',
      )
    })

    it('confirming creates a target-less coupling and selects it', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-2"]').trigger('dblclick')
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]).toMatchObject({ sourceFieldId: 'src-2', targetFieldId: null })
      expect(store.selectedMappingId).toBe(store.mappings[0]!.id)
      expect(wrapper.find('[data-testid="alternative-storage-confirm-overlay"]').exists()).toBe(
        false,
      )
    })

    // A real double-click fires click, click, dblclick: the clicks toggle the
    // manual-mapping selection on and off, which must not leave a source
    // selected once the dialogue opens.
    it('a double-click preceded by its two clicks leaves no source selected for mapping', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      const row = wrapper.find('[data-field-id="src-2"]')
      await row.trigger('click')
      await row.trigger('click')
      await row.trigger('dblclick')
      await wrapper.find('[data-testid="save-button"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!.targetFieldId).toBeNull()
    })

    it('cancelling the confirmation dialogue creates nothing', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-2"]').trigger('dblclick')
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(store.mappings).toHaveLength(0)
    })

    // Scenario: Double-clicking a source field that already has a coupling selects it
    it('double-clicking an already-coupled source selects it instead of opening the dialogue', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      const existingId = store.mappings[0]!.id
      store.selectMapping(null)

      await wrapper.find('[data-field-id="src-1"]').trigger('dblclick')

      expect(wrapper.find('[data-testid="alternative-storage-confirm-overlay"]').exists()).toBe(
        false,
      )
      expect(store.mappings).toHaveLength(1)
      expect(store.selectedMappingId).toBe(existingId)
    })

    it('double-clicking a source that already goes to alternative storage selects it', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      const created = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-2' })

      await wrapper.find('[data-field-id="src-2"]').trigger('dblclick')

      expect(store.mappings).toHaveLength(1)
      expect(store.selectedMappingId).toBe(created!.id)
    })

    // Scenario: Coupling an alternative-storage source to a target field asks to replace it
    it('coupling an alternative-storage source to a target asks to replace the alternative storage', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      const created = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-2' })
      store.setAlternativeStorage(created!.id, 'omschrijving', 'PDF')

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-2"]').trigger('click')

      expect(wrapper.find('[data-testid="replace-coupling-confirm-overlay"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe(
        'omschrijving → Alternatieve opslag: PDF',
      )
      expect(wrapper.find('[data-testid="replace-new-coupling"]').text()).toBe(
        'omschrijving → titel',
      )

      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!).toMatchObject({ sourceFieldId: 'src-2', targetFieldId: 'tgt-2' })
    })

    it('cancelling the replacement keeps the alternative-storage coupling', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      const created = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-2' })

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-2"]').trigger('click')
      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe(
        'omschrijving → Alternatieve opslag: —',
      )
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!.id).toBe(created!.id)
    })

    // When the chosen target is itself already coupled, that replacement is
    // confirmed separately, right after the alternative storage one.
    it('asks for the target replacement next when that target is already coupled', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
      store.createAlternativeStorageCoupling({ sourceFieldId: 'src-2' })

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe('zaakId → uuid')
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!).toMatchObject({ sourceFieldId: 'src-2', targetFieldId: 'tgt-1' })
    })

    it('cancelling the target replacement keeps the alternative-storage coupling too', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      const regular = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
      const alternative = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-2' })
      store.setAlternativeStorage(alternative!.id, 'omschrijving', 'PDF')

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      await wrapper.find('[data-testid="save-button"]').trigger('click')
      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe('zaakId → uuid')
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(store.mappings.map((m) => m.id)).toEqual([regular!.id, alternative!.id])
      expect(alternativeStorageName(store.mappings[1]!)).toBe('PDF')
    })
  })

  // Many-to-many: same source to multiple targets
  it('allows the same source field to be mapped to multiple target fields', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-2"]').trigger('click')

    expect(store.mappings).toHaveLength(2)
    expect(wrapper.emitted('FieldMappingCreated')).toHaveLength(2)
  })

  // Re-clicking the same pair opens the replace-confirmation (the target
  // already has a coupling) rather than silently creating a duplicate —
  // nothing is added unless that's confirmed.
  it('does not create a duplicate mapping for the same source-target pair', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    expect(store.mappings).toHaveLength(1)
  })

  describe('replace coupling confirmation (PR #189 review)', () => {
    beforeEach(() => {
      window.HTMLElement.prototype.scrollIntoView = vi.fn<() => void>()
    })

    // FAIL repro from the PR review: a target must stay covered by at most
    // one coupling — mapping a second source onto it now asks for
    // confirmation instead of silently creating a second coupling.
    it('mapping a source onto an already-mapped target opens a replace confirmation', async () => {
      const wrapper = mountCanvas()
      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

      const overlay = wrapper.find('[data-testid="replace-coupling-confirm-overlay"]')
      expect(overlay.exists()).toBe(true)
      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe('zaakId → uuid')
      expect(wrapper.find('[data-testid="replace-new-coupling"]').text()).toBe(
        'omschrijving → uuid',
      )
    })

    it('confirming replaces the existing coupling with the new one', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      const firstId = store.mappings[0]!.id

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!.id).not.toBe(firstId)
      expect(store.mappings[0]!).toMatchObject({ sourceFieldId: 'src-2', targetFieldId: 'tgt-1' })
      expect(wrapper.find('[data-testid="replace-coupling-confirm-overlay"]').exists()).toBe(false)
    })

    it('cancelling leaves the existing coupling untouched', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      const firstId = store.mappings[0]!.id

      await wrapper.find('[data-field-id="src-2"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!.id).toBe(firstId)
      expect(wrapper.find('[data-testid="replace-coupling-confirm-overlay"]').exists()).toBe(false)
    })

    // The other FAIL repro: mapping a source onto a target that already has a
    // default-value coupling must also go through this confirmation — shown
    // as "—" for the existing source, per Kim's review.
    it('mapping a source onto a target with a default-value coupling shows "—" as the existing source', async () => {
      const wrapper = mountCanvas()
      const store = useMappings()
      store.createDefaultValueCoupling({ targetFieldId: 'tgt-1' })

      await wrapper.find('[data-field-id="src-1"]').trigger('click')
      await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

      expect(wrapper.find('[data-testid="replace-existing-coupling"]').text()).toBe('— → uuid')

      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(store.mappings).toHaveLength(1)
      expect(store.mappings[0]!).toMatchObject({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
    })
  })
})

// Task #138: visible selected-state while forming a manual mapping
describe('Selected field while mapping manually', () => {
  // Scenario: Clicking a field to start a mapping shows a selected-state
  it('marks the clicked source field selected in the source panel', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')
  })

  // Scenario: The selected-state remains visible while choosing a match
  it('keeps the selected-state visible while searching the target panel for a match', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    await wrapper.find('[data-testid="target-column"] [data-testid="search-input"]').setValue('u')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')
  })

  // Scenario: The selected-state survives scrolling the originating field out of view and back
  it('keeps the selected-state after a scroll event on the source panel', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    await wrapper.find('[data-testid="source-column"]').trigger('scroll')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')
  })

  // Scenario: Selecting the matching field completes the mapping and clears the selected-state
  it('clears the selected-state once the matching target field completes the mapping', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="tgt-1"]').trigger('click')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('false')
  })

  // Scenario: Selecting a different field on the same side moves the selection
  it('moves the selected-state to a newly clicked source field, clearing the previous one', async () => {
    const wrapper = mountCanvas()
    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    await wrapper.find('[data-field-id="src-2"]').trigger('click')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('false')
    expect(wrapper.find('[data-field-id="src-2"]').attributes('data-selected')).toBe('true')
  })

  // Scenario: Clicking outside both schema panels cancels the selection
  it('clears the selected-state when clicking outside both schema panels', async () => {
    const wrapper = mountCanvas({ attachTo: document.body })
    await wrapper.find('[data-field-id="src-1"]').trigger('click')
    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('false')

    wrapper.unmount()
  })

  // A click that lands on the field itself must not be immediately undone by
  // the outside-click listener (event-order regression guard).
  it('does not clear the selection from the very click that set it', async () => {
    const wrapper = mountCanvas({ attachTo: document.body })
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')

    wrapper.unmount()
  })

  it('does not clear the selection when clicking elsewhere inside the source or target column', async () => {
    const wrapper = mountCanvas({ attachTo: document.body })
    await wrapper.find('[data-field-id="src-1"]').trigger('click')

    await wrapper.find('[data-testid="target-column"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-field-id="src-1"]').attributes('data-selected')).toBe('true')

    wrapper.unmount()
  })
})

describe('Coverage rate counters', () => {
  // Scenario: Required target fields counter visible after loading schemas
  it('shows "0 van 8 doelvelden gekoppeld" when no mappings exist', () => {
    const wrapper = mountCoverageCanvas()
    expect(wrapper.text()).toContain('0 van 8 doelvelden gekoppeld')
  })

  // Scenario: Source fields counter visible after loading schemas
  it('shows "0 van 15 bronvelden gekoppeld" when no mappings exist', () => {
    const wrapper = mountCoverageCanvas()
    expect(wrapper.text()).toContain('0 van 15 bronvelden gekoppeld')
  })

  // Scenario: Counters updated after mapping a required target field
  it('updates counters to 1 after mapping a source field to a required target field', async () => {
    const wrapper = mountCoverageCanvas()
    const store = useMappings()
    store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('1 van 8 doelvelden gekoppeld')
    expect(wrapper.text()).toContain('1 van 15 bronvelden gekoppeld')
  })

  // Scenario: Counters updated after removal
  it('resets required target counter to 0 after removing the mapping', async () => {
    const wrapper = mountCoverageCanvas()
    const store = useMappings()
    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    await wrapper.vm.$nextTick()

    store.removeMapping(mapping.id)
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('0 van 8 doelvelden gekoppeld')
  })
})

// Scenario: Selecting a coupling scrolls both field panels to the coupled fields
// Scenario: Clicking a canvas line scrolls both field panels to the coupled fields
// Scenario: Coupled fields already in view do not cause a disruptive scroll
describe('Scroll to coupled fields on CouplingSelected', () => {
  const scrollIntoViewMock = vi.fn<() => void>()

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock
  })

  afterEach(() => {
    scrollIntoViewMock.mockReset()
  })

  it('calls scrollIntoView on both source and target field elements when a mapping is selected', async () => {
    const div = document.createElement('div')
    document.body.appendChild(div)
    const wrapper = mountCanvas()
    const store = useMappings()

    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    await wrapper.vm.$nextTick()

    store.selectMapping(mapping.id)
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
    // Called for both source and target field
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    div.remove()
  })

  it('does not scroll when selectedMappingId is cleared', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    store.selectMapping(mapping.id)
    await flushPromises()
    scrollIntoViewMock.mockReset()

    store.selectMapping(null)
    await flushPromises()

    expect(scrollIntoViewMock).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  // Scenario: Reselecting the currently selected mapping still scrolls both panels
  it('scrolls both panels again when the already-selected mapping is reselected', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    store.selectMapping(mapping.id)
    await flushPromises()
    scrollIntoViewMock.mockReset()

    store.selectMapping(mapping.id)
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  // Scenario: Manual scrolling still works after selecting a mapping
  it('manually scrolling a panel after selection does not trigger another field scroll', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    store.selectMapping(mapping.id)
    await flushPromises()
    scrollIntoViewMock.mockReset()

    await wrapper.find('[data-scroll-container]').trigger('scroll')
    await flushPromises()

    expect(scrollIntoViewMock).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('uses block: center to scroll the field to the middle of the viewport', async () => {
    const wrapper = mountCanvas()
    const store = useMappings()

    const mapping = store.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })!
    store.selectMapping(mapping.id)
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))

    wrapper.unmount()
  })
})

// Task #145 (Feature #127) — scroll on traced AI suggestion
describe('Scroll to suggested fields when a suggestion is traced', () => {
  const scrollIntoViewMock = vi.fn<() => void>()

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock
  })

  afterEach(() => {
    scrollIntoViewMock.mockReset()
  })

  function seedSuggestion(): AiSuggestion {
    const suggestion: AiSuggestion = {
      id: 'sug-1',
      sourceFieldId: 'src-1',
      targetFieldId: 'tgt-1',
      confidenceScore: 0.9,
      reasoning: 'omdat de veldnamen overeenkomen',
      status: 'pending',
    }
    useAISuggestions().suggestions.push(suggestion)
    return suggestion
  }

  it('calls scrollIntoView on both source and target field elements when a suggestion is traced', async () => {
    const wrapper = mountCanvas()
    const aiStore = useAISuggestions()
    const suggestion = seedSuggestion()
    await wrapper.vm.$nextTick()

    aiStore.traceSuggestion(suggestion.id)
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  it('scrolls again when the same traced suggestion is clicked twice in a row (toggle off + toggle back on)', async () => {
    const wrapper = mountCanvas()
    const aiStore = useAISuggestions()
    const suggestion = seedSuggestion()
    await wrapper.vm.$nextTick()

    aiStore.traceSuggestion(suggestion.id)
    await flushPromises()
    scrollIntoViewMock.mockReset()

    aiStore.traceSuggestion(suggestion.id) // clears
    await flushPromises()
    aiStore.traceSuggestion(suggestion.id) // sets again
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  it('does not scroll when the trace is cleared (traceSuggestion toggles off)', async () => {
    const wrapper = mountCanvas()
    const aiStore = useAISuggestions()
    const suggestion = seedSuggestion()
    await wrapper.vm.$nextTick()

    aiStore.traceSuggestion(suggestion.id)
    await flushPromises()
    scrollIntoViewMock.mockReset()

    aiStore.traceSuggestion(suggestion.id) // clears
    await flushPromises()

    expect(scrollIntoViewMock).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('also resolves suggestions from the low-confidence list', async () => {
    const wrapper = mountCanvas()
    const aiStore = useAISuggestions()
    const suggestion: AiSuggestion = {
      id: 'sug-low',
      sourceFieldId: 'src-2',
      targetFieldId: 'tgt-2',
      confidenceScore: 0.4,
      reasoning: 'zwakke maar plausibele match',
      status: 'pending',
    }
    aiStore.lowConfidenceSuggestions.push(suggestion)
    await wrapper.vm.$nextTick()

    aiStore.traceSuggestion(suggestion.id)
    await flushPromises()

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })
})

describe('Source schema upload UI', () => {
  function mountNoSource() {
    return mount(MappingCanvas, {
      global: { plugins: [createPinia()] },
      props: { sourceSchema: EMPTY_SCHEMA, targetSchema },
    })
  }

  // Scenario: Upload UI visible when no source schema loaded
  it('shows source upload area when source schema is empty', () => {
    const wrapper = mountNoSource()
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(true)
  })

  it('hides source upload area when source schema has fields', () => {
    const wrapper = mountCanvas()
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(false)
  })

  it('emits SourceFileSelected when a file is chosen', async () => {
    const wrapper = mountNoSource()
    const input = wrapper.find('[data-testid="source-file-input"]')
    const file = new File(['{}'], 'spec.json', { type: 'application/json' })
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')

    expect(wrapper.emitted('SourceFileSelected')).toBeTruthy()
    expect(wrapper.emitted('SourceFileSelected')![0]![0]).toBe(file)
  })

  it('emits SourceUrlEntered when a URL is submitted', async () => {
    const wrapper = mountNoSource()
    await wrapper.find('[data-testid="source-url-input"]').setValue('https://example.com/api.json')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('SourceUrlEntered')).toBeTruthy()
    expect(wrapper.emitted('SourceUrlEntered')![0]![0]).toBe('https://example.com/api.json')
  })
})

// Feature #153 — operation-type–filtered schema display
describe('Prefilled schema URLs', () => {
  afterEach(() => vi.unstubAllEnvs())

  function prefilledUrls(isDev: boolean) {
    vi.stubEnv('DEV', isDev)
    vi.stubEnv('VITE_DEFAULT_SOURCE_URL', 'https://example.com/source.json')
    vi.stubEnv('VITE_DEFAULT_TARGET_URL', 'https://example.com/target.json')
    const wrapper = mount(MappingCanvas, {
      global: { plugins: [createPinia()] },
      props: { sourceSchema: EMPTY_SCHEMA, targetSchema: EMPTY_SCHEMA },
    })
    return ['source-url-input', 'target-url-input'].map(
      (id) => wrapper.find<HTMLInputElement>(`[data-testid="${id}"]`).element.value,
    )
  }

  it('uses the env vars during local development', () => {
    expect(prefilledUrls(true)).toEqual([
      'https://example.com/source.json',
      'https://example.com/target.json',
    ])
  })

  it('leaves the fields empty in production, even when the env vars are set', () => {
    expect(prefilledUrls(false)).toEqual(['', ''])
  })
})

describe('Operation-type–filtered schema panels', () => {
  const zaakNodes: SchemaFieldNode[] = [
    {
      id: 'ZaakResponse.id',
      name: 'id',
      path: 'ZaakResponse.id',
      dataType: 'string',
      required: true,
    },
    {
      id: 'ZaakResponse.status',
      name: 'status',
      path: 'ZaakResponse.status',
      dataType: 'string',
      required: false,
    },
  ]
  const zaakSchema = buildSchema('ZaakResponse', zaakNodes)

  function mountWithSource(sourceSchema: Schema) {
    return mount(MappingCanvas, {
      global: { plugins: [createPinia()] },
      props: { sourceSchema, targetSchema: EMPTY_SCHEMA },
    })
  }

  // Scenario: Source panel shows only GET response schemas
  it('shows the source fields instead of the upload UI once a schema is loaded', () => {
    const wrapper = mountWithSource(zaakSchema)
    const sourceColumn = wrapper.find('[data-testid="source-column"]')
    expect(sourceColumn.text()).toContain('id')
    expect(sourceColumn.text()).toContain('status')
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(false)
  })

  // Scenario: Source panel communicates clearly when no GET operations exist
  it('explains a source spec without GET operations, and lets the user remove it', () => {
    const wrapper = mountWithSource(
      withSpec(EMPTY_SCHEMA, { id: 'bron', name: 'Leeg', color: '#000000' }),
    )
    expect(wrapper.get('[data-testid="spec-empty-bron"]').text()).toContain('GET')
    expect(wrapper.find('[data-testid="spec-remove-bron"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(false)
  })

  it('shows upload UI in source when no schema is loaded', () => {
    const wrapper = mountWithSource(EMPTY_SCHEMA)
    expect(wrapper.find('[data-testid="source-upload"]').exists()).toBe(true)
  })
})
