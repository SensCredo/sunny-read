<template>
  <div class="reader-container" @mousemove="onMouseMove">
    <ReaderToolbar :visible="toolbarVisible" />
    <div class="reader-main" ref="mainRef">
      <LoadingSpinner v-if="readerStore.isLoading" message="加载中..." />
      <ReaderContent v-else />
    </div>
    <ReadingProgressBar />
    <PageNavigation
      :has-prev="readerStore.hasPrevChapter"
      :has-next="readerStore.hasNextChapter"
      :paginated="readerStore.settings.readingMode === 'paginated'"
      @prev="readerStore.navigatePrev()"
      @next="readerStore.navigateNext()"
    />
    <ReaderSidebar />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useReaderStore } from '@/stores/readerStore'
import ReaderToolbar from './ReaderToolbar.vue'
import ReaderContent from './ReaderContent.vue'
import ReadingProgressBar from './ReadingProgressBar.vue'
import PageNavigation from './PageNavigation.vue'
import ReaderSidebar from './ReaderSidebar.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useReaderKeyboard } from '@/composables/useReaderKeyboard'
import { emitReaderFlip } from '@/composables/readerBus'
import { useReadingTimer } from '@/composables/useReadingTimer'
import { useWindowFocus } from '@/composables/useWindowFocus'

const readerStore = useReaderStore()
const toolbarVisible = ref(true)
const mainRef = ref<HTMLElement | null>(null)
let hideTimer: ReturnType<typeof setTimeout> | null = null

// Auto-hide toolbar
function onMouseMove(): void {
  toolbarVisible.value = true
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    toolbarVisible.value = false
  }, 3000)
}

// Keyboard shortcuts：翻页模式下左右键翻页（渲染器在章节边界自动跨章），
// 滚动模式下左右键直接切换章节
const keyboardActions = computed(() => {
  const paginated = readerStore.settings.readingMode === 'paginated'
  return [
    {
      key: 'ArrowLeft',
      handler: () => (paginated ? emitReaderFlip(-1) : readerStore.navigatePrev()),
      description: paginated ? '上一页' : '上一章',
    },
    {
      key: 'ArrowRight',
      handler: () => (paginated ? emitReaderFlip(1) : readerStore.navigateNext()),
      description: paginated ? '下一页' : '下一章',
    },
    {
      key: 'f', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('search'),
      description: '搜索',
    },
    {
      key: 'b', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('bookmarks'),
      description: '书签',
    },
    {
      key: 't', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('toc'),
      description: '目录',
    },
    {
      key: 'Escape',
      handler: () => {
        readerStore.sidebarOpen = false
      },
      description: '关闭面板',
    },
  ]
})

useReaderKeyboard(keyboardActions)

// Reading timer
const { start, pause } = useReadingTimer((elapsed) => {
  // Record reading time every 30 seconds
  if (elapsed > 0 && elapsed % 30 === 0) {
    // Phase 7: record to statistics
  }
})

const { isFocused } = useWindowFocus()

// Start/pause timer based on focus
watch(isFocused, (focused) => {
  if (focused) start()
  else pause()
})

onMounted(() => {
  start()
})

onUnmounted(() => {
  pause()
  readerStore.flushProgress()
})
</script>

<style scoped>
.reader-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--reader-bg);
  position: relative;
}

.reader-main {
  flex: 1;
  overflow: hidden;
  position: relative;
}
</style>
