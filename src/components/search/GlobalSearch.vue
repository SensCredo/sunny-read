<template>
  <n-modal
    :show="isOpen"
    @update:show="close"
    title="搜索书名或作者"
    preset="card"
    style="width: 600px"
    :mask-closable="true"
  >
    <div class="global-search">
      <n-input
        ref="inputRef"
        v-model:value="searchQuery"
        placeholder="搜索书名或作者..."
        size="large"
        clearable
        @keyup.enter="doSearch"
        @update:value="onInputChange"
      >
        <template #prefix>
          <n-icon><SearchOutline /></n-icon>
        </template>
      </n-input>

      <div class="search-status">
        <n-spin v-if="searching" size="small" />
        <span v-else-if="searchQuery && searchResults.length > 0" class="result-count">
          找到 {{ searchResults.length }} 条结果
        </span>
        <span v-else-if="searchQuery && !searching" class="no-results">未找到匹配结果</span>
      </div>

      <div class="search-results">
        <div
          v-for="(result, idx) in searchResults"
          :key="idx"
          class="search-item"
          @click="goToResult(result)"
        >
          <div class="item-header">
            <n-tag :bordered="false" size="tiny" type="info">
              {{ getBookTitle(result.bookId) }}
            </n-tag>
          </div>
          <MatchText class="item-snippet" :text="result.text" :query="searchQuery" />
        </div>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import MatchText from './MatchText.vue'
import { useRouter } from 'vue-router'
import { SearchOutline } from '@vicons/ionicons5'
import { useSearchStore } from '@/stores/searchStore'
import { useBookStore } from '@/stores/bookStore'
import type { SearchResult } from '@/types'

const router = useRouter()
const searchStore = useSearchStore()
const bookStore = useBookStore()

const searchQuery = ref('')
const searchResults = ref<SearchResult[]>([])
const searching = ref(false)
const inputRef = ref<{ focus: () => void } | null>(null)

const isOpen = computed(() => searchStore.isOpen)

function getBookTitle(bookId: string): string {
  return bookStore.books.find(b => b.id === bookId)?.title || '未知书籍'
}

async function doSearch(): Promise<void> {
  if (!searchQuery.value.trim()) return
  searching.value = true
  try {
    // Client-side search across book titles and authors
    const q = searchQuery.value.trim().toLowerCase()
    const results: SearchResult[] = []

    for (const book of bookStore.books) {
      if (book.title.toLowerCase().includes(q) || book.author.toLowerCase().includes(q)) {
        results.push({
          bookId: book.id,
          chapterId: '',
          text: `${book.title} - ${book.author}`,
          contextBefore: '',
          contextAfter: '',
          position: 0,
        })
      }
    }

    searchResults.value = results
  } finally {
    searching.value = false
  }
}

function onInputChange(): void {
  if (searchQuery.value.trim()) {
    doSearch()
  } else {
    searchResults.value = []
  }
}

function goToResult(result: SearchResult): void {
  close()
  router.push(`/reader/${result.bookId}`)
}

function close(): void {
  searchStore.isOpen = false
  searchResults.value = []
  searchQuery.value = ''
}

// Global keyboard shortcut
function onKeydown(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'F') {
    e.preventDefault()
    searchStore.isOpen = !searchStore.isOpen
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.global-search {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.search-status {
  text-align: center;
  font-size: 13px;
  color: var(--app-text-secondary);
  min-height: 20px;
}

.search-results {
  max-height: 400px;
  overflow-y: auto;
}

.search-item {
  padding: 10px 12px;
  border-radius: 8px;
  cursor: pointer;
  border-bottom: 1px solid var(--app-border);
}

.search-item:hover {
  background: var(--app-sidebar-hover);
}

.item-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.item-snippet {
  font-size: 13px;
  line-height: 1.5;
  color: var(--app-text);
}

.item-snippet :deep(mark) {
  background: #ffeb3b;
  padding: 0 2px;
  border-radius: 2px;
}
</style>
