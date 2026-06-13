<template>
  <div class="book-grid">
    <div
      v-for="book in bookStore.filteredBooks"
      :key="book.id"
      class="book-grid-item"
      @click="openBook(book.id)"
      @contextmenu.prevent="handleContextMenu($event, book)"
    >
      <BookCover :book="book" size="medium" />
      <div class="book-info">
        <p class="book-title">{{ book.title }}</p>
        <p class="book-author">{{ book.author || '未知作者' }}</p>
        <div class="book-progress-row">
          <n-progress
            :percentage="Math.round(book.progress * 100)"
            :height="3"
            :border-radius="2"
            :show-indicator="false"
          />
        </div>
        <div class="book-meta-row">
          <n-tag :bordered="false" size="tiny" type="info">
            {{ book.format.toUpperCase() }}
          </n-tag>
          <span v-if="book.progress > 0" class="progress-text">{{ Math.round(book.progress * 100) }}%</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useBookStore } from '@/stores/bookStore'
import BookCover from '@/components/common/BookCover.vue'
import type { Book } from '@/types'

const router = useRouter()
const bookStore = useBookStore()

const emit = defineEmits<{
  contextmenu: [payload: { book: Book; x: number; y: number }]
}>()

function openBook(bookId: string): void {
  router.push(`/reader/${bookId}`)
}

function handleContextMenu(event: MouseEvent, book: Book): void {
  emit('contextmenu', { book, x: event.clientX, y: event.clientY })
}
</script>

<style scoped>
.book-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 20px;
}

.book-grid-item {
  cursor: pointer;
  border-radius: 10px;
  padding: 8px;
  transition: transform 0.2s, box-shadow 0.2s;
  background: var(--app-card-bg);
  box-shadow: var(--app-card-shadow);
}

.book-grid-item:hover {
  transform: translateY(-3px);
  box-shadow: var(--app-card-hover-shadow);
}

.book-info {
  padding: 8px 4px 0;
}

.book-title {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.4;
}

.book-author {
  font-size: 12px;
  color: var(--app-text-secondary);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.book-progress-row {
  margin-top: 8px;
}

.book-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
}

.progress-text {
  font-size: 11px;
  color: var(--app-text-secondary);
}
</style>
