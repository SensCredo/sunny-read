<template>
  <DefaultLayout>
    <div class="notes-page">
      <div class="page-header">
        <h1>{{ tr('notes.title') }}</h1>
        <div class="header-actions">
          <n-select
            v-model:value="filterBookId"
            :options="bookOptions"
            :placeholder="tr('bookmarks.filterAll')"
            clearable
            size="small"
            style="width: 200px"
          />
          <n-button
            secondary
            @click="showExport = true"
          >
            <template #icon>
              <n-icon><DownloadOutline /></n-icon>
            </template>
            {{ tr('notes.export') }}
          </n-button>
        </div>
      </div>

      <NoteList
        :book-id="filterBookId || undefined"
        @edit="handleEdit"
        @delete="handleDelete"
      />

      <n-modal
        v-if="editingNote"
        :show="!!editingNote"
        :title="tr('ui.editNote')"
        preset="card"
        style="width: 440px"
        @update:show="editingNote = null"
      >
        <div class="edit-note-dialog">
          <p class="highlight-preview">
            「{{ editingNote.text }}」
          </p>
          <n-input
            v-model:value="editNoteText"
            type="textarea"
            :placeholder="tr('ui.comment')"
            :rows="4"
          />
          <div class="edit-actions">
            <n-button @click="editingNote = null">
              {{ tr('common.cancel') }}
            </n-button>
            <n-button
              type="primary"
              @click="saveNote"
            >
              {{ tr('common.save') }}
            </n-button>
          </div>
        </div>
      </n-modal>
    </div>

    <NoteExportDialog
      v-model:show="showExport"
      :book-id="filterBookId || undefined"
    />
  </DefaultLayout>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, computed, onMounted } from 'vue'
import { DownloadOutline } from '@vicons/ionicons5'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import NoteList from '@/components/notes/NoteList.vue'
import NoteExportDialog from '@/components/notes/NoteExportDialog.vue'
import { useNoteStore } from '@/stores/noteStore'
import { useBookStore } from '@/stores/bookStore'
import type { Highlight } from '@/types'

const noteStore = useNoteStore()
const bookStore = useBookStore()
const filterBookId = ref<string | null>(null)
const showExport = ref(false)
const editingNote = ref<Highlight | null>(null)
const editNoteText = ref('')

const bookOptions = computed(() => [
  ...bookStore.books.map(b => ({ label: b.title, value: b.id })),
])

onMounted(async () => {
  await noteStore.loadAllHighlights()
  if (bookStore.books.length === 0) await bookStore.loadBooks()
})

function handleEdit(note: Highlight): void {
  editingNote.value = note
  editNoteText.value = note.note
}

async function saveNote(): Promise<void> {
  if (!editingNote.value) return
  if (await noteStore.updateHighlightNote(editingNote.value.id, editNoteText.value)) editingNote.value = null
}

async function handleDelete(id: string): Promise<void> {
  await noteStore.deleteHighlight(id)
}
</script>

<style scoped>
.notes-page { padding: 24px; height: 100%; overflow-y: auto; }
.page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
.page-header h1 { font-size: 22px; font-weight: 700; }
.header-actions { display: flex; gap: 8px; }
.edit-note-dialog { display: flex; flex-direction: column; gap: 12px; }
.highlight-preview { font-size: 13px; color: var(--app-text-secondary); background: var(--app-sidebar-hover); padding: 8px 12px; border-radius: 6px; border-left: 3px solid var(--app-primary); }
.edit-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
