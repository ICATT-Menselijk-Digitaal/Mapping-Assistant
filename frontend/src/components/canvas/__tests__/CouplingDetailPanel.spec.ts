import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import jsonata from 'jsonata'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useMappings } from '@/composables/useMappings'
import { buildSchema, type SchemaFieldNode } from '@/domain/schema'
import { analyze, isResolved } from '@/domain/coupling'
import { MAX_COMMENT_LENGTH } from '@/domain/mappingOps'
import CouplingDetailPanel from '../CouplingDetailPanel.vue'
import TruncationDialog from '../TruncationDialog.vue'

const srcNodes: SchemaFieldNode[] = [
  {
    id: 'src-str-long',
    name: 'bronveld',
    path: 'bronveld',
    dataType: 'string',
    maxLength: 200,
    required: false,
  },
  { id: 'src-compatible', name: 'naam', path: 'naam', dataType: 'string', required: false },
  { id: 'src-object', name: 'adres', path: 'adres', dataType: 'object', required: false },
  { id: 'src-date', name: 'einddatum', path: 'einddatum', dataType: 'date', required: false },
  {
    id: 'src-day',
    name: 'dag',
    path: 'dag',
    dataType: 'date',
    dateNotation: 'date',
    required: false,
  },
  { id: 'src-bool', name: 'afgerond', path: 'afgerond', dataType: 'boolean', required: false },
  { id: 'src-num', name: 'bedrag', path: 'bedrag', dataType: 'number', required: false },
]
const tgtNodes: SchemaFieldNode[] = [
  {
    id: 'tgt-str-short',
    name: 'doelveld',
    path: 'doelveld',
    dataType: 'string',
    maxLength: 50,
    required: false,
  },
  { id: 'tgt-compatible', name: 'label', path: 'label', dataType: 'string', required: false },
  {
    id: 'tgt-description',
    name: 'omschrijving',
    path: 'omschrijving',
    dataType: 'string',
    required: false,
  },
  { id: 'tgt-num', name: 'nummer', path: 'nummer', dataType: 'number', required: false },
  { id: 'tgt-bool', name: 'actief', path: 'actief', dataType: 'boolean', required: false },
  { id: 'tgt-date', name: 'datum', path: 'datum', dataType: 'date', required: false },
  {
    id: 'tgt-object',
    name: 'adresgegevens',
    path: 'adresgegevens',
    dataType: 'object',
    required: false,
  },
  {
    id: 'tgt-moment',
    name: 'moment',
    path: 'moment',
    dataType: 'date',
    dateNotation: 'date-time',
    required: true,
  },
  {
    id: 'tgt-enum',
    name: 'status',
    path: 'status',
    dataType: 'string',
    enumValues: ['open', 'dicht'],
    required: true,
  },
  { id: 'tgt-date-req', name: 'slot', path: 'slot', dataType: 'date', required: true },
  { id: 'tgt-bool-req', name: 'open', path: 'open', dataType: 'boolean', required: true },
  { id: 'tgt-array', name: 'labels', path: 'labels', dataType: 'array', required: false },
]
const sourceSchema = buildSchema('bron', srcNodes)
const targetSchema = buildSchema('doel', tgtNodes)

function mountPanel(srcId = 'src-str-long', tgtId = 'tgt-str-short') {
  const store = useMappings()
  const mapping = store.createMapping({ sourceFieldId: srcId, targetFieldId: tgtId })!
  store.selectMapping(mapping.id)
  const wrapper = mount(CouplingDetailPanel, {
    props: { sourceSchema, targetSchema },
  })
  return { wrapper, store, mapping }
}

function mountDefaultValuePanel(tgtId = 'tgt-str-short') {
  const store = useMappings()
  const mapping = store.createDefaultValueCoupling({ targetFieldId: tgtId })!
  store.selectMapping(mapping.id)
  const wrapper = mount(CouplingDetailPanel, {
    props: { sourceSchema, targetSchema },
  })
  return { wrapper, store, mapping }
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('CouplingDetailPanel — basics', () => {
  it('shows source and target field names when a mapping is selected', async () => {
    const { wrapper } = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="detail-source-field"]').text()).toContain('bronveld')
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain('doelveld')
  })

  // Scenario: Koppelingsdetail toont het volledige pad
  it('shows the full field path (not just leaf name) in source and target sections', async () => {
    const nestedSrcNodes: SchemaFieldNode[] = [
      {
        id: 'src-nested',
        name: 'postcode',
        path: 'adres.postcode',
        dataType: 'string',
        required: false,
      },
    ]
    const nestedTgtNodes: SchemaFieldNode[] = [
      {
        id: 'tgt-nested',
        name: 'postcode',
        path: 'klant.adres.postcode',
        dataType: 'string',
        required: false,
      },
    ]
    const srcSchema = buildSchema('bron', nestedSrcNodes)
    const tgtSchema = buildSchema('doel', nestedTgtNodes)
    const store = useMappings()
    const mapping = store.createMapping({
      sourceFieldId: 'src-nested',
      targetFieldId: 'tgt-nested',
    })!
    store.selectMapping(mapping.id)
    const wrapper = mount(CouplingDetailPanel, {
      props: { sourceSchema: srcSchema, targetSchema: tgtSchema },
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="detail-source-field"]').text()).toContain('adres.postcode')
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain(
      'klant.adres.postcode',
    )
  })

  it('shows compatible validation status for a compatible mapping', async () => {
    const { wrapper } = mountPanel('src-compatible', 'tgt-compatible')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain('compatibel')
  })

  it('lets AI or an own expression solve a conversion MAP has no solution for', async () => {
    const { wrapper, store, mapping } = mountPanel('src-object', 'tgt-description')
    const status = () => wrapper.find('[data-testid="detail-validation-section"]').text()
    expect(status()).toContain('Transformatie vereist')
    expect(wrapper.find('[data-testid="mismatch-solve-cast"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ai-suggestion-btn"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="add-expression-btn"]').exists()).toBe(true)

    store.setTransformationRule(mapping.id, {
      expression: 'adres.straat',
      label: 'Straat',
      source: 'manual',
      resolvesMismatch: 'cast',
    })
    await wrapper.vm.$nextTick()
    expect(status()).toContain('Alle problemen opgelost')
  })

  it('clears the selected mapping when the close button is clicked', async () => {
    const { wrapper, store } = mountPanel()
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="detail-close"]').trigger('click')
    expect(store.selectedMappingId).toBeNull()
  })

  it('does not render the panel when no mapping is selected', () => {
    const store = useMappings()
    const wrapper = mount(CouplingDetailPanel, { props: { sourceSchema, targetSchema } })
    expect(wrapper.find('[data-testid="coupling-detail-panel"]').exists()).toBe(false)
    expect(store.selectedMappingId).toBeNull()
  })
})

describe('CouplingDetailPanel — mismatch detection', () => {
  // Scenario: Detected mismatches are listed when the panel opens
  it('shows a mismatch card for detected truncation mismatch', async () => {
    const { wrapper } = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-card-truncate"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Maximale lengte overschreden')
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('● Vereist')
  })

  // Scenario: Clicking Oplossen on a mismatch card opens the correct dialog
  it('opens TruncationDialog when Oplossen is clicked on the truncation mismatch card', async () => {
    const { wrapper } = mountPanel()
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="mismatch-solve-truncate"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.findComponent(TruncationDialog).exists()).toBe(true)
  })

  // Scenario: A resolved mismatch shows confirmed status
  it('shows resolved status when a truncation rule exists', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$substring($, 0, 47) & "..."',
      label: 'Afkappen',
      source: 'mismatch-solution',
      resolvesMismatch: 'truncate',
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('✓ Opgelost')
  })

  it('turns the validation badge from "Transformatie vereist" to resolved once every mismatch is resolved', async () => {
    const { wrapper, store, mapping } = mountPanel()
    await wrapper.vm.$nextTick()
    const badge = () => wrapper.find('[data-testid="detail-validation-section"]').text()
    expect(badge()).toContain('Transformatie vereist')

    store.setTransformationRule(mapping.id, {
      expression: '$substring($, 0, 47) & "..."',
      label: 'Afkappen',
      source: 'mismatch-solution',
      resolvesMismatch: 'truncate',
    })
    await wrapper.vm.$nextTick()
    expect(badge()).toContain('Alle problemen opgelost')
  })

  it('does not show mismatch cards section when no mismatches are detected', async () => {
    const { wrapper } = mountPanel('src-compatible', 'tgt-compatible')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-card-truncate"]').exists()).toBe(false)
  })
})

describe('CouplingDetailPanel — manual mismatch resolution', () => {
  // Scenario: Administrator marks an unresolved mismatch as fixed
  it('shows Markeer als opgelost button on an unresolved mismatch with no rule', async () => {
    const { wrapper } = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-mark-resolved-truncate"]').exists()).toBe(true)
  })

  it('marks mismatch as manually resolved when Markeer als opgelost is clicked', async () => {
    const { wrapper, store, mapping } = mountPanel()
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="mismatch-mark-resolved-truncate"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(store.mappings.find((m) => m.id === mapping.id)!.manuallyResolvedMismatches).toContain(
      'truncate',
    )
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('✓ Opgelost')
  })

  // Scenario: Mismatch already resolved by a transformation rule does not show the manual toggle
  it('does not show mark-resolved toggle when mismatch is resolved by a rule', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$substring($, 0, 47) & "..."',
      label: 'Afkappen',
      source: 'mismatch-solution',
      resolvesMismatch: 'truncate',
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-mark-resolved-truncate"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="mismatch-mark-unresolved-truncate"]').exists()).toBe(false)
  })

  // Scenario: Administrator unmarks a manually resolved mismatch
  it('shows Markeer als onopgelost when mismatch is manually resolved', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.toggleManualMismatchResolution(mapping.id, 'truncate')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-mark-unresolved-truncate"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mismatch-mark-resolved-truncate"]').exists()).toBe(false)
  })

  it('reverts mismatch to unresolved when Markeer als onopgelost is clicked', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.toggleManualMismatchResolution(mapping.id, 'truncate')
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="mismatch-mark-unresolved-truncate"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(
      store.mappings.find((m) => m.id === mapping.id)!.manuallyResolvedMismatches,
    ).not.toContain('truncate')
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('● Vereist')
  })

  // Scenario: Manually resolving the last mismatch turns the mapping indicator green
  it('isResolved returns true when last mismatch is manually resolved', () => {
    const store = useMappings()
    const m = store.createMapping({
      sourceFieldId: 'src-str-long',
      targetFieldId: 'tgt-str-short',
    })!
    store.toggleManualMismatchResolution(m.id, 'truncate')
    const src = sourceSchema.byId('src-str-long')!
    const tgt = targetSchema.byId('tgt-str-short')!
    const updatedMapping = store.mappings.find((m2) => m2.id === m.id)!
    expect(isResolved(analyze(src, tgt), updatedMapping)).toBe(true)
  })
})

describe('CouplingDetailPanel — rule list', () => {
  // Only possible on a workspace or export from before the one-expression rule.
  it('makes the user pick one when an older coupling has several expressions', async () => {
    const store = useMappings()
    const rule = (expression: string) => ({
      expression,
      label: expression,
      source: 'manual' as const,
    })
    store.restoreMappings(
      [
        {
          sourceField: 'src-str-long',
          targetField: 'tgt-str-short',
          transformations: [
            { ...rule('$trim(bronveld)'), resolvesMismatch: 'truncate' as const },
            rule('$uppercase(bronveld)'),
          ],
        },
      ],
      sourceSchema,
      targetSchema,
    )
    store.selectMapping(store.mappings[0]!.id)
    const wrapper = mount(CouplingDetailPanel, { props: { sourceSchema, targetSchema } })
    const status = () => wrapper.find('[data-testid="detail-validation-section"]').text()

    expect(status()).toContain('Kies welke transformatieregel')
    expect(wrapper.find('ol').exists()).toBe(false)

    const keep = store.mappings[0]!.transformations[0]!.id
    await wrapper.find(`[data-testid="rule-keep-${keep}"]`).trigger('click')
    expect(store.mappings[0]!.transformations.map((r) => r.expression)).toEqual(['$trim(bronveld)'])
    expect(status()).toContain('Alle problemen opgelost')
    expect(wrapper.findAll('ol > li')).toHaveLength(3)
  })

  // Scenario: The inline expression editor saves a manual rule
  it('adds a manual rule when a valid JSONata expression is entered and saved', async () => {
    const { wrapper, store, mapping } = mountPanel()
    await wrapper.find('[data-testid="add-expression-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="expression-input"]').setValue('$uppercase($)')
    await wrapper.find('[data-testid="expression-save-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    const rules = store.mappings.find((m) => m.id === mapping.id)!.transformations
    expect(rules).toHaveLength(1)
    expect(rules[0]!.source).toBe('manual')
    expect(rules[0]!.expression).toBe('$uppercase($)')
  })

  // Scenario: The inline expression editor rejects invalid JSONata
  it('shows an error for invalid JSONata and does not add a rule', async () => {
    const { wrapper, store, mapping } = mountPanel()
    await wrapper.find('[data-testid="add-expression-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="expression-input"]').setValue('$string(')
    await wrapper.find('[data-testid="expression-save-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="expression-error"]').exists()).toBe(true)
    expect(store.mappings.find((m) => m.id === mapping.id)!.transformations).toHaveLength(0)
  })

  // Scenario: Deleting a rule that resolved a mismatch reverts the mismatch to unresolved
  it('reverts mismatch to unresolved when the resolving rule is deleted', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$substring($, 0, 47) & "..."',
      label: 'Afkappen',
      source: 'mismatch-solution',
      resolvesMismatch: 'truncate',
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('✓ Opgelost')

    const ruleId = store.mappings.find((m) => m.id === mapping.id)!.transformations[0]!.id
    await wrapper.find(`[data-testid="rule-delete-${ruleId}"]`).trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('● Vereist')
  })
})

describe('CouplingDetailPanel — opmerking', () => {
  // Scenario: Adding a comment to a Koppeling
  it('adds a comment via "Opmerking toevoegen" and shows it', async () => {
    const { wrapper } = mountPanel()
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-textarea"]').setValue('Belangrijke context')
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-text"]').text()).toBe('Belangrijke context')
  })

  // Scenario: A saved comment shows when it was added
  it('shows a timestamp once a comment is saved', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-textarea"]').setValue('Met tijdstempel')
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-timestamp"]').text().length).toBeGreaterThan(0)
  })

  // Scenario: Editing an existing comment
  it('edits an existing comment via the overflow menu', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setComment(mapping.id, 'Eerste versie')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="opmerking-menu-toggle"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-edit"]').trigger('click')
    const textarea = wrapper.find('[data-testid="opmerking-textarea"]')
    expect((textarea.element as HTMLTextAreaElement).value).toBe('Eerste versie')
    await textarea.setValue('Tweede versie')
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-text"]').text()).toBe('Tweede versie')
  })

  // Scenario: Removing an existing comment
  it('asks for confirmation before removing a comment, then removes it on confirm', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setComment(mapping.id, 'Weg ermee')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="opmerking-menu-toggle"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-remove"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-delete-confirmation"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="opmerking-card"]').exists()).toBe(true)

    await wrapper.find('[data-testid="opmerking-confirm-delete"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-delete-confirmation"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opmerking-card"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opmerking-add-button"]').exists()).toBe(true)
  })

  it('keeps the comment when the removal confirmation is cancelled', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setComment(mapping.id, 'Blijft staan')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="opmerking-menu-toggle"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-remove"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-delete-confirmation"] button').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-delete-confirmation"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opmerking-text"]').text()).toBe('Blijft staan')
  })

  // PR #182 review: saving blank/whitespace-only text left an inconsistent
  // state — hasComment true, but the detail view showed "Opmerking
  // toevoegen" again with no way to fix or remove it except overwriting.
  it('disables Opslaan while the draft is blank or whitespace-only', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    const saveButton = wrapper.find('[data-testid="opmerking-save-button"]')
    expect(saveButton.attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opmerking-textarea"]').setValue('   ')
    expect(saveButton.attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opmerking-textarea"]').setValue('echte tekst')
    expect(saveButton.attributes('disabled')).toBeUndefined()
  })

  it('does not let clearing an existing comment to blank save as an empty comment', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setComment(mapping.id, 'Bestaande opmerking')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="opmerking-menu-toggle"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-edit"]').trigger('click')
    await wrapper.find('[data-testid="opmerking-textarea"]').setValue('   ')
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(store.mappings[0]!.comment).toBe('Bestaande opmerking')
  })

  // Scenario: Comment length is capped while composing
  it('caps comment input at MAX_COMMENT_LENGTH characters', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    const textarea = wrapper.find('[data-testid="opmerking-textarea"]')
    expect(textarea.attributes('maxlength')).toBe(String(MAX_COMMENT_LENGTH))

    await textarea.setValue('x'.repeat(MAX_COMMENT_LENGTH + 100))
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="opmerking-text"]').text()).toHaveLength(MAX_COMMENT_LENGTH)
  })

  it('shows a character counter that turns red at the limit', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    const textarea = wrapper.find('[data-testid="opmerking-textarea"]')
    const counter = () => wrapper.find('[data-testid="opmerking-char-count"]')

    await textarea.setValue('hallo')
    expect(counter().text()).toBe(`5/${MAX_COMMENT_LENGTH}`)
    expect(counter().classes()).not.toContain('text-red-600')

    await textarea.setValue('x'.repeat(MAX_COMMENT_LENGTH))
    expect(counter().text()).toBe(`${MAX_COMMENT_LENGTH}/${MAX_COMMENT_LENGTH}`)
    expect(counter().classes()).toContain('text-red-600')
  })

  // Scenario: Comment input preserves line breaks and rejects unsafe markup
  it('preserves line breaks and never renders comment text as markup', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="opmerking-add-button"]').trigger('click')
    await wrapper
      .find('[data-testid="opmerking-textarea"]')
      .setValue('regel een\nregel twee <script>alert(1)</script>')
    await wrapper.find('[data-testid="opmerking-save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    const textEl = wrapper.find('[data-testid="opmerking-text"]')
    // Rendered via text interpolation only: the literal tag text is present
    // as text content, never parsed into a real <script> element.
    expect(textEl.text()).toContain('regel een')
    expect(textEl.text()).toContain('<script>alert(1)</script>')
    expect(textEl.find('script').exists()).toBe(false)
    expect((textEl.element as HTMLElement).style.whiteSpace).toBe('pre-wrap')
  })

  // Scenario: A comment remains reachable on an orphaned Koppeling
  it('still shows the opmerking section when the mapping is orphaned', async () => {
    const store = useMappings()
    store.restoreMappings(
      [
        {
          sourceField: 'missing-src',
          targetField: 'doelveld',
          transformations: [],
          comment: 'Overleefde de import',
          commentedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      sourceSchema,
      targetSchema,
    )
    const orphanedMapping = store.mappings[0]!
    store.selectMapping(orphanedMapping.id)
    const wrapper = mount(CouplingDetailPanel, {
      props: { sourceSchema, targetSchema },
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="coupling-detail-panel"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="opmerking-text"]').text()).toBe('Overleefde de import')
  })
})

describe('CouplingDetailPanel — default-value coupling (Feature #163)', () => {
  // Scenario: The Koppelingspaneel and transformation panel show "—" as the source
  it('shows "—" as the source and the full target path as the target', async () => {
    const { wrapper } = mountDefaultValuePanel('tgt-str-short')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="detail-source-dash"]').text()).toBe('—')
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain('doelveld')
  })

  it('closes an unsaved static-value dialog when a newly created coupling gets selected', async () => {
    const { wrapper, store } = mountDefaultValuePanel('tgt-str-short')
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="mismatch-solve-missing-source"]').trigger('click')
    await wrapper.find('[data-testid="default-value-input"]').setValue('nog niet opgeslagen')

    const next = store.createDefaultValueCoupling({ targetFieldId: 'tgt-num' })!
    store.selectMapping(next.id)
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain('nummer')
    expect(wrapper.find('[data-testid="dialog-container"]').exists()).toBe(false)
  })

  it('shows the "Transformatie vereist" validation badge, like any constrained coupling', async () => {
    const { wrapper } = mountDefaultValuePanel()
    await wrapper.vm.$nextTick()

    const badge = wrapper.find('[data-testid="detail-validation-section"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Transformatie vereist')
  })

  // Scenario: The persistent default-value problem stays visible after being resolved
  // PR #189 review (Youri): this card's unresolved badge reads "●", same as
  // every other mismatch card — the "!" in Feature #163's AC describes the
  // Koppelingspaneel row's status icon, not this card.
  it('shows a persistent "missing-source" problem card, unresolved like any other mismatch card', async () => {
    const { wrapper } = mountDefaultValuePanel()
    await wrapper.vm.$nextTick()

    const status = wrapper.find('[data-testid="mismatch-status-missing-source"]')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('●')
  })

  // Scenario: A static value matching the target type resolves the problem
  // The "Oplossen" button on the missing-source card opens StaticValueDialog
  // — the exact same pattern every other detected problem already uses.
  it('a valid static value entered via "Oplossen" resolves the problem, turning the icon to "✓"', async () => {
    const { wrapper } = mountDefaultValuePanel('tgt-str-short')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="mismatch-solve-missing-source"]').trigger('click')
    await wrapper.find('[data-testid="default-value-input"]').setValue('standaardtekst')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="dialog-container"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain(
      '✓ Opgelost',
    )
    expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain(
      'Alle problemen opgelost',
    )
  })

  // PR #189 review: "007" passes validation (it's a finite number) but is
  // not a valid JSONata literal as typed — the stored rule must use the
  // canonicalized form ("7"), not the raw input, so the export MIG receives
  // is actually parseable.
  // PR #189 review: "007" passes isFinite(Number(...)) but is not a valid
  // JSONata number literal. Rejected outright rather than silently rewritten.
  it('rejects a non-canonical number that JSONata cannot parse as a literal', async () => {
    const { wrapper, store, mapping } = mountDefaultValuePanel('tgt-num')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="mismatch-solve-missing-source"]').trigger('click')
    await wrapper.find('[data-testid="default-value-input"]').setValue('007')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="default-value-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="dialog-container"]').exists()).toBe(true)
    const stored = store.mappings.find((m) => m.id === mapping.id)!
    expect(stored.transformations).toHaveLength(0)
    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain('●')
  })

  // Kim's review of #187: the default value must appear in Transformatieregels
  // and be removable/re-enterable exactly like resolving any other mismatch —
  // removing it must flip the status back to "!".
  it('the static-value rule appears in Transformatieregels and removing it unresolves the problem', async () => {
    const { wrapper, store, mapping } = mountDefaultValuePanel('tgt-str-short')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="mismatch-solve-missing-source"]').trigger('click')
    await wrapper.find('[data-testid="default-value-input"]').setValue('test')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Standaardwaarde: test')
    const ruleId = store.mappings.find((m) => m.id === mapping.id)!.transformations[0]!.id

    await wrapper.find(`[data-testid="rule-delete-${ruleId}"]`).trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain('●')
  })

  // Scenario: A static value that does not match the target type is rejected
  it('rejects a non-numeric static value for a number target with a clear error, dialog stays open', async () => {
    const { wrapper } = mountDefaultValuePanel('tgt-num')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="mismatch-solve-missing-source"]').trigger('click')
    await wrapper.find('[data-testid="default-value-input"]').setValue('hello')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="default-value-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="dialog-container"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain('●')
  })

  it('offers "Oplossen" for boolean and date targets too', async () => {
    const boolPanel = mountDefaultValuePanel('tgt-bool')
    await boolPanel.wrapper.vm.$nextTick()
    expect(boolPanel.wrapper.find('[data-testid="mismatch-solve-missing-source"]').exists()).toBe(
      true,
    )

    const datePanel = mountDefaultValuePanel('tgt-date')
    await datePanel.wrapper.vm.$nextTick()
    expect(datePanel.wrapper.find('[data-testid="mismatch-solve-missing-source"]').exists()).toBe(
      true,
    )
  })

  // Edge Case: Default value for an object or array target field
  it('does not offer "Oplossen" for object or array targets — only the JSONata path applies', async () => {
    const objectPanel = mountDefaultValuePanel('tgt-object')
    await objectPanel.wrapper.vm.$nextTick()
    expect(objectPanel.wrapper.find('[data-testid="mismatch-solve-missing-source"]').exists()).toBe(
      false,
    )

    const arrayPanel = mountDefaultValuePanel('tgt-array')
    await arrayPanel.wrapper.vm.$nextTick()
    expect(arrayPanel.wrapper.find('[data-testid="mismatch-solve-missing-source"]').exists()).toBe(
      false,
    )
  })

  // Scenario: A JSONata expression does not auto-resolve the problem
  it('adding a JSONata expression alone does not resolve the problem; manual resolve does', async () => {
    const { wrapper, store, mapping } = mountDefaultValuePanel('tgt-object')
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="add-expression-btn"]').trigger('click')
    await wrapper.find('[data-testid="expression-input"]').setValue('{"status": "actief"}')
    await wrapper.find('[data-testid="expression-save-btn"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain('●')

    store.toggleManualMismatchResolution(mapping.id, 'missing-source')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="mismatch-status-missing-source"]').text()).toContain(
      '✓ Opgelost',
    )
  })

  // Edge Case: Closing without configuring a value
  it('closing the detail view without configuring a value leaves the coupling and its problem in place', async () => {
    const { wrapper, store, mapping } = mountDefaultValuePanel()
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="detail-close"]').trigger('click')

    expect(store.mappings).toHaveLength(1)
    expect(store.mappings[0]!.id).toBe(mapping.id)
    expect(store.mappings[0]!.transformations).toHaveLength(0)
  })

  it('Transformatieregels section is available for a source-less coupling', async () => {
    const { wrapper } = mountDefaultValuePanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Transformatieregel')
  })
})

describe('CouplingDetailPanel — alternative-storage coupling (Feature #194)', () => {
  function mountAlternativeStoragePanel(srcId = 'src-compatible') {
    const store = useMappings()
    const mapping = store.createAlternativeStorageCoupling({ sourceFieldId: srcId })!
    store.selectMapping(mapping.id)
    const wrapper = mount(CouplingDetailPanel, { props: { sourceSchema, targetSchema } })
    return { wrapper, store, mapping }
  }

  function nameAnother(srcId: string, name: string) {
    const store = useMappings()
    const other = store.createAlternativeStorageCoupling({ sourceFieldId: srcId })!
    store.setAlternativeStorage(other.id, srcId, name)
  }

  async function openNameDialog(wrapper: ReturnType<typeof mount>) {
    await wrapper.find('[data-testid="mismatch-solve-missing-target"]').trigger('click')
    return wrapper.find<HTMLInputElement>('[data-testid="alternative-storage-input"]')
  }

  // Scenario: Confirming the dialogue creates an alternative-storage coupling and opens its detail view
  it('shows "—" as the target and a persistent alternative-storage problem without AI option', async () => {
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="detail-source-field"]').text()).toContain('naam')
    expect(wrapper.find('[data-testid="detail-target-dash"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).not.toContain('ontbreekt')
    expect(wrapper.find('[data-testid="mismatch-status-missing-target"]').text()).toContain('●')
    expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain(
      'Transformatie vereist',
    )
    expect(wrapper.find('[data-testid="ai-suggestion-btn"]').exists()).toBe(false)
  })

  it('only lets the user pick a storage, without an expression step', async () => {
    const { wrapper, store, mapping } = mountAlternativeStoragePanel()
    expect(wrapper.find('[data-testid="add-expression-btn"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Nog geen opslag gekozen.')
    expect(wrapper.text()).not.toContain('Transformatieregel')

    // An expression from an earlier version stays visible and can be removed.
    store.setTransformationRule(mapping.id, { expression: '1', label: '1', source: 'manual' })
    await wrapper.vm.$nextTick()
    const { id } = store.mappings[0]!.transformations[0]!
    expect(wrapper.find(`[data-testid="rule-edit-${id}"]`).exists()).toBe(false)
    expect(wrapper.find(`[data-testid="rule-delete-${id}"]`).exists()).toBe(true)
  })

  // No name, no destination in the export — so no manual "Markeer als opgelost".
  it('offers no manual resolution for the alternative-storage problem', async () => {
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="mismatch-solve-missing-target"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mismatch-mark-resolved-missing-target"]').exists()).toBe(
      false,
    )
  })

  // Scenario: A new name can be entered when none is in use yet
  // Scenario: A resolved alternative-storage coupling shows its name and a green checkmark
  it('saving a name resolves the problem and shows the name', async () => {
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    expect(input.element.value).toBe('')
    await input.setValue('PDF')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="dialog-container"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="mismatch-status-missing-target"]').text()).toContain(
      '✓ Opgelost',
    )
    expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain(
      'Alle problemen opgelost',
    )
    expect(wrapper.find('[data-testid="detail-target-storage"]').text()).toBe('PDF')
    expect(wrapper.text()).toContain('Alternatieve opslag: PDF')
  })

  it('cannot save an empty name', async () => {
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()
    await openNameDialog(wrapper)

    expect(wrapper.find('[data-testid="save-button"]').attributes('disabled')).toBeDefined()
  })

  // Scenario: The only name in use is pre-filled
  it('pre-fills the only name in use on other couplings', async () => {
    nameAnother('src-num', 'PDF')
    const { wrapper, store, mapping } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    expect(input.element.value).toBe('PDF')
    await wrapper.find('[data-testid="save-button"]').trigger('click')

    const stored = store.mappings.find((m) => m.id === mapping.id)!
    expect(stored.transformations[0]!.solutionParams).toEqual({
      type: 'alternative-storage',
      name: 'PDF',
    })
  })

  // Kim's verification of #207: a pre-filled name looked fixed. The hint says
  // it can be changed, and the name is selected so typing replaces it.
  it('makes clear the pre-filled name can be replaced', async () => {
    nameAnother('src-num', 'PDF')
    const store = useMappings()
    const mapping = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-compatible' })!
    store.selectMapping(mapping.id)
    const wrapper = mount(CouplingDetailPanel, {
      props: { sourceSchema, targetSchema },
      attachTo: document.body,
    })
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="alternative-storage-hint"]').text()).toBe(
      'In gebruik: PDF. Je kunt ook een andere naam typen.',
    )
    expect(document.activeElement).toBe(input.element)
    expect(input.element.selectionStart).toBe(0)
    expect(input.element.selectionEnd).toBe(3)
    wrapper.unmount()
  })

  it('shows no hint when no name is in use yet', async () => {
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()
    await openNameDialog(wrapper)

    expect(wrapper.find('[data-testid="alternative-storage-hint"]').exists()).toBe(false)
  })

  // Scenario: Several names in use are offered as suggestions
  it('suggests every name in use and pre-fills none when there are several', async () => {
    nameAnother('src-num', 'PDF')
    nameAnother('src-object', 'Archief')
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    expect(input.element.value).toBe('')
    const options = wrapper.findAll('[data-testid="alternative-storage-suggestions"] option')
    expect(options.map((o) => o.attributes('value'))).toEqual(['Archief', 'PDF'])
    expect(wrapper.find('[data-testid="alternative-storage-hint"]').text()).toBe(
      'In gebruik: Archief, PDF. Kies er een of typ een nieuwe naam.',
    )
  })

  // Scenario Outline: A name that differs only in casing from a name in use triggers a warning
  it.each([
    ['PDF', 'pdf'],
    ['PDF', 'Pdf'],
    ['Archief', 'ARCHIEF'],
  ])(
    'warns about "%s" when "%s" is entered, but still allows saving it',
    async (inUse, entered) => {
      nameAnother('src-num', inUse)
      const { wrapper, store, mapping } = mountAlternativeStoragePanel()
      await wrapper.vm.$nextTick()

      const input = await openNameDialog(wrapper)
      await input.setValue(entered)

      const warning = wrapper.find('[data-testid="alternative-storage-casing-warning"]')
      expect(warning.exists()).toBe(true)
      expect(warning.text()).toContain(inUse)
      await wrapper.find('[data-testid="save-button"]').trigger('click')
      const stored = store.mappings.find((m) => m.id === mapping.id)!
      expect(stored.transformations[0]!.solutionParams).toEqual({
        type: 'alternative-storage',
        name: entered,
      })
    },
  )

  // Scenario Outline: A name that matches exactly or is genuinely new triggers no warning
  it.each(['PDF', 'Archief'])('shows no casing warning for "%s"', async (entered) => {
    nameAnother('src-num', 'PDF')
    const { wrapper } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    await input.setValue(entered)

    expect(wrapper.find('[data-testid="alternative-storage-casing-warning"]').exists()).toBe(false)
  })

  // Scenario: Spaces around a name are ignored
  it('saves a name with surrounding spaces trimmed and without a warning', async () => {
    nameAnother('src-num', 'PDF')
    const { wrapper, store, mapping } = mountAlternativeStoragePanel()
    await wrapper.vm.$nextTick()

    const input = await openNameDialog(wrapper)
    await input.setValue(' PDF ')
    expect(wrapper.find('[data-testid="alternative-storage-casing-warning"]').exists()).toBe(false)
    await wrapper.find('[data-testid="save-button"]').trigger('click')

    const stored = store.mappings.find((m) => m.id === mapping.id)!
    expect(stored.transformations[0]!.solutionParams).toEqual({
      type: 'alternative-storage',
      name: 'PDF',
    })
  })

  // Scenario: Removing the name returns the coupling to unresolved
  it('removing the alternative-storage rule makes the problem unresolved again', async () => {
    const { wrapper, store, mapping } = mountAlternativeStoragePanel()
    store.setAlternativeStorage(mapping.id, 'naam', 'PDF')
    await wrapper.vm.$nextTick()
    const ruleId = store.mappings.find((m) => m.id === mapping.id)!.transformations[0]!.id

    await wrapper.find(`[data-testid="rule-delete-${ruleId}"]`).trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="mismatch-status-missing-target"]').text()).toContain('●')
    expect(wrapper.find('[data-testid="detail-target-dash"]').exists()).toBe(true)
  })
})

describe('CouplingDetailPanel — solving flow', () => {
  type Wrapper = ReturnType<typeof mountPanel>['wrapper']
  const click = (wrapper: Wrapper, testid: string) =>
    wrapper.find(`[data-testid="${testid}"]`).trigger('click')
  const has = (wrapper: Wrapper, testid: string) =>
    wrapper.find(`[data-testid="${testid}"]`).exists()
  const expanded = (wrapper: Wrapper, testid: string) =>
    wrapper.find(`[data-testid="${testid}"]`).attributes('aria-expanded')

  beforeEach(() => vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key'))
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  function stubAi(answer: object) {
    const content = JSON.stringify(answer)
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ choices: [{ message: { content } }] }),
    } as unknown as Response)
    vi.stubGlobal('fetch', fetchSpy)
    return fetchSpy
  }

  it('shows the steps in order: detected problems, AI, own expression', () => {
    const { wrapper } = mountPanel()
    const steps = wrapper.findAll('ol > li').map((li) => li.text())
    expect(steps).toHaveLength(3)
    expect(steps[0]).toContain('Gedetecteerde problemen')
    expect(steps[1]).toContain('Laat AI een regel maken')
    expect(steps[2]).toContain('Schrijf zelf een expressie')
  })

  it('keeps the later steps collapsed while the first one can solve the problem', () => {
    const { wrapper } = mountPanel('src-compatible', 'tgt-bool')
    expect(has(wrapper, 'mismatch-solve-cast')).toBe(true)
    expect(expanded(wrapper, 'ai-step-toggle')).toBe('false')
    expect(expanded(wrapper, 'add-expression-btn')).toBe('false')
  })

  it('offers no "Oplossen" when MAP cannot solve it, and opens the AI step instead', () => {
    const { wrapper } = mountPanel('src-num', 'tgt-date-req')
    expect(has(wrapper, 'mismatch-solve-cast')).toBe(false)
    expect(has(wrapper, 'mismatch-solve-default')).toBe(false)
    expect(has(wrapper, 'mismatch-hint-cast')).toBe(true)
    expect(expanded(wrapper, 'ai-step-toggle')).toBe('true')
  })

  it.each(['cast first', 'default first'])(
    'solves a conversion and a default with one working rule (%s)',
    async (order) => {
      const { wrapper, store } = mountPanel('src-compatible', 'tgt-bool-req')
      const solve = {
        cast: async () => {
          await click(wrapper, 'mismatch-solve-cast')
          await click(wrapper, 'save-button')
        },
        default: async () => {
          await click(wrapper, 'mismatch-solve-default')
          await wrapper.find('[data-testid="default-value-input"]').setValue('false')
          await click(wrapper, 'save-button')
        },
      }
      if (order === 'cast first') {
        await solve.cast()
        await solve.default()
      } else {
        await solve.default()
        await solve.cast()
      }

      const rules = store.mappings[0]!.transformations
      expect(rules).toHaveLength(1)
      const evaluate = (naam: unknown) => jsonata(rules[0]!.expression).evaluate({ naam })
      expect(await evaluate('ja')).toBe(true)
      expect(await evaluate(null)).toBe(false)
      expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain(
        'Alle problemen opgelost',
      )
    },
  )

  it('shows the same tags as the schema panels, and the limits as text', () => {
    const { wrapper } = mountPanel('src-str-long', 'tgt-enum')
    const side = (name: string) => wrapper.find(`[data-testid="detail-${name}-field"]`)
    const tags = (name: string) =>
      side(name)
        .findAll('[data-testid="field-badges"] > span')
        .map((tag) => tag.text())
    expect(tags('source')).toEqual(['str'])
    expect(side('source').text()).toContain('max. 200 tekens')
    expect(tags('target')).toEqual(['str', 'enum', 'REQ'])
    expect(side('target').text()).toContain('vaste waarden: open, dicht')
  })

  it('solves an optional date for a required date-time field with one rule', async () => {
    const { wrapper, store } = mountPanel('src-day', 'tgt-moment')
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain('datetime')

    await click(wrapper, 'mismatch-solve-default')
    const input = wrapper.find('[data-testid="default-value-input"]')
    await input.setValue('2026-01-01')
    await click(wrapper, 'save-button')
    expect(has(wrapper, 'default-value-error')).toBe(true)
    await input.setValue('2026-01-01T12:00:00Z')
    await click(wrapper, 'save-button')
    await click(wrapper, 'mismatch-solve-date-format')
    await click(wrapper, 'save-button')

    const rules = store.mappings[0]!.transformations
    expect(rules).toHaveLength(1)
    const evaluate = (dag: unknown) => jsonata(rules[0]!.expression).evaluate({ dag })
    expect(await evaluate('2026-04-03')).toBe('2026-04-03T00:00:00Z')
    expect(await evaluate(null)).toBe('2026-01-01T12:00:00Z')
    expect(wrapper.find('[data-testid="detail-validation-section"]').text()).toContain(
      'Alle problemen opgelost',
    )
  })

  it('offers no automatic solution for a target with fixed values', async () => {
    const { wrapper, store, mapping } = mountPanel('src-bool', 'tgt-enum')
    expect(wrapper.find('[data-testid="detail-target-field"]').text()).toContain('open, dicht')
    expect(has(wrapper, 'mismatch-hint-enum')).toBe(true)
    expect(has(wrapper, 'mismatch-solve-enum')).toBe(false)
    // A default alone would pass on true/false, which the target refuses.
    expect(has(wrapper, 'mismatch-solve-default')).toBe(false)

    store.setTransformationRule(mapping.id, {
      expression: 'afgerond = true ? "dicht" : afgerond = false ? "open" : null',
      label: 'Vertaling',
      source: 'manual',
      resolvesMismatch: 'enum',
    })
    await wrapper.vm.$nextTick()
    expect(has(wrapper, 'mismatch-solve-default')).toBe(true)
  })

  it('does not ask for the target notation when the schema says it', async () => {
    const { wrapper, store } = mountPanel('src-compatible', 'tgt-moment')
    await click(wrapper, 'mismatch-solve-cast')
    expect(has(wrapper, 'cast-target-notation')).toBe(false)
    await click(wrapper, 'save-button')
    const { expression } = store.mappings[0]!.transformations[0]!
    expect(await jsonata(expression).evaluate({ naam: '2026-04-03' })).toBe('2026-04-03T00:00:00Z')
  })

  it('sends the instruction to the AI and adds the rule only once it is accepted', async () => {
    const expression = 'einddatum != null ? einddatum : $now("[Y0001]-[M01]-[D01]")'
    const fetchSpy = stubAi({ expression, label: 'Vandaag als leeg', explanation: 'Vult aan.' })
    const { wrapper, store } = mountPanel('src-date', 'tgt-date-req')

    await wrapper.find('[data-testid="ai-instruction"]').setValue('Leeg? Dan vandaag.')
    await click(wrapper, 'ai-suggestion-btn')
    await flushPromises()

    expect(fetchSpy.mock.calls[0]![1]!.body).toContain('Leeg? Dan vandaag.')
    expect(store.mappings[0]!.transformations).toHaveLength(0)
    expect(wrapper.find('[data-testid="ai-proposal"]').text()).toContain('Vandaag als leeg')

    await click(wrapper, 'ai-expression-save-btn')
    expect(store.mappings[0]!.transformations[0]).toMatchObject({
      expression,
      source: 'ai',
      resolvesMismatch: 'default',
      aiExplanation: 'Vult aan.',
    })
    expect(has(wrapper, 'ai-proposal')).toBe(false)
    expect(wrapper.find('[data-testid="mismatch-status-default"]').text()).toBe('✓ Opgelost')
  })

  it('leaves the problem open when the user unticks that the AI rule solves it', async () => {
    stubAi({ expression: '$string(einddatum)', label: 'x', explanation: '' })
    const { wrapper, store } = mountPanel('src-date', 'tgt-date-req')
    await click(wrapper, 'ai-suggestion-btn')
    await flushPromises()
    await wrapper.find('[data-testid="ai-expression-resolves-default"]').setValue(false)
    await click(wrapper, 'ai-expression-save-btn')
    expect(store.mappings[0]!.transformations).toHaveLength(1)
    expect(wrapper.find('[data-testid="mismatch-status-default"]').text()).toBe('● Vereist')
  })

  it('shows an error when the AI request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const { wrapper } = mountPanel('src-date', 'tgt-date-req')
    await click(wrapper, 'ai-suggestion-btn')
    await flushPromises()
    expect(has(wrapper, 'ai-error')).toBe(true)
  })

  it('needs an instruction before the AI can write a value without a source field', async () => {
    const { wrapper } = mountDefaultValuePanel('tgt-date')
    const button = wrapper.find('[data-testid="ai-suggestion-btn"]')
    expect(button.attributes('disabled')).toBeDefined()
    await wrapper.find('[data-testid="ai-instruction"]').setValue('de datum van vandaag')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('lets an own expression solve the open problems when the user says so', async () => {
    const { wrapper } = mountPanel()
    await wrapper.find('[data-testid="expression-input"]').setValue('$substring(bronveld, 0, 50)')
    await wrapper.find('[data-testid="expression-resolves-truncate"]').setValue(true)
    await click(wrapper, 'expression-save-btn')
    expect(wrapper.find('[data-testid="mismatch-status-truncate"]').text()).toBe('✓ Opgelost')
  })

  it('edits a rule, refusing invalid JSONata', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$uppercase(bronveld)',
      label: 'Hoofdletters',
      source: 'ai',
      aiExplanation: 'Zet om in hoofdletters.',
      resolvesMismatch: 'truncate',
    })
    await wrapper.vm.$nextTick()
    const ruleId = store.mappings[0]!.transformations[0]!.id
    await click(wrapper, `rule-edit-${ruleId}`)

    expect(expanded(wrapper, 'add-expression-btn')).toBe('true')
    const input = wrapper.find<HTMLTextAreaElement>('[data-testid="expression-input"]')
    expect(input.element.value).toBe('$uppercase(bronveld)')
    await input.setValue('$lowercase(')
    expect(has(wrapper, 'expression-error')).toBe(true)
    const save = wrapper.find('[data-testid="expression-save-btn"]')
    expect(save.attributes('disabled')).toBeDefined()

    await input.setValue('$lowercase(bronveld)')
    await save.trigger('click')
    const rule = store.mappings[0]!.transformations[0]!
    expect(rule).toMatchObject({
      expression: '$lowercase(bronveld)',
      source: 'manual',
      resolvesMismatch: 'truncate',
    })
    expect(rule.aiExplanation).toBeUndefined()
  })

  it('builds an automatic solution on top of an own expression', async () => {
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$uppercase(bronveld)',
      label: '$uppercase(bronveld)',
      source: 'manual',
    })
    await wrapper.vm.$nextTick()
    await click(wrapper, 'mismatch-solve-truncate')
    await click(wrapper, 'save-button')

    const rules = store.mappings[0]!.transformations
    expect(rules).toHaveLength(1)
    expect(rules[0]!.label).toBe('Eigen expressie + Afkappen op 50 tekens')
    const result = await jsonata(rules[0]!.expression).evaluate({ bronveld: 'a'.repeat(60) })
    expect(result).toBe('A'.repeat(47) + '...')
  })

  it('replaces the current expression with the accepted AI rule and sends it along', async () => {
    const fetchSpy = stubAi({ expression: '$trim(bronveld)', label: 'Nieuw', explanation: '' })
    const { wrapper, store, mapping } = mountPanel()
    store.setTransformationRule(mapping.id, {
      expression: '$uppercase(bronveld)',
      label: 'Oud',
      source: 'ai',
    })
    await wrapper.vm.$nextTick()
    await click(wrapper, 'ai-suggestion-btn')
    await flushPromises()

    expect(fetchSpy.mock.calls[0]![1]!.body).toContain('$uppercase(bronveld)')
    const save = wrapper.find('[data-testid="ai-expression-save-btn"]')
    expect(save.text()).toBe('Huidige regel vervangen')
    await save.trigger('click')
    expect(store.mappings[0]!.transformations.map((r) => r.label)).toEqual(['Nieuw'])
  })

  it('keeps the name of an alternative storage when an expression is set', () => {
    const store = useMappings()
    const mapping = store.createAlternativeStorageCoupling({ sourceFieldId: 'src-num' })!
    store.setAlternativeStorage(mapping.id, 'bedrag', 'PDF')
    store.setTransformationRule(mapping.id, { expression: '1', label: '1', source: 'manual' })
    const types = store.mappings[0]!.transformations.map((r) => r.resolvesMismatch)
    expect(types).toEqual(['missing-target', undefined])
  })

  it('says that the instruction is required only without a source field', () => {
    const without = mountDefaultValuePanel().wrapper.text()
    expect(without).toContain('Welke waarde moet het doelveld krijgen? (verplicht)')
    const withSource = mountPanel('src-compatible', 'tgt-compatible').wrapper.text()
    expect(withSource).toContain('Wat moet er met de waarde gebeuren? (mag leeg blijven)')
  })

  it('keeps a half-typed instruction when something else in the coupling changes', async () => {
    const { wrapper, store, mapping } = mountPanel()
    await wrapper.find('[data-testid="ai-instruction"]').setValue('half getypt')
    store.toggleManualMismatchResolution(mapping.id, 'truncate')
    await wrapper.vm.$nextTick()
    const input = wrapper.find('[data-testid="ai-instruction"]').element as HTMLTextAreaElement
    expect(input.value).toBe('half getypt')
  })
})
