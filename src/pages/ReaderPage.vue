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
import ReaderLayout from '@/layouts/ReaderLayout.vue'
import ReaderContainer from '@/components/reader/ReaderContainer.vue'

const route = useRoute()
const router = useRouter()
const readerStore = useReaderStore()
const bookStore = useBookStore()

onMounted(async () => {
  const bookId = route.params.bookId as string
  if (!bookId) { router.push('/'); return }
  const book = bookStore.getBookById(bookId)
  if (!book) { router.push('/'); return }
  await readerStore.openBook(bookId)
  if (book.status === 'unread') {
    await bookStore.updateBookMeta(bookId, { status: 'reading' })
  }
})

// Use beforeRouteLeave to properly await progress save before navigation
onBeforeRouteLeave(async () => {
  await readerStore.closeBook()
})
</script>
