<script setup lang="ts">
import { ref } from 'vue'

// File picker and URL field for loading a target spec: used for the first one
// (empty column) and for adding more.
const props = defineProps<{ defaultUrl?: string }>()
const emit = defineEmits<{ file: [file: File]; url: [url: string] }>()

const urlInput = ref(props.defaultUrl ?? '')

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('file', file)
  // Otherwise choosing the same file again after an error does nothing.
  input.value = ''
}

function onUrlSubmit() {
  const url = urlInput.value.trim()
  if (url) emit('url', url)
}
</script>

<template>
  <label
    class="cursor-pointer px-3 py-1.5 text-sm rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors focus-within:ring-2 focus-within:ring-emerald-400"
  >
    Bestand kiezen
    <input
      type="file"
      accept=".yaml,.yml,.json"
      class="sr-only"
      data-testid="target-file-input"
      @change="onFileChange"
    />
  </label>

  <span class="text-xs text-slate-300">of</span>

  <form class="flex gap-2 w-full max-w-xs" @submit.prevent="onUrlSubmit">
    <input
      v-model="urlInput"
      type="url"
      placeholder="https://api.example.com/openapi.json"
      aria-label="URL van een doelschema"
      class="flex-1 min-w-0 text-xs border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-emerald-400"
      data-testid="target-url-input"
    />
    <button
      type="submit"
      class="shrink-0 px-2 py-1.5 text-xs rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
      data-testid="target-url-submit"
    >
      Laden
    </button>
  </form>
</template>
