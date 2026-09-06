<template>
  <div class="search-panel">
    <n-input
      v-model:value="query"
      placeholder="在当前书中搜索..."
      clearable
      :disabled="!readerStore.currentBook"
      @keyup.enter="doSearch"
      @update:value="onQueryInput"
    >
      <template #prefix>
        <n-icon><SearchOutline /></n-icon>
      </template>
    </n-input>
    <div class="search-summary" v-if="searchSummary">{{ searchSummary }}</div>
    <div class="search-results">
      <div v-if="searching" class="search-hint">搜索中...</div>
      <div v-else-if="results.length === 0 && query.trim()" class="search-hint">未找到结果</div>
      <div
        v-for="(result, idx) in results"
        :key="idx"
        class="search-result-item"
        @click="goToChapter(result.chapterId)"
      >
        <span class="result-chapter">{{ result.chapterTitle }}</span>
        <span class="result-text" v-html="highlightText(result.snippet)" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { SearchOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'

interface ChapterMatch {
  chapterId: string
  chapterTitle: string
  snippet: string
  count: number
}

const readerStore = useReaderStore()
const query = ref('')
const results = ref<ChapterMatch[]>([])
const searching = ref(false)
let debounceTimer: ReturnType<typeof setTimeout> | null = null
// 丢弃过期请求的响应
let searchSeq = 0

const searchSummary = computed(() => {
  if (searching.value || !query.value.trim() || results.value.length === 0) return ''
  const total = results.value.reduce((acc, r) => acc + r.count, 0)
  return `共在 ${results.value.length} 章中找到 ${total} 处匹配`
})

function onQueryInput(): void {
  if (debounceTimer) clearTimeout(debounceTimer)
  if (!query.value.trim()) { results.value = []; searching.value = false; return }
  debounceTimer = setTimeout(doSearch, 600)
}

async function doSearch(): Promise<void> {
  const q = query.value.trim()
  if (!q || !readerStore.currentBook) return
  const seq = ++searchSeq
  searching.value = true
  try {
    const chapters = readerStore.flatToc.map(c => ({ id: c.id, href: c.href, title: c.title }))
    const matches = await invoke<ChapterMatch[]>('search_book', {
      filePath: readerStore.currentBook.filePath,
      format: readerStore.currentBook.format,
      query: q,
      chapters,
    })
    if (seq !== searchSeq) return
    results.value = matches ?? []
  } catch (e) {
    if (seq === searchSeq) { results.value = []; console.error('搜索失败:', e) }
  } finally {
    if (seq === searchSeq) searching.value = false
  }
}

function goToChapter(chapterId: string): void {
  const chapter = readerStore.flatToc.find(c => c.id === chapterId)
  if (chapter) {
    // 清掉已保存的章节内进度，跳到章首
    readerStore.position.cfi = null
    readerStore.loadChapterContent(chapter)
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function highlightText(text: string): string {
  const safe = escapeHtml(text)
  const q = query.value.trim()
  if (!q) return safe
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return safe.replace(new RegExp(`(${escaped})`, 'gi'), '<mark>$1</mark>')
}

onUnmounted(() => { if (debounceTimer) clearTimeout(debounceTimer) })
</script>

<style scoped>
.search-panel {
  padding: 8px 0;
}
.search-summary {
  margin-top: 8px;
  font-size: 12px;
  color: var(--app-text-secondary);
  padding: 0 4px;
}
.search-results {
  margin-top: 8px;
  max-height: calc(100vh - 240px);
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
