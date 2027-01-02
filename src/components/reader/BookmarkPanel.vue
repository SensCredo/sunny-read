<template>
  <div class="bookmark-panel">
    <n-button
      size="small"
      block
      secondary
      @click="quickAddBookmark"
    >
      <template #icon>
        <n-icon><BookmarkOutline /></n-icon>
      </template>
      {{ t('bookmarks.add') }}
    </n-button>
    <div
      v-if="readerBookmarks.length === 0"
      class="empty-hint"
    >
      {{ t('bookmarks.empty') }}
    </div>
    <div
      v-for="bm in readerBookmarks"
      :key="bm.id"
      class="bookmark-item"
      role="button"
      tabindex="0"
      @keydown.enter.self.prevent="goTo(bm)"
      @keydown.space.self.prevent="goTo(bm)"
      @click="goTo(bm)"
    >
      <div class="bm-title">
        {{ bm.title || t('bookmarks.unnamed') }}
      </div>
      <div
        v-if="bm.note"
        class="bm-note"
      >
        {{ bm.note }}
      </div>
      <div class="bm-actions">
        <span class="bm-date">{{ formatDate(bm.createdAt) }}</span>
        <div class="bm-buttons">
          <n-button
            text
            size="tiny"
            @click.stop="openEdit(bm)"
          >
            {{ t('common.edit') }}
          </n-button>
          <n-popconfirm @positive-click="remove(bm.id)">
            <template #trigger>
              <n-button
                text
                size="tiny"
                type="error"
                @click.stop
              >
                {{ t('common.delete') }}
              </n-button>
            </template>
            {{ t('bookmarks.deleteConfirm') }}
          </n-popconfirm>
        </div>
      </div>
    </div>

    <BookmarkEditDialog
      v-model:show="showEdit"
      :bookmark="editingBookmark"
      @save="handleSave"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookmarkOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import { useQuickBookmark } from '@/composables/useQuickBookmark'
import { parseBookmarkPosition } from '@/utils/bookmark'
import { parseDbDate } from '@/utils/date'
import BookmarkEditDialog from '@/components/bookmarks/BookmarkEditDialog.vue'
import type { Bookmark } from '@/types'

const { t, locale } = useI18n()
const readerStore = useReaderStore()
const bookmarkStore = useBookmarkStore()
const { quickAddBookmark } = useQuickBookmark()

const showEdit = ref(false)
const editingBookmark = ref<Bookmark | null>(null)

const readerBookmarks = computed(() =>
  readerStore.currentBook
    ? bookmarkStore.bookmarks.filter(b => b.bookId === readerStore.currentBook!.id)
    : []
)

function goTo(bm: Bookmark): void {
  void jump(bm)
}

async function jump(bm: Bookmark): Promise<void> {
  await readerStore.goToBookmark(bm.chapterId, parseBookmarkPosition(bm.position))
  readerStore.sidebarOpen = false
}

function openEdit(bm: Bookmark): void {
  editingBookmark.value = bm
  showEdit.value = true
}

async function handleSave(title: string, note: string): Promise<void> {
  if (!editingBookmark.value) return
  if (await bookmarkStore.editBookmark(editingBookmark.value.id, { title, note })) showEdit.value = false
}

async function remove(id: string): Promise<void> {
  await bookmarkStore.deleteBookmark(id)
}

function formatDate(dateStr: string): string {
  const d = parseDbDate(dateStr)
  return d ? d.toLocaleString(locale.value, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
}
</script>

<style scoped>
.bookmark-panel { padding: 8px 0; }
.empty-hint { text-align: center; color: var(--app-text-secondary); padding: 24px; font-size: 14px; }
.bookmark-item { padding: 10px 12px; border-radius: 6px; cursor: pointer; border-bottom: 1px solid var(--app-border); }
.bookmark-item:hover { background: var(--app-sidebar-hover); }
.bm-title { font-size: 14px; font-weight: 500; }
.bm-note { font-size: 12px; color: var(--app-text-secondary); margin-top: 4px; }
.bm-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; }
.bm-buttons { display: flex; gap: 4px; }
.bm-date { font-size: 11px; color: var(--app-text-secondary); }
</style>
