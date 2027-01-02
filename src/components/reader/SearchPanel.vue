<template>
  <div class="search-panel">
    <n-input
      v-model:value="query"
      :placeholder="tr('ui.inBook')"
      clearable
      :disabled="!readerStore.currentBook"
      @keyup.enter="doSearch"
      @update:value="onQueryInput"
    >
      <template #prefix>
        <n-icon><SearchOutline /></n-icon>
      </template>
    </n-input>
    <div
      v-if="searchSummary"
      class="search-summary"
    >
      {{ searchSummary }}
    </div>
    <div
      v-if="notice"
      class="search-summary"
      role="status"
    >
      {{ notice }}
    </div>
    <n-space v-if="results.length">
      <n-button
        size="small"
        role="button"
        tabindex="0"
        @keydown.enter.self.prevent="step(-1)"
        @keydown.space.self.prevent="step(-1)"
        @click="step(-1)"
      >
        {{ tr('ui.prevHit') }}
      </n-button>
      <n-button
        size="small"
        @click="step(1)"
      >
        {{ tr('ui.nextHit') }}
      </n-button>
      <span v-if="current >= 0">{{ tr('ui.here') }} {{ hit + 1 }} / {{ results[current]?.count }}</span>
    </n-space>
    <div class="search-results">
      <div
        v-if="searching"
        class="search-hint"
      >
        {{ tr('ui.searching') }}
      </div>
      <div
        v-else-if="failed"
        class="search-hint"
      >
        {{ tr('ui.searchError') }}
      </div>
      <div
        v-else-if="results.length === 0 && query.trim()"
        class="search-hint"
      >
        {{ tr('ui.noHits') }}
      </div>
      <div
        v-for="(result, idx) in results"
        :key="idx"
        class="search-result-item"
        @click="jump(idx, 0)"
      >
        <span class="result-chapter">{{ result.chapterTitle }}</span>
        <MatchText
          class="result-text"
          :text="result.snippet"
          :query="query"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, computed, onUnmounted } from 'vue'
import MatchText from '@/components/search/MatchText.vue'
import { beginSearch, searchBody } from '@/stores/searchStore'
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
  return tr('ui.matches', [results.value.length, total])
})

function onQueryInput(): void {
  if (searching.value) void beginSearch().catch(() => {})
  current.value = -1
  readerStore.locate(null)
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
    const chapters = readerStore.flatToc
    const report = await searchBody(readerStore.currentBook.id, q, await beginSearch(), readerStore.rawMarkdown)
    if (seq !== searchSeq) return
    results.value = report.matches
    failed.value = report.skipped === chapters.length
    if (report.skipped) notice.value = tr('ui.skipped', [report.skipped])
    if (report.truncated) notice.value += tr('ui.limit')
  } catch (e) {
    if (seq === searchSeq) { failed.value = true; results.value = []; console.error('搜索失败:', e) }
  } finally {
    if (seq === searchSeq) searching.value = false
  }
}

const current = ref(-1)
const hit = ref(0)
function step(dir: number) {
  const items = results.value
  let i = current.value
  let j = hit.value + dir
  if (i < 0 || j < 0 || j >= items[i].count) {
    i = i < 0 ? (dir > 0 ? 0 : items.length - 1) : (i + dir + items.length) % items.length
    j = dir > 0 ? 0 : items[i].count - 1
  }
  void jump(i, j)
}
async function jump(i: number, j: number) {
  const seq = searchSeq
  const id = results.value[i].chapterId
  if (readerStore.currentChapter?.id !== id || readerStore.isLoading) await readerStore.goToBookmark(id, 0)
  if (readerStore.currentChapter?.id !== id || seq !== searchSeq) return
  current.value = i
  hit.value = j
  readerStore.locate({ query: query.value.trim(), index: j })
}

onUnmounted(() => { if (searching.value) void beginSearch().catch(() => {}); searchSeq++; if (debounceTimer) clearTimeout(debounceTimer) })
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
