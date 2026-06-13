<template>
  <div class="book-list">
    <div
      v-for="book in bookStore.filteredBooks"
      :key="book.id"
      class="book-list-item"
      @click="openBook(book.id)"
      @contextmenu.prevent="handleContextMenu($event, book)"
    >
      <BookCover :book="book" size="small" />
      <div class="book-info">
        <p class="book-title">{{ book.title }}</p>
        <p class="book-author">{{ book.author || '未知作者' }}</p>
      </div>
      <div class="book-meta">
        <n-tag :bordered="false" size="tiny">{{ book.format.toUpperCase() }}</n-tag>
        <n-progress
          :percentage="Math.round(book.progress * 100)"
          :height="4"
          style="width: 100px"
        />
        <span class="book-date">{{ formatDate(book.lastRead || book.importDate) }}</span>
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

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('zh-CN')
}
</script>

<style scoped>
.book-list-item {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s;
}
.book-list-item:hover {
  background: var(--app-sidebar-hover);
}
.book-list-item + .book-list-item {
  border-top: 1px solid var(--app-border);
}
.book-info {
  flex: 1;
  min-width: 0;
}
.book-title {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.book-author {
  font-size: 12px;
  color: var(--app-text-secondary);
  margin-top: 2px;
}
.book-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-shrink: 0;
}
.book-date {
  font-size: 12px;
  color: var(--app-text-secondary);
  white-space: nowrap;
}
</style>
