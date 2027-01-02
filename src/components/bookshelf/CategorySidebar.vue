<template>
  <div class="category-sidebar">
    <nav :aria-label="tr('bookshelf.allBooks')">
      <button
        v-for="item in categoryOptions"
        :key="item.key"
        class="nav-item"
        :aria-pressed="selectedCategory === item.key"
        @click="onSelect(item.key)"
      >
        <component :is="item.icon" /> {{ item.label }}
      </button>
    </nav>
    <GroupsPanel />
    <n-divider style="margin: 8px 0" />
    <div class="sidebar-stats">
      <p class="stats-title">
        {{ tr('ui.stats') }}
      </p>
      <div class="stat-item">
        <span>{{ tr('bookshelf.total') }}</span>
        <span>{{ bookStore.books.length }} {{ tr('bookshelf.count') }}</span>
      </div>
      <div class="stat-item">
        <span>{{ tr('bookshelf.unread') }}</span>
        <span>{{ bookStore.books.filter(b => b.status === 'unread').length }} {{ tr('bookshelf.count') }}</span>
      </div>
      <div class="stat-item">
        <span>{{ tr('bookshelf.reading') }}</span>
        <span>{{ bookStore.books.filter(b => b.status === 'reading').length }} {{ tr('bookshelf.count') }}</span>
      </div>
      <div class="stat-item">
        <span>{{ tr('bookshelf.finished') }}</span>
        <span>{{ bookStore.books.filter(b => b.status === 'finished').length }} {{ tr('bookshelf.count') }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import GroupsPanel from './GroupsPanel.vue'
import { ref, h } from 'vue'
import { NIcon } from 'naive-ui'
import {
  BookOutline, StarOutline, TimeOutline, CheckmarkCircleOutline,
  EyeOutline,
} from '@vicons/ionicons5'
import { useBookshelfStore } from '@/stores/bookshelfStore'
import { useBookStore } from '@/stores/bookStore'
import type { BookStatus } from '@/types'

const bookshelfStore = useBookshelfStore()
const bookStore = useBookStore()
const selectedCategory = ref(bookshelfStore.selectedCategoryId || 'all')

function renderIcon(icon: typeof BookOutline) {
  return () => h(NIcon, null, { default: () => h(icon) })
}

const categoryOptions = computed(() => [
  { label: tr('bookmarks.filterAll'), key: 'all', icon: renderIcon(BookOutline) },
  { label: tr('bookshelf.reading'), key: 'reading', icon: renderIcon(EyeOutline) },
  { label: tr('bookshelf.unread'), key: 'unread', icon: renderIcon(TimeOutline) },
  { label: tr('bookshelf.finished'), key: 'finished', icon: renderIcon(CheckmarkCircleOutline) },
  { label: tr('bookshelf.abandoned'), key: 'abandoned', icon: renderIcon(StarOutline) },
])

function onSelect(key: string): void {
  selectedCategory.value = key
  bookshelfStore.setSelectedCategory(key)

  if (key && ['unread', 'reading', 'finished', 'abandoned'].includes(key)) {
    bookStore.setFilter({ status: key as BookStatus })
  } else {
    bookStore.setFilter({})
  }
}
</script>

<style scoped>
.category-sidebar {
  width: clamp(150px, 18vw, 200px);
  padding: 16px 8px;
  border-right: 1px solid var(--app-border);
  background: var(--app-sidebar-bg);
  overflow-y: auto;
  flex-shrink: 0;
}

.sidebar-stats {
  padding: 8px 12px;
}

.stats-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--app-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.stat-item {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  padding: 3px 0;
  color: var(--app-text);
}

.stat-item span:last-child {
  color: var(--app-text-secondary);
}
</style>
