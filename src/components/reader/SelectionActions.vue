<template>
  <HighlightPopover
    v-if="reader.selection && !draft"
    visible
    :x="reader.selection.x"
    :y="reader.selection.y"
    @select-color="save"
    @copy="copy"
    @add-note="draft = reader.selection"
  />
  <n-modal
    :show="!!draft"
    preset="card"
    title="添加批注"
    style="width: 440px"
    @update:show="cancel"
  >
    <n-space vertical>
      <p style="max-height: 120px; overflow: auto">
        {{ draft?.text }}
      </p>
      <n-input
        v-model:value="note"
        type="textarea"
        placeholder="写下你的想法"
      />
      <n-button
        type="primary"
        :loading="saving"
        @click="save('#ffcc80')"
      >
        保存划线与批注
      </n-button>
    </n-space>
  </n-modal>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useReaderStore } from '@/stores/readerStore'
import { useNoteStore } from '@/stores/noteStore'
import HighlightPopover from './HighlightPopover.vue'
const reader = useReaderStore()
const notes = useNoteStore()
const message = useMessage()
const draft = ref<typeof reader.selection>(null)
const note = ref('')
const saving = ref(false)
function cancel() {
  draft.value = reader.selection = null
  note.value = ''
}
async function copy() {
  try { await navigator.clipboard.writeText(reader.selection!.text); cancel() }
  catch { message.error('复制失败，请使用 Ctrl+C') }
}
async function save(color: string) {
  const s = draft.value ?? reader.selection
  if (!s || saving.value || !reader.currentBook || s.chapterId !== reader.currentChapter?.id) return
  saving.value = true
  const saved = await notes.addHighlight({
    bookId: reader.currentBook.id, chapterId: s.chapterId, color, text: s.text,
    startCfi: 'text:' + s.start, endCfi: 'text:' + (s.start + s.text.length), note: note.value,
  })
  saving.value = false
  if (saved) { cancel(); message.success('划线已保存') }
  else message.error('保存失败，请重试')
}
</script>
