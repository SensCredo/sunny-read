<template>
  <div class="bookmark-panel">
    <n-button size="small" block secondary @click="addBookmark" :loading="adding">
      <template #icon><n-icon><BookmarkOutline /></n-icon></template>
      添加书签
    </n-button>
    <div v-if="readerBookmarks.length === 0" class="empty-hint">暂无书签</div>
    <div
      v-for="bm in readerBookmarks"
      :key="bm.id"
      class="bookmark-item"
      @click="goTo(bm)"
    >
      <div class="bm-title">{{ bm.title || '未命名书签' }}</div>
      <div v-if="bm.note" class="bm-note">{{ bm.note }}</div>
      <div class="bm-actions">
        <span class="bm-date">{{ formatDate(bm.createdAt) }}</span>
        <n-button text size="tiny" type="error" @click.stop="remove(bm.id)">删除</n-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { BookmarkOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import type { Bookmark } from '@/types'

const readerStore = useReaderStore()
const bookmarkStore = useBookmarkStore()
const adding = ref(false)

const readerBookmarks = computed(() =>
  readerStore.currentBook
    ? bookmarkStore.bookmarks.filter(b => b.bookId === readerStore.currentBook!.id)
    : []
)

onMounted(async () => {
  if (readerStore.currentBook) {
    await bookmarkStore.loadBookmarks(readerStore.currentBook.id)
  }
})

async function addBookmark(): Promise<void> {
  if (!readerStore.currentBook) return
  adding.value = true
  try {
    const chapter = readerStore.currentChapter
    await bookmarkStore.addBookmark({
      bookId: readerStore.currentBook.id,
      chapterId: chapter?.id || null,
      position: String(readerStore.position.characterOffset),
      title: chapter?.title || '',
      note: '',
    })
  } finally {
    adding.value = false
  }
}

function goTo(bm: Bookmark): void {
  if (bm.chapterId) {
    const chapter = readerStore.flatToc.find(c => c.id === bm.chapterId)
    if (chapter) readerStore.loadChapterContent(chapter)
  }
}

async function remove(id: string): Promise<void> {
  await bookmarkStore.deleteBookmark(id)
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('zh-CN')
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
.bm-date { font-size: 11px; color: var(--app-text-secondary); }
</style>
