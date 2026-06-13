<template>
  <div class="search-panel">
    <n-input
      v-model:value="query"
      placeholder="在当前书中搜索..."
      clearable
      @keyup.enter="doSearch"
    >
      <template #prefix>
        <n-icon><SearchOutline /></n-icon>
      </template>
    </n-input>
    <div class="search-results">
      <div v-if="searching" class="search-hint">搜索中...</div>
      <div v-else-if="results.length === 0 && query" class="search-hint">未找到结果</div>
      <div
        v-for="(result, idx) in results"
        :key="idx"
        class="search-result-item"
        @click="goToChapter(result.chapterId)"
      >
        <span class="result-chapter">{{ result.chapterTitle }}</span>
        <span class="result-text" v-html="highlightText(result.text)" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { SearchOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()
const query = ref('')
const results = ref<Array<{ chapterId: string; chapterTitle: string; text: string }>>([])
const searching = ref(false)

async function doSearch(): Promise<void> {
  if (!query.value.trim()) return
  searching.value = true
  // Client-side search within current content for now
  // Full FTS5 search will come in Phase 7
  results.value = []
  searching.value = false
}

function goToChapter(chapterId: string): void {
  const chapter = readerStore.flatToc.find(c => c.id === chapterId)
  if (chapter) readerStore.loadChapterContent(chapter)
}

function highlightText(text: string): string {
  if (!query.value) return text
  const escaped = query.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replace(new RegExp(`(${escaped})`, 'gi'), '<mark>$1</mark>')
}
</script>

<style scoped>
.search-panel {
  padding: 8px 0;
}
.search-results {
  margin-top: 12px;
  max-height: calc(100vh - 220px);
  overflow-y: auto;
}
.search-hint {
  text-align: center;
  color: var(--app-text-secondary);
  padding: 24px;
  font-size: 14px;
}
.search-result-item {
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  border-bottom: 1px solid var(--app-border);
}
.search-result-item:hover {
  background: var(--app-sidebar-hover);
}
.result-chapter {
  font-size: 12px;
  color: var(--app-primary);
  display: block;
  margin-bottom: 4px;
}
.result-text {
  font-size: 13px;
  line-height: 1.5;
}
.result-text :deep(mark) {
  background: #ffeb3b;
  padding: 0 2px;
  border-radius: 2px;
}
</style>
