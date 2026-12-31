import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useApiKey } from '@/composables/useApiKey'
import type { SchemaField } from '@/types'
import { analyze, DEFAULT_VALUE_REQUIRED_ANALYSIS, MISMATCH_LABELS } from '@/domain/coupling'
import { debugLog } from '@/utils/debugLog'
import { jsonataPath, jsonataSyntaxError } from '@/utils/jsonataExpression'
import { AIKeyRejectedError, callOpenRouter, extractJsonObject } from '@/utils/openRouter'

export const MAX_INSTRUCTION_LENGTH = 500

function fieldDesc(f: SchemaField): string {
  const parts: string[] = [f.dateNotation ?? f.dataType]
  if (f.maxLength !== undefined) parts.push(`max ${f.maxLength}`)
  if (f.enumValues) parts.push(`alleen deze waarden: ${JSON.stringify(f.enumValues)}`)
  if (f.required) parts.push('vereist')
  const base = `${f.path} (${parts.join(', ')})`
  return f.description ? `${base} — ${f.description}` : base
}

function buildPrompt(
  sourceField: SchemaField | null,
  targetField: SchemaField,
  currentExpression: string | undefined,
  targetApi: string | undefined,
  instruction: string,
): string {
  const { mismatches } = sourceField
    ? analyze(sourceField, targetField)
    : DEFAULT_VALUE_REQUIRED_ANALYSIS
  const mismatchLines =
    mismatches.length > 0
      ? mismatches.map((m) => `- ${MISMATCH_LABELS[m]}`).join('\n')
      : '- geen gedetecteerde problemen'
  // The answer replaces the current expression, so it has to do all of its work.
  const currentBlock = currentExpression
    ? `\n\nHuidige expressie (jouw expressie vervangt deze; neem de werking ervan over, tenzij de instructie iets anders vraagt):\n${currentExpression}`
    : ''

  const sourceLine = sourceField
    ? `${fieldDesc(sourceField)}\nVerwijs in de expressie naar het bronveld als: ${jsonataPath(sourceField.path)}`
    : 'geen — de expressie levert zelf de waarde voor het doelveld'
  const instructionBlock = instruction
    ? `\n\nInstructie van de gebruiker (volg deze; gaat voor op je eigen inschatting):\n${instruction}`
    : ''

  return `Je bent een JSONata-expert. Analyseer de twee velden hieronder en genereer één JSONata-expressie die:
1. Alle onderstaande gedetecteerde problemen oplost.
2. Eventuele extra problemen oplost die jij zelf signaleert op basis van de veldnamen, types en beschrijvingen.

Bronveld: ${sourceLine}
Doelveld: ${fieldDesc(targetField)}${targetApi ? `\nAPI van het doelveld: ${targetApi}` : ''}

Gedetecteerde problemen:
${mismatchLines}${currentBlock}${instructionBlock}

De expressie moet ook werken als de bronwaarde ontbreekt of null is, en een waarde opleveren die past bij het type van het doelveld.

Geef je antwoord als ENKEL een geldig JSON-object. Geen markdown, geen uitleg buiten het object, geen tekst ervoor of erna:
{ "expression": "...", "label": "...", "explanation": "Leg in max 100 tekens uit waarom deze expressie gekozen is en wat hij doet." }`
}

/** An AI-written rule the user still has to review; not part of the coupling yet. */
export interface RuleProposal {
  expression: string
  label: string
  explanation: string
}

function parseProposal(raw: string): RuleProposal | null {
  const obj = extractJsonObject<Record<string, unknown>>(raw)
  if (!obj || typeof obj.expression !== 'string' || obj.expression.trim() === '') return null
  return {
    expression: obj.expression,
    label: typeof obj.label === 'string' ? obj.label : obj.expression,
    explanation: typeof obj.explanation === 'string' ? obj.explanation : '',
  }
}

const NO_USABLE_ANSWER =
  'De AI gaf geen bruikbare regel. Probeer het opnieuw of omschrijf preciezer wat er moet gebeuren.'

function errorMessage(e: unknown): string {
  return e instanceof AIKeyRejectedError
    ? 'Je API-sleutel is geweigerd. Controleer de sleutel in het tabblad AI Suggesties.'
    : 'De AI-dienst is niet bereikbaar. Probeer het later opnieuw.'
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record
  return rest
}

export const useTransformationSuggestions = defineStore('transformationSuggestions', () => {
  const loadingMappingIds = ref(new Set<string>())
  const isLoading = computed(() => loadingMappingIds.value.size > 0)
  // Keyed by mapping id: an answer that arrives after the user opened another
  // coupling still ends up at the coupling it was asked for.
  const proposals = ref<Record<string, RuleProposal>>({})
  const errors = ref<Record<string, string>>({})

  function discardProposal(mappingId: string): void {
    proposals.value = without(proposals.value, mappingId)
  }

  /** Ask the AI for a rule. The result lands in `proposals` or `errors`. */
  async function generateSuggestion(
    mappingId: string,
    sourceField: SchemaField | null,
    targetField: SchemaField,
    currentExpression?: string,
    targetApi?: string,
    instruction = '',
  ): Promise<void> {
    if (loadingMappingIds.value.has(mappingId)) return
    loadingMappingIds.value = new Set(loadingMappingIds.value).add(mappingId)
    errors.value = without(errors.value, mappingId)

    try {
      const apiKey = await useApiKey().getKey()
      if (!apiKey) return // the user closed the key prompt

      const prompt = buildPrompt(
        sourceField,
        targetField,
        currentExpression,
        targetApi,
        instruction.trim(),
      )
      debugLog(`[AI Suggestie] Prompt:\n${prompt}`)
      const raw = await callOpenRouter({
        apiKey,
        maxTokens: 800,
        messages: [{ role: 'user', content: prompt }],
      })
      debugLog(`[AI Suggestie] Response:\n${raw}`)

      const proposal = parseProposal(raw)
      if (!proposal || jsonataSyntaxError(proposal.expression) !== null) {
        errors.value = { ...errors.value, [mappingId]: NO_USABLE_ANSWER }
        return
      }
      proposals.value = { ...proposals.value, [mappingId]: proposal }
    } catch (e) {
      errors.value = { ...errors.value, [mappingId]: errorMessage(e) }
    } finally {
      const next = new Set(loadingMappingIds.value)
      next.delete(mappingId)
      loadingMappingIds.value = next
    }
  }

  return { isLoading, loadingMappingIds, proposals, errors, generateSuggestion, discardProposal }
})
