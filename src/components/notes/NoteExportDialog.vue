<template>
  <n-modal
    :show="show"
    @update:show="$emit('update:show', $event)"
    title="导出笔记"
    preset="card"
    style="width: 420px"
  >
    <div class="export-dialog">
      <div class="export-option">
        <label>导出范围</label>
        <n-radio-group v-model:value="scope">
          <n-radio value="current" :disabled="!bookId">当前书籍</n-radio>
          <n-radio value="all">全部书籍</n-radio>
        </n-radio-group>
      </div>
      <div class="export-option">
        <label>导出格式</label>
        <n-radio-group v-model:value="format">
          <n-radio value="markdown">Markdown</n-radio>
          <n-radio value="txt">纯文本 (TXT)</n-radio>
          <n-radio value="json">JSON</n-radio>
        </n-radio-group>
      </div>
      <div class="export-preview">
        <label>预览</label>
        <pre class="preview-content">{{ preview }}</pre>
      </div>
      <div class="export-actions">
        <n-button type="primary" @click="doExport">导出文件</n-button>
        <n-button @click="copyToClipboard">复制到剪贴板</n-button>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useNoteStore } from '@/stores/noteStore'

const props = defineProps<{ show: boolean; bookId?: string }>()
defineEmits<{ 'update:show': [value: boolean] }>()

const noteStore = useNoteStore()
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

async function doExport(): Promise<void> {
  const bid = scope.value === 'current' ? props.bookId : undefined
  const content = noteStore.exportNotes(bid, format.value)

  const extMap = { markdown: 'md', txt: 'txt', json: 'json' }
  const ext = extMap[format.value]

  try {
    const { save } = await import('@tauri-apps/plugin-dialog')
    const path = await save({
      filters: [{ name: '文件', extensions: [ext] }],
      defaultPath: `notes-export.${ext}`,
    })
    if (path) {
      const { writeTextFile } = await import('@tauri-apps/plugin-fs')
      await writeTextFile(path, content)
    }
  } catch {
    // Fallback: download via blob
    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `notes-export.${ext}`
    a.click()
    URL.revokeObjectURL(url)
  }
}

async function copyToClipboard(): Promise<void> {
  const bid = scope.value === 'current' ? props.bookId : undefined
  const content = noteStore.exportNotes(bid, format.value)
  await navigator.clipboard.writeText(content)
}
</script>

<style scoped>
.export-dialog { display: flex; flex-direction: column; gap: 16px; }
.export-option label { display: block; font-size: 13px; color: var(--app-text-secondary); margin-bottom: 6px; }
.preview-content { max-height: 200px; overflow-y: auto; font-size: 12px; padding: 8px; background: var(--app-sidebar-hover); border-radius: 6px; white-space: pre-wrap; }
.export-actions { display: flex; gap: 8px; justify-content: flex-end; }
</style>
