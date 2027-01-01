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
    <div v-if="notice" class="search-summary" role="status">{{ notice }}</div>
    <div class="search-results">
      <div v-if="searching" class="search-hint">搜索中...</div>
      <div v-else-if="failed" class="search-hint">搜索失败，请检查书籍文件后重试</div>
      <div v-else-if="results.length === 0 && query.trim()" class="search-hint">未找到结果</div>
      <div
        v-for="(result, idx) in results"
        :key="idx"
        class="search-result-item"
        @click="goToChapter(result.chapterId)"
      >
        <span class="result-chapter">{{ result.chapterTitle }}</span>
        <MatchText class="result-text" :text="result.snippet" :query="query" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import MatchText from '@/components/search/MatchText.vue'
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
const failed = ref(false)
const notice = ref('')
let debounceTimer: ReturnType<typeof setTimeout> | null = null
// 丢弃过期请求的响应
let searchSeq = 0

const searchSummary = computed(() => {
  if (searching.value || !query.value.trim() || results.value.length === 0) return ''
  const total = results.value.reduce((acc, r) => acc + r.count, 0)
  return `共在 ${results.value.length} 章中找到 ${total} 处匹配`
})

function onQueryInput(): void {
  searchSeq++
  notice.value = ''
  failed.value = false
  results.value = []
  searching.value = !!query.value.trim()
  if (debounceTimer) clearTimeout(debounceTimer)
  if (!searching.value) return
  debounceTimer = setTimeout(doSearch, 600)
}

async function doSearch(): Promise<void> {
  if (debounceTimer) clearTimeout(debounceTimer)
  notice.value = ''
  failed.value = false
  const q = query.value.trim()
  if (!q || !readerStore.currentBook) return
  const seq = ++searchSeq
  searching.value = true
  try {
    const chapters = readerStore.flatToc.map(c => ({ id: c.id, href: c.href, title: c.title }))
    const report = await invoke<{ matches: ChapterMatch[]; skipped: number; truncated: boolean }>('search_book', {
      filePath: readerStore.currentBook.filePath,
      format: readerStore.currentBook.format,
      query: q,
      chapters,
    })
    if (seq !== searchSeq) return
    results.value = report.matches
    failed.value = report.skipped === chapters.length
    if (report.skipped) notice.value = '有 ' + report.skipped + ' 章无法读取。'
    if (report.truncated) notice.value += '仅列出前 200 个匹配章节。'
  } catch (e) {
    if (seq === searchSeq) { failed.value = true; results.value = []; console.error('搜索失败:', e) }
  } finally {
    if (seq === searchSeq) searching.value = false
  }
}

function goToChapter(chapterId: string): void {
  void readerStore.goToBookmark(chapterId, 0)
}

onUnmounted(() => { searchSeq++; if (debounceTimer) clearTimeout(debounceTimer) })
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
