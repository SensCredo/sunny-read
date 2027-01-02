<template>
  <div
    ref="viewport"
    class="viewport"
    @scroll.passive="measure"
  >
    <div :style="{ height: frame.total + 'px', position: 'relative' }">
      <div
        class="card-list"
        :style="{ transform: 'translateY(' + frame.offset + 'px)' }"
      >
        <div
          v-for="(book, i) in visible"
          :key="book.id"
          role="button"
          :aria-label="book.title"
          :data-index="frame.start + i"
          :tabindex="tabStop === frame.start + i ? 0 : -1"
          class="book-card"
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
            size="large"
          />
          <div class="card-body">
            <div class="card-header">
              <h3 class="card-title">
                {{ book.title }}
              </h3>
              <n-tag
                :bordered="false"
                size="tiny"
                type="info"
              >
                {{ book.format.toUpperCase() }}
              </n-tag>
            </div>
            <p class="card-author">
              {{ book.author || tr('common.unknownAuthor') }}
            </p>
            <p
              v-if="book.description"
              class="card-desc"
            >
              {{ book.description }}
            </p>
            <div class="card-footer">
              <n-progress
                v-if="book.progress > 0"
                :percentage="Math.round(book.progress * 100)"
                :height="4"
                style="flex: 1"
              />
              <span class="card-date">{{ formatDate(book.lastRead || book.importDate) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import i18n, { tr } from '@/i18n'
import { useRouter } from 'vue-router'
import { useBookStore } from '@/stores/bookStore'
import BookCover from '@/components/common/BookCover.vue'
import type { Book } from '@/types'

import { useVirtualScroll } from '@/composables/useVirtualScroll'
const router = useRouter()
const bookStore = useBookStore()

const { viewport, frame, visible, measure, move, tabStop, active } = useVirtualScroll(() => bookStore.filteredBooks, 220, 16)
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
  return new Date(dateStr).toLocaleDateString(i18n.global.locale.value)
}
</script>

<style scoped>
.viewport { height: 100%; overflow: auto; overflow-anchor: none; }
.book-card { height: 204px; overflow: hidden; min-width: 0; }
.card-title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.card-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.book-card {
  display: flex;
  gap: 20px;
  padding: 16px;
  background: var(--app-card-bg);
  border-radius: 12px;
  box-shadow: var(--app-card-shadow);
  cursor: pointer;
  transition: box-shadow 0.2s;
}

.book-card:hover {
  box-shadow: var(--app-card-hover-shadow);
}

.card-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card-title {
  font-size: 18px;
  font-weight: 600;
}

.card-author {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  color: var(--app-text-secondary);
  margin-top: 4px;
}

.card-desc {
  font-size: 13px;
  color: var(--app-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 8px;
  flex: 1;
}

.card-footer {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 12px;
}

.card-date {
  font-size: 12px;
  color: var(--app-text-secondary);
  white-space: nowrap;
}
</style>
