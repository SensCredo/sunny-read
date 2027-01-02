<template>
  <div
    ref="viewport"
    class="viewport"
    @scroll.passive="measure"
  >
    <div :style="{ height: frame.total + 'px', position: 'relative' }">
      <div
        class="book-list"
        :style="{ transform: 'translateY(' + frame.offset + 'px)' }"
      >
        <div
          v-for="(book, i) in visible"
          :key="book.id"
          role="button"
          :aria-label="book.title"
          :data-index="frame.start + i"
          :tabindex="tabStop === frame.start + i ? 0 : -1"
          class="book-list-item"
          @focus="active = frame.start + i"
          @keydown.exact="move($event, frame.start + i)"
          @keydown.enter.prevent="openBook(book.id)"
          @keydown.space.prevent="openBook(book.id)"
          @keydown.shift.f10.prevent="openMenu($event, book)"
          @click="openBook(book.id)"
          @contextmenu.prevent="handleContextMenu($event, book)"
        >
          <BookCover
            :book="book"
            size="small"
          />
          <div class="book-info">
            <p class="book-title">
              {{ book.title }}
            </p>
            <p class="book-author">
              {{ book.author || tr('common.unknownAuthor') }}
            </p>
          </div>
          <div class="book-meta">
            <n-tag
              :bordered="false"
              size="tiny"
            >
              {{ book.format.toUpperCase() }}
            </n-tag>
            <n-progress
              :percentage="Math.round(book.progress * 100)"
              :height="4"
              style="width: 100px"
            />
            <span class="book-date">{{ formatDate(book.lastRead || book.importDate) }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { useRouter } from 'vue-router'
import { useBookStore } from '@/stores/bookStore'
import BookCover from '@/components/common/BookCover.vue'
import type { Book } from '@/types'

import { useVirtualScroll } from '@/composables/useVirtualScroll'
const router = useRouter()
const bookStore = useBookStore()

const { viewport, frame, visible, measure, move, tabStop, active } = useVirtualScroll(() => bookStore.filteredBooks, 82, 0)
function openMenu(e: KeyboardEvent, book: Book) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  emit('contextmenu', { book, x: rect.left + 10, y: rect.top + 10 })
}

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
.viewport { height: 100%; overflow: auto; overflow-anchor: none; }
.book-list-item { height: 82px; overflow: hidden; min-width: 0; }
.book-author { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
@media (max-width: 940px) { .book-meta .book-date { display: none; } .book-list-item .book-meta { flex-direction: column; gap: 4px; } }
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
