<template>
  <div class="category-sidebar">
    <n-menu
      :value="selectedCategory"
      :options="categoryOptions"
      @update:value="onSelect"
    />
    <GroupsPanel />
    <n-divider style="margin: 8px 0" />
    <div class="sidebar-stats">
      <p class="stats-title">书库统计</p>
      <div class="stat-item">
        <span>总计</span>
        <span>{{ bookStore.books.length }} 本</span>
      </div>
      <div class="stat-item">
        <span>未读</span>
        <span>{{ bookStore.books.filter(b => b.status === 'unread').length }} 本</span>
      </div>
      <div class="stat-item">
        <span>阅读中</span>
        <span>{{ bookStore.books.filter(b => b.status === 'reading').length }} 本</span>
      </div>
      <div class="stat-item">
        <span>已读完</span>
        <span>{{ bookStore.books.filter(b => b.status === 'finished').length }} 本</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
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

const categoryOptions = [
  { label: '全部书籍', key: 'all', icon: renderIcon(BookOutline) },
  { label: '阅读中', key: 'reading', icon: renderIcon(EyeOutline) },
  { label: '未读', key: 'unread', icon: renderIcon(TimeOutline) },
  { label: '已读完', key: 'finished', icon: renderIcon(CheckmarkCircleOutline) },
  { label: '已放弃', key: 'abandoned', icon: renderIcon(StarOutline) },
]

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
  width: 200px;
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
