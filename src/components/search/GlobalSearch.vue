<template>
  <n-modal
    :show="isOpen"
    :title="tr('ui.searchAll')"
    preset="card"
    style="width: 600px"
    :mask-closable="true"
    @update:show="close"
  >
    <div class="global-search">
      <n-input
        ref="inputRef"
        v-model:value="searchQuery"
        :placeholder="tr('ui.searchAll')"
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
        <n-spin
          v-if="searching"
          size="small"
        />
        <span
          v-else-if="searchQuery && searchResults.length > 0"
          class="result-count"
        >
          {{ tr('ui.found', [searchResults.length]) }}
        </span>
        <span
          v-else-if="searchQuery && !searching"
          class="no-results"
        >{{ tr('ui.noResults') }}</span>
      </div>

      <div
        v-if="searchStore.status"
        role="status"
      >
        {{ searchStore.status }}
      </div>
      <div class="search-results">
        <div
          v-for="(result, idx) in searchResults"
          :key="idx"
          class="search-item"
          role="button"
          tabindex="0"
          @keydown.enter.self.prevent="goToResult(result)"
          @keydown.space.self.prevent="goToResult(result)"
          @click="goToResult(result)"
        >
          <div class="item-header">
            <n-tag
              :bordered="false"
              size="tiny"
              type="info"
            >
              {{ getBookTitle(result.bookId) }}
            </n-tag>
          </div>
          <MatchText
            class="item-snippet"
            :text="result.text"
            :query="searchQuery"
          />
        </div>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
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
const searchResults = computed(() => searchStore.results)
const searching = computed(() => searchStore.searching)
const inputRef = ref<{ focus: () => void } | null>(null)

const isOpen = computed(() => searchStore.isOpen)

function getBookTitle(bookId: string): string {
  return bookStore.books.find(b => b.id === bookId)?.title || tr('common.unknownBook')
}

let timer: ReturnType<typeof setTimeout>
function doSearch() {
  clearTimeout(timer)
  void searchStore.search(searchQuery.value.trim())
}
function onInputChange() {
  searchStore.cancel()
  clearTimeout(timer)
  timer = setTimeout(doSearch, 350)
}
function goToResult(result: SearchResult) {
  const query = result.chapterId ? { chapter: result.chapterId, hit: searchQuery.value.trim() } : {}
  close()
  void router.push({ path: '/reader/' + result.bookId, query })
}
function close() {
  clearTimeout(timer)
  searchStore.cancel()
  searchStore.isOpen = false
  searchQuery.value = ''
}

// Global keyboard shortcut
function onKeydown(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'F') {
    e.preventDefault()
    if (isOpen.value) close()
    else searchStore.isOpen = true
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  close()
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
