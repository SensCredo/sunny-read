<template>
  <n-drawer
    :show="readerStore.sidebarOpen"
    :width="320"
    :show-mask="readerStore.sidebarTab !== 'search'"
    :trap-focus="readerStore.sidebarTab !== 'search'"
    placement="right"
    @update:show="readerStore.sidebarOpen = $event"
  >
    <n-drawer-content
      title="导航"
      closable
    >
      <n-tabs
        v-model:value="readerStore.sidebarTab"
        type="line"
        size="small"
      >
        <n-tab-pane
          name="toc"
          tab="目录"
        >
          <TocPanel />
        </n-tab-pane>
        <n-tab-pane
          name="search"
          tab="搜索"
        >
          <SearchPanel />
        </n-tab-pane>
        <n-tab-pane
          name="bookmarks"
          tab="书签"
        >
          <BookmarkPanel />
        </n-tab-pane>
      </n-tabs>
    </n-drawer-content>
  </n-drawer>
</template>

<script setup lang="ts">
import { useReaderStore } from '@/stores/readerStore'
import TocPanel from './TocPanel.vue'
import SearchPanel from './SearchPanel.vue'
import BookmarkPanel from './BookmarkPanel.vue'

const readerStore = useReaderStore()
</script>
