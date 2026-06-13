<template>
  <div class="reader-toolbar" :class="{ hidden: !visible && !pinned }">
    <div class="toolbar-left">
      <n-button text @click="goBack">
        <template #icon><n-icon><ArrowBackOutline /></n-icon></template>
      </n-button>
      <span class="toolbar-title">{{ readerStore.currentBook?.title || '阅读' }}</span>
      <span v-if="readerStore.currentChapter" class="chapter-label">
        {{ readerStore.currentChapter.title }}
      </span>
    </div>
    <div class="toolbar-center">
      <n-button-group size="tiny">
        <n-button :type="readerStore.settings.readingMode === 'scroll' ? 'primary' : 'default'" @click="readerStore.updateSettings({ readingMode: 'scroll' })">滚动</n-button>
        <n-button :type="readerStore.settings.readingMode === 'paginated' ? 'primary' : 'default'" @click="readerStore.updateSettings({ readingMode: 'paginated' })">翻页</n-button>
      </n-button-group>
    </div>
    <div class="toolbar-right">
      <n-button text @click="readerStore.toggleSidebar('toc')" title="目录 (Ctrl+T)">
        <template #icon><n-icon><ListOutline /></n-icon></template>
      </n-button>
      <n-button text @click="readerStore.toggleSidebar('search')" title="搜索 (Ctrl+F)">
        <template #icon><n-icon><SearchOutline /></n-icon></template>
      </n-button>
      <n-button text @click="readerStore.toggleSidebar('bookmarks')" title="书签 (Ctrl+B)">
        <template #icon><n-icon><BookmarkOutline /></n-icon></template>
      </n-button>
      <ReaderSettings />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowBackOutline, ListOutline, SearchOutline, BookmarkOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import ReaderSettings from './ReaderSettings.vue'

defineProps<{ visible: boolean }>()
const router = useRouter()
const readerStore = useReaderStore()
const pinned = ref(false)

function goBack(): void {
  readerStore.closeBook()
  router.push('/')
}
</script>

<style scoped>
.reader-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 20px;
  background: var(--app-card-bg);
  border-bottom: 1px solid var(--app-border);
  transition: opacity 0.3s, transform 0.3s;
  position: absolute;
  top: 0; left: 0; right: 0;
  z-index: 50;
  backdrop-filter: blur(10px);
}
.reader-toolbar.hidden {
  opacity: 0;
  transform: translateY(-100%);
  pointer-events: none;
}
.toolbar-left, .toolbar-center, .toolbar-right {
  display: flex; align-items: center; gap: 8px;
}
.toolbar-title {
  font-size: 15px; font-weight: 600; color: var(--app-text);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 300px; margin-left: 8px;
}
.chapter-label {
  font-size: 12px; color: var(--app-text-secondary); margin-left: 12px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px;
}
</style>
