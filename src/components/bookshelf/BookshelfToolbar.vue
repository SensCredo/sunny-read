<template>
  <div class="toolbar">
    <div class="toolbar-left">
      <n-button-group>
        <n-button
          :aria-label="tr('ui.grid')"
          :aria-pressed="bookshelfStore.viewMode === 'grid'"
          :type="bookshelfStore.viewMode === 'grid' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('grid')"
        >
          <template #icon>
            <n-icon><GridOutline /></n-icon>
          </template>
        </n-button>
        <n-button
          :aria-label="tr('ui.list')"
          :aria-pressed="bookshelfStore.viewMode === 'list'"
          :type="bookshelfStore.viewMode === 'list' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('list')"
        >
          <template #icon>
            <n-icon><ListOutline /></n-icon>
          </template>
        </n-button>
        <n-button
          :aria-label="tr('ui.card')"
          :aria-pressed="bookshelfStore.viewMode === 'card'"
          :type="bookshelfStore.viewMode === 'card' ? 'primary' : 'default'"
          size="small"
          @click="bookshelfStore.setViewMode('card')"
        >
          <template #icon>
            <n-icon><AppsOutline /></n-icon>
          </template>
        </n-button>
      </n-button-group>
      <n-input
        v-model:value="searchText"
        :placeholder="tr('bookshelf.search')"
        clearable
        round
        class="search-input"
        @update:value="onSearch"
      >
        <template #prefix>
          <n-icon><SearchOutline /></n-icon>
        </template>
      </n-input>
      <span class="book-count">{{ tr('ui.bookCount', [bookStore.filteredBooks.length]) }}</span>
    </div>
    <div class="toolbar-right">
      <n-select
        v-model:value="sortOption"
        :options="sortOptions"
        size="small"
        style="width: 140px"
        @update:value="onSortChange"
      />
      <n-button
        type="primary"
        @click="$emit('import')"
      >
        <template #icon>
          <n-icon><AddOutline /></n-icon>
        </template>
        {{ tr('bookshelf.import') }}
      </n-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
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

const sortOptions = computed(() => [
  { label: tr('ui.lastRead'), value: 'lastRead-desc' },
  { label: tr('ui.oldest'), value: 'lastRead-asc' },
  { label: tr('ui.titleAsc'), value: 'title-asc' },
  { label: tr('ui.titleDesc'), value: 'title-desc' },
  { label: tr('ui.authorAsc'), value: 'author-asc' },
  { label: tr('ui.imported'), value: 'importDate-desc' },
  { label: tr('ui.readProgress'), value: 'progress-desc' },
])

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
  flex-wrap: wrap;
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
@media (max-width: 1100px) {
  .toolbar { padding: 10px 12px; gap: 8px; }
  .toolbar-left { min-width: 0; flex-wrap: wrap; gap: 6px; }
  .search-input { width: 168px; }
}
</style>
