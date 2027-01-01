<template>
  <div class="toolbar">
    <div class="toolbar-left">
      <n-button-group>
        <n-button
          :type="bookshelfStore.viewMode === 'grid' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('grid')"
        >
          <template #icon><n-icon><GridOutline /></n-icon></template>
        </n-button>
        <n-button
          :type="bookshelfStore.viewMode === 'list' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('list')"
        >
          <template #icon><n-icon><ListOutline /></n-icon></template>
        </n-button>
        <n-button
          :type="bookshelfStore.viewMode === 'card' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('card')"
        >
          <template #icon><n-icon><AppsOutline /></n-icon></template>
        </n-button>
      </n-button-group>
      <n-input
        v-model:value="searchText"
        placeholder="搜索书籍..."
        clearable
        round
        class="search-input"
        @update:value="onSearch"
      >
        <template #prefix>
          <n-icon><SearchOutline /></n-icon>
        </template>
      </n-input>
      <span class="book-count">{{ bookStore.filteredBooks.length }} 本书</span>
    </div>
    <div class="toolbar-right">
      <n-select
        v-model:value="sortOption"
        :options="sortOptions"
        size="small"
        style="width: 140px"
        @update:value="onSortChange"
      />
      <n-button type="primary" @click="$emit('import')">
        <template #icon><n-icon><AddOutline /></n-icon></template>
        导入
      </n-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { GridOutline, ListOutline, AppsOutline, SearchOutline, AddOutline } from '@vicons/ionicons5'
import { useBookshelfStore } from '@/stores/bookshelfStore'
import { useBookStore } from '@/stores/bookStore'
import type { SortField, SortDirection } from '@/types'

defineEmits<{ import: [] }>()

const bookshelfStore = useBookshelfStore()
const bookStore = useBookStore()
const searchText = ref(bookStore.searchQuery)
const sortOption = ref(bookStore.currentSort.field + '-' + bookStore.currentSort.direction)

const sortOptions = [
  { label: '最近阅读', value: 'lastRead-desc' },
  { label: '最早阅读', value: 'lastRead-asc' },
  { label: '标题 A-Z', value: 'title-asc' },
  { label: '标题 Z-A', value: 'title-desc' },
  { label: '作者 A-Z', value: 'author-asc' },
  { label: '最近导入', value: 'importDate-desc' },
  { label: '阅读进度', value: 'progress-desc' },
]

function onSortChange(val: string): void {
  const [field, direction] = val.split('-') as [SortField, SortDirection]
  bookshelfStore.setSort(field, direction)
  bookStore.setSort(field, direction)
}

function onSearch(val: string): void {
  bookStore.setSearchQuery(val)
}
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 24px;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-card-bg);
  gap: 16px;
  flex-shrink: 0;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.search-input {
  width: 220px;
}

.book-count {
  font-size: 13px;
  color: var(--app-text-secondary);
  white-space: nowrap;
}
</style>
