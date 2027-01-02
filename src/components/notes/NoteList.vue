<template>
  <div class="note-list">
    <div
      v-if="loading"
      class="center-hint"
    >
      {{ tr('common.loading') }}
    </div>
    <div
      v-else-if="notes.length === 0"
      class="center-hint"
    >
      {{ tr('notes.empty') }}
    </div>
    <NoteCard
      v-for="note in notes"
      :key="note.id"
      :highlight="note"
      @edit="$emit('edit', $event)"
      @delete="$emit('delete', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import type { Highlight } from '@/types'
import NoteCard from './NoteCard.vue'
import { useNoteStore } from '@/stores/noteStore'

const props = defineProps<{ bookId?: string }>()
defineEmits<{ edit: [highlight: Highlight]; delete: [id: string] }>()

const noteStore = useNoteStore()
const loading = computed(() => noteStore.loading)
const notes = computed(() => props.bookId
  ? noteStore.highlights.filter(h => h.bookId === props.bookId)
  : noteStore.highlights)
</script>

<style scoped>
.note-list { display: flex; flex-direction: column; gap: 12px; }
.center-hint { text-align: center; padding: 48px 0; color: var(--app-text-secondary); font-size: 14px; }
</style>
