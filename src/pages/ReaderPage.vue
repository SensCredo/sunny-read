<template>
  <ReaderLayout :inert="readerStore.closing">
    <ReaderContainer :key="route.fullPath" />
  </ReaderLayout>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, onUnmounted, watch } from 'vue'
import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useDialog, useMessage } from 'naive-ui'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isTauri } from '@tauri-apps/api/core'
import { useReaderStore } from '@/stores/readerStore'
import { useBookStore } from '@/stores/bookStore'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import ReaderLayout from '@/layouts/ReaderLayout.vue'
import ReaderContainer from '@/components/reader/ReaderContainer.vue'

import { useNoteStore } from '@/stores/noteStore'

const notes = useNoteStore()
const route = useRoute()
const readerStore = useReaderStore()
const bookStore = useBookStore()
const bookmarkStore = useBookmarkStore()
const dialog = useDialog()
const message = useMessage()

function retrySave(): Promise<boolean> {
  return new Promise(resolve => {
    dialog.warning({
      title: tr('ui.unsaved'),
      content: tr('ui.saveHint'),
      positiveText: tr('ui.retry'),
      negativeText: tr('ui.resume'),
      maskClosable: false, closable: false, closeOnEsc: false,
      onPositiveClick: () => resolve(true),
      onNegativeClick: () => resolve(false),
    })
  })
}

let leaving = false
async function tryLeave() {
  if (leaving) return false
  leaving = true
  try {
    while (!await readerStore.closeBook()) {
      if (!await retrySave()) return false
    }
    return true
  } finally { leaving = false }
}

let disposed = false
let stopRoute: (() => void) | undefined
let unlisten: (() => void) | undefined
onUnmounted(() => {
  disposed = true
  stopRoute?.()
  unlisten?.()
})

onMounted(async () => {
  if (isTauri()) {
    try {
      unlisten = await getCurrentWindow().onCloseRequested(async event => {
        // Tauri 会等待此回调完成后再销毁窗口。
        if (!await tryLeave()) event.preventDefault()
      })
    } catch (error) {
      message.error(tr('ui.closeError') + String(error))
    }
    if (disposed) { unlisten?.(); return }
  }
  stopRoute = watch(() => route.fullPath, openRoute, { immediate: true })
})

async function openRoute() {
  const source = route.fullPath
  const bookId = route.params.bookId as string
  if (!bookId || disposed) return
  // 支持从书签页等外部入口直达章节内位置（?chapter=<id>&frac=<0~1>）
  const chapterId = (route.query.chapter as string) || null
  const fracRaw = parseFloat(route.query.frac as string)
  const frac = Number.isFinite(fracRaw) ? Math.min(1, Math.max(0, fracRaw)) : null
  const target = chapterId ? { chapterId, frac } : undefined
  await Promise.all([readerStore.openBook(bookId, target), bookmarkStore.loadBookmarks(bookId), notes.loadBookHighlights(bookId)])
  if (disposed || route.fullPath !== source) return
  if (typeof route.query.hit === 'string' && readerStore.currentChapter?.id === chapterId) {
    readerStore.locate({ query: route.query.hit, index: 0 })
  }
  if (typeof route.query.note === 'string') readerStore.locate({ note: route.query.note })
  if (readerStore.currentBook?.id === bookId && readerStore.currentChapter && readerStore.currentBook.status === 'unread') {
    await bookStore.updateBookMeta(bookId, { status: 'reading' })
  }
}

onBeforeRouteUpdate(tryLeave)
onBeforeRouteLeave(tryLeave)
</script>
