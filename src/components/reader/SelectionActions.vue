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
    :title="tr('notes.addNote')"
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
        :placeholder="tr('ui.thoughts')"
      />
      <n-button
        type="primary"
        :loading="saving"
        @click="save('#ffcc80')"
      >
        {{ tr('ui.saveNote') }}
      </n-button>
    </n-space>
  </n-modal>
</template>
<script setup lang="ts">
import { tr } from '@/i18n'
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
  catch { message.error(tr('ui.copyHint')) }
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
  if (saved) { cancel(); message.success(tr('ui.saved')) }
  else message.error(tr('ui.saveError'))
}
</script>
