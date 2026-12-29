import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ExportButton from '../ExportButton.vue'
import { useMappings } from '@/composables/useMappings'
import { buildSchema, EMPTY_SCHEMA } from '@/domain/schema'
import { createTargetSpec } from '@/domain/targetSpecs'
import type { Schema, SchemaField } from '@/domain/schema'

vi.mock('@/utils/downloadHelper', () => ({ downloadAsJson: vi.fn<() => void>() }))

import { downloadAsJson } from '@/utils/downloadHelper'
const mockDownload = vi.mocked(downloadAsJson)

function makeSchema(name: string, fields: SchemaField[]): Schema {
  return {
    name,
    specs: [],
    roots: fields,
    byId: (id) => fields.find((f) => f.id === id),
    has: (id) => fields.some((f) => f.id === id),
    all: () => fields,
    childrenOf: () => [],
    parentOf: () => undefined,
    pathOf: () => [],
  }
}

const sourceField: SchemaField = {
  id: 'src-1',
  name: 'zaakId',
  path: 'zaak.zaakId',
  dataType: 'string',
  required: true,
}
const targetField: SchemaField = {
  id: 'tgt-1',
  name: 'identificatie',
  path: 'zaak.identificatie',
  dataType: 'string',
  required: true,
}

const loadedSource = makeSchema('Bron', [sourceField])
const loadedTarget = makeSchema('Doel', [targetField])

beforeEach(() => {
  setActivePinia(createPinia())
  mockDownload.mockReset()
})

// Toast tests attach to <body>; unmounting removes them again.
enableAutoUnmount(afterEach)

const defaultProps = {
  sourceSchema: loadedSource,
  targetSchema: loadedTarget,
  sourceSpec: null,
  targetSpecs: [createTargetSpec([], { schema: loadedTarget, rawSpec: null })],
}

describe('ExportButton', () => {
  // Edge case: schemas not loaded
  it('is disabled when source schema is empty', () => {
    const wrapper = mount(ExportButton, { props: { ...defaultProps, sourceSchema: EMPTY_SCHEMA } })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('is disabled when target schema is empty', () => {
    const wrapper = mount(ExportButton, { props: { ...defaultProps, targetSchema: EMPTY_SCHEMA } })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('is disabled when both schemas are empty', () => {
    const wrapper = mount(ExportButton, {
      props: { ...defaultProps, sourceSchema: EMPTY_SCHEMA, targetSchema: EMPTY_SCHEMA },
    })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  // Scenario: Administrator downloads the mapping set as JSON file
  it('is enabled when both schemas are loaded', () => {
    const wrapper = mount(ExportButton, { props: defaultProps })
    expect(wrapper.find('button').attributes('disabled')).toBeUndefined()
  })

  it('calls downloadAsJson with all field mappings when clicked', async () => {
    const mappingsStore = useMappings()
    mappingsStore.createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })

    const wrapper = mount(ExportButton, { props: defaultProps })
    await wrapper.find('button').trigger('click')

    expect(mockDownload).toHaveBeenCalledOnce()
    const [payload, filename] = mockDownload.mock.calls[0]! as [
      { fieldMappings: unknown[] },
      string,
    ]
    expect(payload.fieldMappings).toHaveLength(1)
    expect(filename).toMatch(/^koppelingsset-\d{4}-\d{2}-\d{2}\.json$/)
  })

  it('includes source schema and target schema in the download payload', async () => {
    const wrapper = mount(ExportButton, { props: defaultProps })
    await wrapper.find('button').trigger('click')

    const [payload] = mockDownload.mock.calls[0]! as [
      { sourceSchema: { name: string }; targetSchemas: { name: string }[] },
      string,
    ]
    expect(payload.sourceSchema.name).toBe('Bron')
    expect(payload.targetSchemas[0]!.name).toBe('Doel')
  })

  it('puts the full OpenAPI specs in the payload', async () => {
    const sourceSpec = { openapi: '3.0.0', info: { title: 'Bron' } }
    const targetSpec = { openapi: '3.0.0', info: { title: 'Doel' } }
    const targetSpecs = [createTargetSpec([], { schema: loadedTarget, rawSpec: targetSpec })]
    const wrapper = mount(ExportButton, { props: { ...defaultProps, sourceSpec, targetSpecs } })
    await wrapper.find('button').trigger('click')

    expect(mockDownload.mock.calls[0]![0]).toMatchObject({
      sourceSchema: { openApiSpec: sourceSpec },
      targetSchemas: [{ openApiSpec: targetSpec }],
    })
  })

  // Scenario: The Technical Administrator sees which version was just exported
  describe('export confirmation', () => {
    const toast = () => document.body.querySelector('[data-testid="export-toast"]')
    const exportedAt = new Date('2026-10-14T09:32:00.000Z')

    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(exportedAt)
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('shows no confirmation before anything is exported', () => {
      mount(ExportButton, { props: defaultProps, attachTo: document.body })
      expect(toast()).toBeNull()
    })

    it('confirms the export version and the export date and time', async () => {
      const wrapper = mount(ExportButton, { props: defaultProps, attachTo: document.body })
      await wrapper.find('button').trigger('click')

      expect(toast()).not.toBeNull()
      expect(toast()!.getAttribute('role')).toBe('status')
      expect(toast()!.textContent).toContain('Koppelingsset geëxporteerd: versie 1')
      expect(toast()!.textContent).toContain(
        exportedAt.toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' }),
      )
    })

    it('shows the new version after each subsequent export', async () => {
      const wrapper = mount(ExportButton, { props: defaultProps, attachTo: document.body })
      await wrapper.find('button').trigger('click')
      await wrapper.find('button').trigger('click')

      expect(toast()!.textContent).toContain('versie 2')
    })

    it('closes when the close button is clicked', async () => {
      const wrapper = mount(ExportButton, { props: defaultProps, attachTo: document.body })
      await wrapper.find('button').trigger('click')

      const dismiss = document.body.querySelector<HTMLElement>(
        '[data-testid="export-toast-dismiss"]',
      )
      dismiss!.click()
      await wrapper.vm.$nextTick()

      expect(toast()).toBeNull()
    })

    it('closes by itself after 8 seconds', async () => {
      const wrapper = mount(ExportButton, { props: defaultProps, attachTo: document.body })
      await wrapper.find('button').trigger('click')

      vi.advanceTimersByTime(7999)
      await wrapper.vm.$nextTick()
      expect(toast()).not.toBeNull()

      vi.advanceTimersByTime(1)
      await wrapper.vm.$nextTick()
      expect(toast()).toBeNull()
    })
  })

  describe('incomplete target objects', () => {
    const target = buildSchema('Doel', [
      targetField,
      { ...targetField, id: 'tgt-2', name: 'zaaktype', path: 'zaak.zaaktype' },
    ])
    const dialog = '[data-testid="incomplete-export-overlay"]'

    async function clickExport() {
      useMappings().createMapping({ sourceFieldId: 'src-1', targetFieldId: 'tgt-1' })
      const wrapper = mount(ExportButton, { props: { ...defaultProps, targetSchema: target } })
      await wrapper.find('button').trigger('click')
      return wrapper
    }

    it('shows the missing required fields instead of exporting', async () => {
      const wrapper = await clickExport()

      expect(mockDownload).not.toHaveBeenCalled()
      expect(wrapper.findAll('[data-testid="missing-field"]').map((f) => f.text())).toEqual([
        'zaak.zaaktype',
      ])
    })

    it('exports anyway when the user confirms', async () => {
      const wrapper = await clickExport()
      await wrapper.find('[data-testid="save-button"]').trigger('click')

      expect(mockDownload).toHaveBeenCalledOnce()
      expect(wrapper.find(dialog).exists()).toBe(false)
    })

    it('exports nothing when the user cancels', async () => {
      const wrapper = await clickExport()
      await wrapper.find('[data-testid="cancel-button"]').trigger('click')

      expect(mockDownload).not.toHaveBeenCalled()
      expect(wrapper.find(dialog).exists()).toBe(false)
    })
  })

  // Scenario: Export button available without mappings
  it('calls downloadAsJson with empty fieldMappings when no mappings defined', async () => {
    const wrapper = mount(ExportButton, { props: defaultProps })
    await wrapper.find('button').trigger('click')

    expect(mockDownload).toHaveBeenCalledOnce()
    const [payload] = mockDownload.mock.calls[0]! as [{ fieldMappings: unknown[] }, string]
    expect(payload.fieldMappings).toHaveLength(0)
  })
})
