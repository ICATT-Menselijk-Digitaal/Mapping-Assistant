import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import jsonata from 'jsonata'
import { useMappings } from '@/composables/useMappings'
import type { SchemaField } from '@/types'
import TruncationDialog from '../TruncationDialog.vue'
import DefaultValueDialog from '../DefaultValueDialog.vue'
import CastConfirmDialog from '../CastConfirmDialog.vue'

beforeEach(() => {
  setActivePinia(createPinia())
})

function field(overrides: Partial<SchemaField>): SchemaField {
  return {
    id: 'f',
    name: 'veld',
    path: 'zaak.veld',
    dataType: 'string',
    required: false,
    ...overrides,
  }
}

describe('TruncationDialog', () => {
  function mount_() {
    const store = useMappings()
    const mapping = store.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!
    return {
      wrapper: mount(TruncationDialog, {
        props: { mappingId: mapping.id, sourcePath: 'zaak.omschrijving' },
      }),
      store,
      mapping,
    }
  }

  it('saves a truncation rule on confirm', async () => {
    const { wrapper, store, mapping } = mount_()
    await wrapper.find('input[type="number"]').setValue('50')
    await wrapper.find('[data-testid="save-button"]').trigger('click')

    const rules = store.mappings.find((m) => m.id === mapping.id)!.transformations
    expect(rules).toHaveLength(1)
    expect(rules[0]!.resolvesMismatch).toBe('truncate')
    expect(rules[0]!.source).toBe('mismatch-solution')
    expect(rules[0]!.solutionParams).toEqual({ type: 'truncate', maxLength: 50 })
  })

  it('emits close after save', async () => {
    const { wrapper } = mount_()
    await wrapper.find('input[type="number"]').setValue('50')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('disables save button when input is empty', () => {
    const { wrapper } = mount_()
    const btn = wrapper.find('[data-testid="save-button"]')
    expect((btn.element as HTMLButtonElement).disabled).toBe(true)
  })

  it('emits close on cancel without adding a rule', async () => {
    const { wrapper, store, mapping } = mount_()
    await wrapper.find('[data-testid="cancel-button"]').trigger('click')
    expect(wrapper.emitted('close')).toBeTruthy()
    expect(store.mappings.find((m) => m.id === mapping.id)!.transformations).toHaveLength(0)
  })
})

describe('TruncationDialog — limits', () => {
  it.each(['60', '0', '2.5'])('cannot save %s for a target of 50 characters', async (value) => {
    const wrapper = mount(TruncationDialog, {
      props: { mappingId: 'x', sourcePath: 'zaak.veld', targetMaxLength: 50 },
    })
    await wrapper.find('input[type="number"]').setValue(value)
    expect(wrapper.find('[data-testid="save-button"]').attributes('disabled')).toBeDefined()
  })
})

describe('DefaultValueDialog', () => {
  function mount_(target: Partial<SchemaField> = {}) {
    const store = useMappings()
    const mapping = store.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!
    const wrapper = mount(DefaultValueDialog, {
      props: { mappingId: mapping.id, sourcePath: 'zaak.veld', targetField: field(target) },
    })
    const rule = () => store.mappings.find((m) => m.id === mapping.id)!.transformations[0]
    return { wrapper, rule }
  }
  const evaluate = (expression: string) => jsonata(expression).evaluate({ zaak: { veld: null } })

  it.each([
    ['string', 'onbekend', 'onbekend'],
    ['number', '42', 42],
    ['boolean', 'false', false],
    ['date', '2026-01-31', '2026-01-31'],
  ] as const)(
    'saves a %s default in the type of the target',
    async (dataType, entered, expected) => {
      const { wrapper, rule } = mount_({ dataType })
      await wrapper.find('[data-testid="default-value-input"]').setValue(entered)
      await wrapper.find('[data-testid="save-button"]').trigger('click')
      expect(rule()!.resolvesMismatch).toBe('default')
      expect(rule()!.source).toBe('mismatch-solution')
      expect(await evaluate(rule()!.expression)).toBe(expected)
    },
  )

  it('refuses a text as default for a date', async () => {
    const { wrapper, rule } = mount_({ dataType: 'date' })
    await wrapper.find('[data-testid="default-value-input"]').setValue('onbekend')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    expect(wrapper.find('[data-testid="default-value-error"]').exists()).toBe(true)
    expect(rule()).toBeUndefined()
  })

  it('only offers the allowed values of an enum target', () => {
    const { wrapper } = mount_({ enumValues: ['open', 'dicht'] })
    const options = wrapper.findAll('[data-testid="default-value-input"] option')
    expect(options.map((o) => o.attributes('value'))).toEqual(['', 'open', 'dicht'])
  })

  it('disables save button when input is empty', () => {
    const { wrapper } = mount_()
    expect(wrapper.find('[data-testid="save-button"]').attributes('disabled')).toBeDefined()
  })
})

describe('CastConfirmDialog', () => {
  function mount_(source: Partial<SchemaField>, target: Partial<SchemaField>) {
    const store = useMappings()
    const mapping = store.createMapping({ sourceFieldId: 'src', targetFieldId: 'tgt' })!
    const wrapper = mount(CastConfirmDialog, {
      props: { mappingId: mapping.id, sourceField: field(source), targetField: field(target) },
    })
    const rule = () => store.mappings.find((m) => m.id === mapping.id)!.transformations[0]
    return { wrapper, rule }
  }

  it('saves a cast rule on confirm without user input', async () => {
    const { wrapper, rule } = mount_({ dataType: 'boolean' }, { dataType: 'number' })
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    expect(rule()!.resolvesMismatch).toBe('cast')
    expect(rule()!.source).toBe('mismatch-solution')
    expect(await jsonata(rule()!.expression).evaluate({ zaak: { veld: true } })).toBe(1)
  })

  it('describes the types in plain Dutch', () => {
    const { wrapper } = mount_({ dataType: 'string' }, { dataType: 'boolean' })
    expect(wrapper.text()).toContain('Van tekst naar ja/nee')
  })

  it('converts text to yes/no with the texts the user gives', async () => {
    const { wrapper, rule } = mount_({}, { dataType: 'boolean' })
    await wrapper.find('[data-testid="cast-true-values"]').setValue('Actief, open')
    await wrapper.find('[data-testid="cast-otherwise"]').setValue('false')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    const evaluate = (veld: string) => jsonata(rule()!.expression).evaluate({ zaak: { veld } })
    expect(await evaluate('actief')).toBe(true)
    expect(await evaluate('iets anders')).toBe(false)
  })

  it('refuses a text that means both yes and no', async () => {
    const { wrapper } = mount_({}, { dataType: 'boolean' })
    await wrapper.find('[data-testid="cast-true-values"]').setValue('ja, NEE')
    expect(wrapper.find('[data-testid="cast-overlap"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="save-button"]').attributes('disabled')).toBeDefined()
  })

  it('makes the user choose for other texts when the target may not stay empty', async () => {
    const { wrapper } = mount_({ required: true }, { dataType: 'boolean', required: true })
    const save = wrapper.find('[data-testid="save-button"]')
    expect(save.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="cast-otherwise"] option[value="null"]').exists()).toBe(false)
    await wrapper.find('[data-testid="cast-otherwise"]').setValue('false')
    expect(save.attributes('disabled')).toBeUndefined()
  })
})
