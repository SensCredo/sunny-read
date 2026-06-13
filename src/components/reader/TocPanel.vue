<template>
  <div class="toc-panel">
    <n-tree
      :data="treeData"
      :selected-keys="selectedKeys"
      :node-props="nodeProps"
      block-line
      @update:selected-keys="onSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { TreeOption } from 'naive-ui'
import { useReaderStore } from '@/stores/readerStore'
import type { TocEntry } from '@/types'

const readerStore = useReaderStore()

function tocToTree(entries: TocEntry[]): TreeOption[] {
  return entries.map(entry => ({
    key: entry.id,
    label: entry.title || `Chapter ${entry.playOrder}`,
    children: entry.children ? tocToTree(entry.children) : undefined,
  }))
}

const treeData = computed(() => tocToTree(readerStore.toc))

const selectedKeys = computed(() =>
  readerStore.currentChapter ? [readerStore.currentChapter.id] : []
)

function nodeProps({ option }: { option: TreeOption }) {
  return {
    onClick() {
      onSelect([option.key as string])
    },
    style: {
      cursor: 'pointer',
    },
  }
}

function onSelect(keys: string[]): void {
  if (keys.length === 0) return
  const chapter = findChapter(readerStore.toc, keys[0])
  if (chapter) {
    readerStore.loadChapterContent(chapter)
  }
}

function findChapter(entries: TocEntry[], id: string): TocEntry | undefined {
  for (const entry of entries) {
    if (entry.id === id) return entry
    if (entry.children) {
      const found = findChapter(entry.children, id)
      if (found) return found
    }
  }
  return undefined
}
</script>

<style scoped>
.toc-panel {
  padding: 8px 0;
  max-height: calc(100vh - 160px);
  overflow-y: auto;
}
</style>
