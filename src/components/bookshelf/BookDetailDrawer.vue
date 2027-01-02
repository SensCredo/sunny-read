<template>
  <n-drawer
    :show="show"
    :width="400"
    placement="right"
    @update:show="$emit('update:show', $event)"
  >
    <n-drawer-content
      v-if="book"
      :title="book.title"
      closable
    >
      <div class="detail-content">
        <div class="cover-section">
          <BookCover
            :book="book"
            size="large"
          />
        </div>

        <n-descriptions
          label-placement="left"
          :column="1"
          size="small"
          bordered
        >
          <n-descriptions-item :label="tr('ui.title')">
            <n-input
              v-model:value="editTitle"
              size="small"
              @blur="saveTitle"
            />
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.author')">
            <n-input
              v-model:value="editAuthor"
              size="small"
              @blur="saveAuthor"
            />
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.format')">
            <n-tag
              :bordered="false"
              size="small"
            >
              {{ book.format.toUpperCase() }}
            </n-tag>
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.size')">
            {{ formatSize(book.fileSize) }}
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.date')">
            {{ formatDate(book.importDate) }}
          </n-descriptions-item>
          <n-descriptions-item
            v-if="book.publisher"
            :label="tr('ui.publisher')"
          >
            {{ book.publisher }}
          </n-descriptions-item>
          <n-descriptions-item
            v-if="book.isbn"
            label="ISBN"
          >
            {{ book.isbn }}
          </n-descriptions-item>
          <n-descriptions-item
            v-if="book.language"
            :label="tr('settings.language')"
          >
            {{ book.language }}
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.readingStatus')">
            <n-select
              v-model:value="editStatus"
              :options="statusOptions"
              size="small"
              @update:value="saveStatus"
            />
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.rating')">
            <n-rate
              v-model:value="editRating"
              size="small"
              @update:value="saveRating"
            />
          </n-descriptions-item>
          <n-descriptions-item :label="tr('ui.readProgress')">
            {{ Math.round(book.progress * 100) }}%
          </n-descriptions-item>
        </n-descriptions>

        <n-divider />

        <n-button
          type="error"
          secondary
          block
          @click="handleDelete"
        >
          <template #icon>
            <n-icon><TrashOutline /></n-icon>
          </template>
          {{ tr('ui.deleteBook') }}
        </n-button>
      </div>
    </n-drawer-content>
  </n-drawer>
</template>

<script setup lang="ts">
import i18n, { tr } from '@/i18n'
import { computed } from 'vue'
import { ref, watch } from 'vue'
import { TrashOutline } from '@vicons/ionicons5'
import { useBookStore } from '@/stores/bookStore'
import { useDeleteBook } from '@/composables/useDeleteBook'
import type { Book, BookStatus } from '@/types'
import BookCover from '@/components/common/BookCover.vue'

const props = defineProps<{
  show: boolean
  book: Book | null
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const bookStore = useBookStore()

const editTitle = ref('')
const editAuthor = ref('')
const editStatus = ref<BookStatus>('unread')
const editRating = ref(0)

const statusOptions = computed(() => [
  { label: tr('bookshelf.unread'), value: 'unread' },
  { label: tr('bookshelf.reading'), value: 'reading' },
  { label: tr('bookshelf.finished'), value: 'finished' },
  { label: tr('bookshelf.abandoned'), value: 'abandoned' },
])

watch(() => props.book, (b) => {
  if (b) {
    editTitle.value = b.title
    editAuthor.value = b.author
    editStatus.value = b.status
    editRating.value = b.rating
  }
}, { immediate: true })

async function saveTitle(): Promise<void> {
  if (props.book && editTitle.value !== props.book.title) {
    await bookStore.updateBookMeta(props.book.id, { title: editTitle.value })
  }
}

async function saveAuthor(): Promise<void> {
  if (props.book && editAuthor.value !== props.book.author) {
    await bookStore.updateBookMeta(props.book.id, { author: editAuthor.value })
  }
}

async function saveStatus(val: BookStatus): Promise<void> {
  if (props.book) {
    await bookStore.updateBookMeta(props.book.id, { status: val })
  }
}

async function saveRating(val: number): Promise<void> {
  if (props.book) {
    await bookStore.updateBookMeta(props.book.id, { rating: val })
  }
}

const confirmDelete = useDeleteBook()
function handleDelete(): void {
  if (!props.book) return
  confirmDelete(props.book.id, () => emit('update:show', false))
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString(i18n.global.locale.value)
}
</script>

<style scoped>
.detail-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.cover-section {
  display: flex;
  justify-content: center;
  margin-bottom: 8px;
}
</style>
