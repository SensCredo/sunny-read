<template>
  <div
    class="reader-container"
    @mousemove="onMouseMove"
  >
    <ReaderToolbar :visible="toolbarVisible" />
    <div
      ref="mainRef"
      class="reader-main"
      :style="{ marginRight: readerStore.sidebarOpen && readerStore.sidebarTab === 'search' ? '320px' : '' }"
    >
      <LoadingSpinner
        v-if="readerStore.isLoading"
        :message="tr('common.loading')"
      />
      <div
        v-else-if="readerStore.loadError && !readerStore.currentChapter"
        class="reader-error"
        role="alert"
      >
        <p>{{ tr('ui.openError') }}</p>
        <p>{{ readerStore.loadError }}</p>
        <router-link to="/">
          {{ tr('reader.back') }}
        </router-link>
      </div>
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
    <SelectionActions />
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, onUnmounted, computed, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { useReaderStore } from '@/stores/readerStore'
import { useStatisticsStore } from '@/stores/statisticsStore'
import ReaderToolbar from './ReaderToolbar.vue'
import ReaderContent from './ReaderContent.vue'
import ReadingProgressBar from './ReadingProgressBar.vue'
import PageNavigation from './PageNavigation.vue'
import SelectionActions from './SelectionActions.vue'
import ReaderSidebar from './ReaderSidebar.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useReaderKeyboard } from '@/composables/useReaderKeyboard'
import { emitReaderFlip } from '@/composables/readerBus'
import { useReadingTimer } from '@/composables/useReadingTimer'
import { useWindowFocus } from '@/composables/useWindowFocus'
import { useIdleDetection } from '@/composables/useIdleDetection'
import { useQuickBookmark } from '@/composables/useQuickBookmark'

const readerStore = useReaderStore()
const statsStore = useStatisticsStore()
const message = useMessage()
watch(() => readerStore.saveError, error => {
  if (error) message.error(error)
})
watch(() => readerStore.loadError, error => {
  if (error && readerStore.currentChapter) message.error(tr('ui.chapterError') + error)
})
const { quickAddBookmark } = useQuickBookmark()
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
      description: paginated ? tr('ui.prev') : tr('ui.prevChapter'),
    },
    {
      key: 'ArrowRight',
      handler: () => (paginated ? emitReaderFlip(1) : readerStore.navigateNext()),
      description: paginated ? tr('ui.next') : tr('ui.nextChapter'),
    },
    {
      key: 'f', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('search'),
      description: tr('reader.search'),
    },
    {
      key: 'd', ctrlKey: true,
      handler: () => quickAddBookmark(),
      description: tr('bookmarks.add'),
    },
    {
      key: 'b', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('bookmarks'),
      description: tr('bookmarks.title'),
    },
    {
      key: 't', ctrlKey: true,
      handler: () => readerStore.toggleSidebar('toc'),
      description: tr('reader.toc'),
    },
    {
      key: 'Escape',
      handler: () => {
        readerStore.sidebarOpen = false
      },
      description: tr('ui.closePanel'),
    },
  ]
})

useReaderKeyboard(keyboardActions)

// Reading timer：每段增量秒数入库（按书按日 UPSERT 累加）
const { start, pause, stop } = useReadingTimer((incrementSeconds, date) => {
  if (readerStore.currentBook && incrementSeconds > 0) {
    void statsStore.recordReadingSession(readerStore.currentBook.id, incrementSeconds, 0, date)
  }
})

const { isFocused } = useWindowFocus()
const { isIdle, notifyActivity } = useIdleDetection()

// iframe 内的滚动/翻页事件不会冒泡到父窗口，用 position 变化作为阅读活动信号
watch(
  () => `${readerStore.position.characterOffset}|${readerStore.position.cfi}`,
  () => notifyActivity()
)

// 关闭时必须在 currentBook 清空前同步结算不足 30 秒的尾段。
watch([isFocused, isIdle, () => readerStore.isReaderOpen, () => !!readerStore.currentChapter],
  ([focused, idle, open, ready]) => {
    if (focused && !idle && open && ready) start()
    else pause()
  }, { immediate: true, flush: 'sync' })

onUnmounted(() => {
  stop()
  if (hideTimer) clearTimeout(hideTimer)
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
.reader-error {
  padding: 80px 24px;
  text-align: center;
  overflow-wrap: anywhere;
}
</style>
