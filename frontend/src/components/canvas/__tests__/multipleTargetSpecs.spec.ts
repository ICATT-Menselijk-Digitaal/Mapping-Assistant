// Several API specs on the target side: how every canvas component shows which
// spec a field, line or coupling belongs to.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { AiSuggestion } from '@/types'
import { buildSchema, withSpec, type SchemaFieldNode } from '@/domain/schema'
import { createTargetSpec, mergeTargetSpecs, type TargetSpec } from '@/domain/targetSpecs'
import { useAISuggestions } from '@/composables/useAISuggestions'
import { useMappings } from '@/composables/useMappings'
import AISuggestionPanel from '../AISuggestionPanel.vue'
import ConnectionLines from '../ConnectionLines.vue'
import CouplingDetailPanel from '../CouplingDetailPanel.vue'
import MappingCanvas from '../MappingCanvas.vue'
import MappingOverview from '../MappingOverview.vue'
import SourceSchemaPanel from '../SourceSchemaPanel.vue'

function leaf(path: string): SchemaFieldNode {
  return {
    id: path,
    name: path.split('.').pop()!,
    path,
    dataType: 'string',
    required: false,
  }
}
function specs(...apis: [name: string, paths: string[]][]): TargetSpec[] {
  return apis.reduce<TargetSpec[]>(
    (list, [name, paths]) => [
      ...list,
      createTargetSpec(list, { schema: buildSchema(name, paths.map(leaf)), rawSpec: null }),
    ],
    [],
  )
}

const sourceSchema = buildSchema('Bron', ['a', 'b', 'c'].map(leaf))
// "Zaak.id" exists in both APIs.
const twoSpecs = specs(
  ['Zaken API', ['Zaak.id', 'Zaak.titel', 'Status.code']],
  ['Klanten API', ['Zaak.id', 'Klant.naam']],
)
const targetSchema = mergeTargetSpecs(twoSpecs)
const singleSchema = mergeTargetSpecs(twoSpecs.slice(0, 1))
const [zaken, klanten] = targetSchema.specs
const ZAAK_ID = 'zaken-api#/Zaak.id'
const KLANT_ZAAK_ID = 'klanten-api#/Zaak.id'

let pinia: ReturnType<typeof createPinia>
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  Element.prototype.scrollIntoView = vi.fn<() => void>()
})
enableAutoUnmount(afterEach)

const t = (id: string) => `[data-testid="${id}"]`

function couple() {
  const store = useMappings()
  store.createMapping({ sourceFieldId: 'a', targetFieldId: ZAAK_ID })
  store.createMapping({ sourceFieldId: 'b', targetFieldId: KLANT_ZAAK_ID })
  store.createAlternativeStorageCoupling({ sourceFieldId: 'c' })
  return store
}

describe('target panel', () => {
  const mountPanel = (schema = targetSchema) =>
    mount(SourceSchemaPanel, { global: { plugins: [pinia] }, props: { schema, side: 'target' } })

  it('groups the fields under a header per spec, with its own count', () => {
    couple()
    const wrapper = mountPanel()
    const headers = ['zaken-api', 'klanten-api'].map((id) => wrapper.get(t(`spec-toggle-${id}`)))
    expect(headers.map((h) => h.text())).toEqual([
      expect.stringContaining('Zaken API'),
      expect.stringContaining('Klanten API'),
    ])
    expect(wrapper.get(t('spec-counter-zaken-api')).text()).toBe('1 / 3')
    expect(wrapper.get(t('spec-counter-klanten-api')).text()).toBe('1 / 2')
    // The same path is a different row in each spec.
    const section = wrapper.get(t('spec-section-klanten-api'))
    expect(section.find(`[data-field-id="${KLANT_ZAAK_ID}"]`).exists()).toBe(true)
    expect(section.find(`[data-field-id="${ZAAK_ID}"]`).exists()).toBe(false)
  })

  it('filters on one spec, on several, and back to all', async () => {
    const three = mergeTargetSpecs(specs(['A', ['X.a']], ['B', ['X.b']], ['C', ['X.c']]))
    const wrapper = mountPanel(three)
    const visible = () =>
      ['a', 'b', 'c'].filter((id) => wrapper.find(t(`spec-section-${id}`)).exists())

    await wrapper.get(t('spec-filter-a')).trigger('click')
    expect(visible()).toEqual(['a'])
    expect(wrapper.get(t('spec-filter-a')).attributes('aria-pressed')).toBe('true')
    await wrapper.get(t('spec-filter-c')).trigger('click')
    expect(visible()).toEqual(['a', 'c'])
    await wrapper.get(t('spec-filter-a')).trigger('click')
    expect(visible()).toEqual(['c'])
    await wrapper.get(t('spec-filter-all')).trigger('click')
    expect(visible()).toEqual(['a', 'b', 'c'])
  })

  it('combines the spec filter with search and status', async () => {
    couple()
    const wrapper = mountPanel()
    await wrapper.get(t('search-input')).setValue('titel')
    expect(wrapper.find(t('spec-section-zaken-api')).exists()).toBe(true)
    expect(wrapper.find(t('spec-section-klanten-api')).exists()).toBe(false)

    await wrapper.get(t('spec-filter-klanten-api')).trigger('click')
    expect(wrapper.find(t('no-results')).exists()).toBe(true)

    await wrapper.get(t('search-input')).setValue('')
    await wrapper.get(t('filter-mapped')).trigger('click')
    const ids = wrapper.findAll('[data-field-id]').map((r) => r.attributes('data-field-id'))
    expect(ids).toEqual([KLANT_ZAAK_ID])
  })

  it('opens same-named groups of two specs independently', async () => {
    const wrapper = mountPanel()
    await wrapper.get(t('schema-group-toggle-klanten-api#/Zaak')).trigger('click')
    const display = (id: string) =>
      wrapper.get(t(`schema-group-fields-${id}#/Zaak`)).attributes('style') ?? ''
    expect(display('klanten-api')).not.toContain('none')
    expect(display('zaken-api')).toContain('none')
  })

  it('reveals a field whose spec is filtered out and collapsed', async () => {
    const wrapper = mountPanel()
    await wrapper.get(t('spec-toggle-klanten-api')).trigger('click')
    await wrapper.get(t('spec-filter-zaken-api')).trigger('click')
    const redraw = vi.fn<() => void>()
    window.addEventListener('schema-panel-toggle', redraw, { once: true })
    await wrapper.vm.scrollToField(KLANT_ZAAK_ID)
    // Without this the lines keep pointing at the old place if nothing scrolls.
    expect(redraw).toHaveBeenCalled()
    await flushPromises()

    expect(wrapper.find(t('spec-section-klanten-api')).exists()).toBe(true)
    expect(wrapper.get(t('spec-toggle-klanten-api')).attributes('aria-expanded')).toBe('true')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('starts the groups of a later added spec collapsed', async () => {
    const wrapper = mountPanel(singleSchema)
    await wrapper.setProps({ schema: targetSchema })
    expect(wrapper.get(t('schema-group-fields-klanten-api#/Zaak')).attributes('style')).toContain(
      'none',
    )
  })

  it('explains a spec without fields, and shows no filter for a single spec', () => {
    const wrapper = mountPanel(mergeTargetSpecs(specs(['Leeg', []])))
    expect(wrapper.get(t('spec-empty-leeg')).text()).toContain('POST')
    expect(wrapper.find(t('spec-remove-leeg')).exists()).toBe(true)
    expect(wrapper.find(t('spec-filter-all')).exists()).toBe(false)
  })
})

describe('canvas', () => {
  const mountCanvas = (schema = targetSchema) =>
    mount(MappingCanvas, {
      global: { plugins: [pinia] },
      props: { sourceSchema, targetSchema: schema, targetLabel: "Doelschema's" },
    })

  it('adds a spec next to the loaded ones; the form stays open until it is there', async () => {
    const wrapper = mountCanvas(singleSchema)
    expect(wrapper.find(t('target-add-form')).exists()).toBe(false)
    const redraw = vi.fn<() => void>()
    window.addEventListener('schema-panel-toggle', redraw, { once: true })
    await wrapper.get(t('target-add-spec')).trigger('click')
    expect(redraw).toHaveBeenCalled()
    await wrapper.get(t('target-url-input')).setValue('https://example.com/klanten.json')
    await wrapper.get(`${t('target-add-form')} form`).trigger('submit')

    expect(wrapper.emitted('TargetUrlEntered')).toEqual([['https://example.com/klanten.json']])
    expect(wrapper.find(t('target-add-form')).exists()).toBe(true)
    await wrapper.setProps({ targetSchema })
    expect(wrapper.find(t('target-add-form')).exists()).toBe(false)
  })

  it('couples to the clicked spec when both have the same path', async () => {
    const wrapper = mountCanvas()
    await wrapper.get('[data-field-id="a"]').trigger('click')
    await wrapper.get(`[data-field-id="${KLANT_ZAAK_ID}"]`).trigger('click')
    await wrapper.get('[data-field-id="b"]').trigger('click')
    await wrapper.get(`[data-field-id="${ZAAK_ID}"]`).trigger('click')
    expect(useMappings().mappings.map((m) => m.targetFieldId)).toEqual([KLANT_ZAAK_ID, ZAAK_ID])
  })

  it('confirms before removing a spec and says how many couplings go with it', async () => {
    couple()
    const wrapper = mountCanvas()
    const overlay = t('remove-spec-confirm-overlay')
    await wrapper.get(t('spec-remove-zaken-api')).trigger('click')
    expect(wrapper.get(overlay).text()).toContain('Zaken API')
    expect(wrapper.get(t('remove-spec-coupling-count')).text()).toBe('1 koppeling')

    await wrapper.get(`${overlay} ${t('cancel-button')}`).trigger('click')
    expect(wrapper.emitted('TargetSpecRemoved')).toBeUndefined()

    await wrapper.get(t('spec-remove-zaken-api')).trigger('click')
    await wrapper.get(`${overlay} ${t('save-button')}`).trigger('click')
    expect(wrapper.emitted('TargetSpecRemoved')).toEqual([['zaken-api']])
    expect(wrapper.find(overlay).exists()).toBe(false)
  })
})

describe('source spec', () => {
  const bron = withSpec(sourceSchema, { id: 'bron', name: 'DET', color: '#1e40af' })
  const mountSource = () =>
    mount(MappingCanvas, {
      global: { plugins: [pinia] },
      props: { sourceSchema: bron, targetSchema, sourceLabel: 'Bronschema' },
    })

  it('has the same header as a target spec, but no filter and no way to add another', () => {
    couple()
    const column = mountSource().get(t('source-column'))
    expect(column.get(t('spec-toggle-bron')).text()).toContain('DET')
    expect(column.get(t('spec-counter-bron')).text()).toBe('3 / 3')
    expect(column.findAll('[data-field-side="source"]')).toHaveLength(3)
    expect(column.find(t('spec-filter-all')).exists()).toBe(false)
    expect(column.text()).not.toContain('+ Schema')
    expect(column.find('input[type="file"]').exists()).toBe(false)
  })

  it('opens again when a coupling is selected while it is collapsed', async () => {
    const store = couple()
    const wrapper = mountSource()
    await wrapper.get(t('spec-toggle-bron')).trigger('click')
    expect(wrapper.get(t('spec-toggle-bron')).attributes('aria-expanded')).toBe('false')
    store.selectMapping(store.mappings[0]!.id)
    await flushPromises()
    expect(wrapper.get(t('spec-toggle-bron')).attributes('aria-expanded')).toBe('true')
  })

  it('confirms before removing it, counting only couplings with a source field', async () => {
    couple().createDefaultValueCoupling({ targetFieldId: 'zaken-api#/Zaak.titel' })
    const wrapper = mountSource()
    const overlay = t('remove-spec-confirm-overlay')
    await wrapper.get(t('spec-remove-bron')).trigger('click')
    expect(wrapper.get(overlay).text()).toContain('Bronschema verwijderen?')
    expect(wrapper.get(t('remove-spec-coupling-count')).text()).toBe('3 koppelingen')
    await wrapper.get(`${overlay} ${t('save-button')}`).trigger('click')
    expect(wrapper.emitted('SourceRemoved')).toHaveLength(1)
    expect(wrapper.emitted('TargetSpecRemoved')).toBeUndefined()
  })
})

describe('connection lines', () => {
  async function strokes(schema: typeof targetSchema) {
    couple()
    const host = document.createElement('div')
    for (const [side, id] of [
      ['source', 'a'],
      ['source', 'b'],
      ['target', ZAAK_ID],
      ['target', KLANT_ZAAK_ID],
    ] as const) {
      const row = document.createElement('div')
      row.dataset.fieldSide = side
      row.dataset.fieldId = id
      host.append(row)
    }
    document.body.append(host)
    const wrapper = mount(ConnectionLines, {
      global: { plugins: [pinia] },
      attachTo: document.body,
      props: { sourceSchema, targetSchema: schema },
    })
    await flushPromises()
    host.remove()
    return wrapper.findAll(t('connection-path')).map((p) => p.attributes('stroke'))
  }

  it('have the colour of the spec they lead to', async () => {
    expect(await strokes(targetSchema)).toEqual([zaken!.color, klanten!.color])
  })

  it('keep the default colour with a single spec', async () => {
    expect(new Set(await strokes(singleSchema))).toEqual(new Set(['#6366f1']))
  })

  it('end at the spec header when the spec is collapsed', async () => {
    couple()
    const rect = (y: number, height: number) => () =>
      ({ left: 100, right: 200, top: y, height, width: 100, bottom: y + height }) as DOMRect
    const host = document.createElement('div')
    host.innerHTML = `
      <div data-field-side="source" data-field-id="b"></div>
      <section data-spec-section="target:klanten-api">
        <button data-anchor-spec="target:klanten-api"></button>
        <div data-field-side="target" data-field-in-group="target:klanten-api#/Zaak"></div>
      </section>`
    const [source, , header, field] = [...host.querySelectorAll<HTMLElement>('*')]
    field!.dataset.fieldId = KLANT_ZAAK_ID
    source!.getBoundingClientRect = rect(0, 20)
    header!.getBoundingClientRect = rect(40, 20)
    document.body.append(host)
    const wrapper = mount(ConnectionLines, {
      global: { plugins: [pinia] },
      attachTo: document.body,
      props: { sourceSchema, targetSchema },
    })
    await flushPromises()
    host.remove()
    expect(wrapper.get(t('connection-path')).attributes('d')).toMatch(/50$/)
  })
})

describe('coupling overview', () => {
  const mountOverview = (schema = targetSchema) =>
    mount(MappingOverview, {
      global: { plugins: [pinia] },
      props: { sourceSchema, targetSchema: schema },
    })

  it('names the spec on every coupling that has a target field', () => {
    couple()
    const badges = mountOverview()
      .findAll(t('mapping-row'))
      .map((row) => row.findAll(t('spec-badge')).map((b) => b.text()))
    expect(badges).toEqual([['Zaken API'], ['Klanten API'], []])
  })

  it('filters the couplings on one or more specs', async () => {
    couple()
    const wrapper = mountOverview()
    const rows = () => wrapper.findAll(t('mapping-row')).length
    await wrapper.get(t('spec-filter-klanten-api')).trigger('click')
    expect(rows()).toBe(1)
    expect(wrapper.get(t('mapping-row')).text()).toContain('Klanten API')
    await wrapper.get(t('spec-filter-all')).trigger('click')
    expect(rows()).toBe(3)
  })

  it('shows the plain path and the spec of a field that no longer exists', () => {
    const store = useMappings()
    store.restoreMappings(
      [
        {
          sourceField: 'a',
          targetSchemaId: 'zaken-api',
          targetField: 'Zaak.weg',
          transformations: [],
        },
      ],
      sourceSchema,
      targetSchema,
    )
    const row = mountOverview().get(t('mapping-row'))
    expect(row.text()).toContain('Zaak.weg')
    expect(row.text()).not.toContain('#/')
    expect(row.get(t('spec-badge')).text()).toBe('Zaken API')
  })

  it('shows no badges or filter with a single spec', () => {
    useMappings().createMapping({ sourceFieldId: 'a', targetFieldId: ZAAK_ID })
    const wrapper = mountOverview(singleSchema)
    expect(wrapper.find(t('spec-badge')).exists()).toBe(false)
    expect(wrapper.find(t('spec-filter-all')).exists()).toBe(false)
  })
})

describe('detail and suggestions', () => {
  it('names the spec in the coupling detail, also when there is only one', () => {
    const store = useMappings()
    store.selectMapping(store.createMapping({ sourceFieldId: 'a', targetFieldId: ZAAK_ID })!.id)
    const wrapper = mount(CouplingDetailPanel, {
      global: { plugins: [pinia] },
      props: { sourceSchema, targetSchema: singleSchema },
    })
    expect(wrapper.get(`${t('detail-target-field')} ${t('spec-badge')}`).text()).toBe('Zaken API')
  })

  it('names the spec on a suggestion card', async () => {
    const wrapper = mount(AISuggestionPanel, {
      global: { plugins: [pinia], stubs: { Teleport: true } },
      props: { sourceSchema, targetSchema },
    })
    useAISuggestions().suggestions = [
      {
        id: '1',
        sourceFieldId: 'a',
        targetFieldId: KLANT_ZAAK_ID,
        confidenceScore: 0.9,
        status: 'pending',
      },
    ] as AiSuggestion[]
    await flushPromises()
    const card = wrapper.get(t('suggestion-card'))
    expect(card.text()).toContain('Zaak.id')
    expect(card.get(t('spec-badge')).text()).toBe('Klanten API')
  })
})
