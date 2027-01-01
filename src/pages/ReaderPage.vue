<template>
  <ReaderLayout>
    <ReaderContainer />
  </ReaderLayout>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { useReaderStore } from '@/stores/readerStore'
import { useBookStore } from '@/stores/bookStore'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import ReaderLayout from '@/layouts/ReaderLayout.vue'
import ReaderContainer from '@/components/reader/ReaderContainer.vue'

const route = useRoute()
const router = useRouter()
const readerStore = useReaderStore()
const bookStore = useBookStore()
const bookmarkStore = useBookmarkStore()

onMounted(async () => {
  const bookId = route.params.bookId as string
  if (!bookId) { router.push('/'); return }
  // 支持从书签页等外部入口直达章节内位置（?chapter=<id>&frac=<0~1>）
  const chapterId = (route.query.chapter as string) || null
  const fracRaw = parseFloat(route.query.frac as string)
  const frac = Number.isFinite(fracRaw) ? Math.min(1, Math.max(0, fracRaw)) : null
  const target = chapterId ? { chapterId, frac } : undefined
  await Promise.all([readerStore.openBook(bookId, target), bookmarkStore.loadBookmarks(bookId)])
  if (readerStore.currentBook?.id === bookId && readerStore.currentChapter && readerStore.currentBook.status === 'unread') {
    await bookStore.updateBookMeta(bookId, { status: 'reading' })
  }
})

// Use beforeRouteLeave to properly await progress save before navigation
onBeforeRouteLeave(async () => {
  await readerStore.closeBook()
})
</script>
