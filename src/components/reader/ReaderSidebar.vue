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
      :title="tr('ui.navigation')"
      closable
    >
      <n-tabs
        v-model:value="readerStore.sidebarTab"
        type="line"
        size="small"
      >
        <n-tab-pane
          name="toc"
          :tab="tr('reader.toc')"
        >
          <TocPanel />
        </n-tab-pane>
        <n-tab-pane
          name="search"
          :tab="tr('reader.search')"
        >
          <SearchPanel />
        </n-tab-pane>
        <n-tab-pane
          name="bookmarks"
          :tab="tr('bookmarks.title')"
        >
          <BookmarkPanel />
        </n-tab-pane>
      </n-tabs>
    </n-drawer-content>
  </n-drawer>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { useReaderStore } from '@/stores/readerStore'
import TocPanel from './TocPanel.vue'
import SearchPanel from './SearchPanel.vue'
import BookmarkPanel from './BookmarkPanel.vue'

const readerStore = useReaderStore()
</script>
