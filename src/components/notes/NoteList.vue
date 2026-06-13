<template>
  <div class="note-list">
    <div v-if="loading" class="center-hint">加载中...</div>
    <div v-else-if="notes.length === 0" class="center-hint">暂无笔记</div>
    <NoteCard
      v-for="note in notes"
      :key="note.id"
      :highlight="note"
      @edit="handleEdit"
      @delete="handleDelete"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import type { Highlight, Book } from '@/types'
import NoteCard from './NoteCard.vue'
import { useNoteStore } from '@/stores/noteStore'

const props = defineProps<{ bookId?: string; bookMap?: Map<string, Book> }>()

const noteStore = useNoteStore()
const notes = ref<Highlight[]>([])
const loading = ref(false)

onMounted(async () => {
  loading.value = true
  if (props.bookId) {
    await noteStore.loadBookHighlights(props.bookId)
  } else {
    await noteStore.loadAllHighlights()
  }
  notes.value = props.bookId
    ? noteStore.highlights.filter(h => h.bookId === props.bookId)
    : noteStore.highlights
  loading.value = false
})

watch(() => props.bookId, async (bid) => {
  notes.value = bid
    ? noteStore.highlights.filter(h => h.bookId === bid)
    : noteStore.highlights
})
</script>

<style scoped>
.note-list { display: flex; flex-direction: column; gap: 12px; }
.center-hint { text-align: center; padding: 48px 0; color: var(--app-text-secondary); font-size: 14px; }
</style>
