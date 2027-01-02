<template>
  <n-modal
    :show="show"
    :title="tr('ui.exportNotes')"
    preset="card"
    style="width: 420px"
    @update:show="$emit('update:show', $event)"
  >
    <div class="export-dialog">
      <div class="export-option">
        <label>{{ tr('ui.scope') }}</label>
        <n-radio-group v-model:value="scope">
          <n-radio
            value="current"
            :disabled="!bookId"
          >
            {{ tr('notes.exportCurrent') }}
          </n-radio>
          <n-radio value="all">
            {{ tr('bookmarks.filterAll') }}
          </n-radio>
        </n-radio-group>
      </div>
      <div class="export-option">
        <label>{{ tr('ui.exportFormat') }}</label>
        <n-radio-group v-model:value="format">
          <n-radio value="markdown">
            Markdown
          </n-radio>
          <n-radio value="txt">
            {{ tr('ui.txt') }}
          </n-radio>
          <n-radio value="json">
            JSON
          </n-radio>
        </n-radio-group>
      </div>
      <div class="export-preview">
        <label>{{ tr('ui.preview') }}</label>
        <pre class="preview-content">{{ preview }}</pre>
      </div>
      <div class="export-actions">
        <n-button
          type="primary"
          @click="doExport"
        >
          {{ tr('ui.exportFile') }}
        </n-button>
        <n-button @click="copyToClipboard">
          {{ tr('ui.clipboard') }}
        </n-button>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, computed, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { invoke } from '@tauri-apps/api/core'
import { useNoteStore } from '@/stores/noteStore'

const props = defineProps<{ show: boolean; bookId?: string }>()
defineEmits<{ 'update:show': [value: boolean] }>()

const noteStore = useNoteStore()
const message = useMessage()
const scope = ref<'current' | 'all'>('all')
watch(() => props.show, (show) => {
  if (show) scope.value = props.bookId ? 'current' : 'all'
}, { immediate: true })
const format = ref<'markdown' | 'txt' | 'json'>('markdown')

const preview = computed(() => {
  const bid = scope.value === 'current' ? props.bookId : undefined
  const text = noteStore.exportNotes(bid, format.value)
  return text.slice(0, 500) + (text.length > 500 ? '\n...' : '')
})

const exporting = ref(false)
async function doExport(): Promise<void> {
  if (exporting.value) return
  const bid = scope.value === 'current' ? props.bookId : undefined
  const content = noteStore.exportNotes(bid, format.value)

  const extMap = { markdown: 'md', txt: 'txt', json: 'json' }
  const ext = extMap[format.value]

  try {
    exporting.value = true
    if (await invoke<boolean>('export_text', { extension: ext, content, preferences: false })) message.success(tr('ui.exported'))
  } catch (e) {
    message.error(String(e))
  } finally { exporting.value = false }
}

async function copyToClipboard(): Promise<void> {
  const bid = scope.value === 'current' ? props.bookId : undefined
  const content = noteStore.exportNotes(bid, format.value)
  try { await navigator.clipboard.writeText(content); message.success(tr('ui.copied')) }
  catch (e) { message.error(tr('ui.copyError') + String(e)) }
}
</script>

<style scoped>
.export-dialog { display: flex; flex-direction: column; gap: 16px; }
.export-option label { display: block; font-size: 13px; color: var(--app-text-secondary); margin-bottom: 6px; }
.preview-content { max-height: 200px; overflow-y: auto; font-size: 12px; padding: 8px; background: var(--app-sidebar-hover); border-radius: 6px; white-space: pre-wrap; }
.export-actions { display: flex; gap: 8px; justify-content: flex-end; }
</style>
