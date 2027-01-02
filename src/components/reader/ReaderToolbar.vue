<template>
  <div class="reader-toolbar" :class="{ hidden: !visible && !pinned }">
    <div class="toolbar-left">
      <n-button text class="chrome-btn" title="返回书架" @click="goBack">
        <template #icon><n-icon><ArrowBackOutline /></n-icon></template>
      </n-button>
      <n-button v-if="readerStore.returnPoint" size="tiny" @click="returnFromLink">返回原文</n-button>
      <span class="toolbar-title">{{ readerStore.currentBook?.title || '阅读' }}</span>
      <span v-if="readerStore.currentChapter" class="chapter-label">
        {{ readerStore.currentChapter.title }}
      </span>
    </div>
    <div class="toolbar-center">
      <n-button v-if="readerStore.markdown" size="tiny" @click="toggleMarkdown">
        {{ readerStore.rawMarkdown ? '排版' : '纯文本' }}
      </n-button>
      <n-button-group size="tiny">
        <n-button :type="readerStore.settings.readingMode === 'scroll' ? 'primary' : 'default'" @click="readerStore.updateSettings({ readingMode: 'scroll' })">滚动</n-button>
        <n-button :type="readerStore.settings.readingMode === 'paginated' ? 'primary' : 'default'" @click="readerStore.updateSettings({ readingMode: 'paginated' })">翻页</n-button>
      </n-button-group>
    </div>
    <div class="toolbar-right">
      <n-button text class="chrome-btn" @click="quickAddBookmark" title="添加书签 (Ctrl+D)">
        <template #icon><n-icon><AddCircleOutline /></n-icon></template>
      </n-button>
      <n-button text class="chrome-btn" @click="readerStore.toggleSidebar('toc')" title="目录 (Ctrl+T)">
        <template #icon><n-icon><ListOutline /></n-icon></template>
      </n-button>
      <n-button text class="chrome-btn" @click="readerStore.toggleSidebar('search')" title="搜索 (Ctrl+F)">
        <template #icon><n-icon><SearchOutline /></n-icon></template>
      </n-button>
      <n-button text class="chrome-btn" @click="readerStore.toggleSidebar('bookmarks')" title="书签 (Ctrl+B)">
        <template #icon><n-icon><BookmarkOutline /></n-icon></template>
      </n-button>
      <ReaderSettings />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowBackOutline, ListOutline, SearchOutline, BookmarkOutline, AddCircleOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import { useQuickBookmark } from '@/composables/useQuickBookmark'
import ReaderSettings from './ReaderSettings.vue'

defineProps<{ visible: boolean }>()
const router = useRouter()
const readerStore = useReaderStore()
const { quickAddBookmark } = useQuickBookmark()
const pinned = ref(false)

async function returnFromLink() {
  const point = readerStore.returnPoint
  if (!point) return
  await readerStore.goToBookmark(point.chapterId, point.frac)
  if (!readerStore.loadError) readerStore.returnPoint = null
}

async function toggleMarkdown() {
  if (!readerStore.currentChapter || readerStore.isLoading) return
  readerStore.rawMarkdown = !readerStore.rawMarkdown
  await readerStore.loadChapterContent(readerStore.currentChapter)
  if (readerStore.loadError) readerStore.rawMarkdown = !readerStore.rawMarkdown
}

function goBack(): void {
  router.push('/')
}
</script>

<style scoped>
/* 半透明阅读主题色工具栏：内容从其下滚过，移动鼠标时浮现 */
.reader-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  background: var(--reader-chrome-bg, var(--app-card-bg));
  border-bottom: 1px solid var(--reader-chrome-border, var(--app-border));
  box-shadow: var(--reader-chrome-shadow, none);
  transition: opacity 0.25s ease, transform 0.25s ease;
  position: absolute;
  top: 0; left: 0; right: 0;
  z-index: 50;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.reader-toolbar.hidden {
  opacity: 0;
  transform: translateY(-100%);
  pointer-events: none;
}
.toolbar-left, .toolbar-right {
  display: flex; align-items: center; gap: 4px;
  min-width: 0;
}
.toolbar-left { flex: 1; }
.toolbar-right { flex: 1; justify-content: flex-end; }
.toolbar-center {
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.chrome-btn {
  color: var(--reader-text, var(--app-text));
}
.toolbar-title {
  font-size: 15px; font-weight: 600; color: var(--reader-text, var(--app-text));
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 280px; margin-left: 8px;
}
.chapter-label {
  font-size: 12px; color: var(--reader-text-secondary, var(--app-text-secondary)); margin-left: 10px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px;
}
</style>
