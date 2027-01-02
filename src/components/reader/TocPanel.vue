<template>
  <div class="toc-panel">
    <div
      v-if="treeData.length === 0"
      class="toc-empty"
    >
      {{ tr('ui.emptyToc') }}
    </div>
    <n-tree
      v-else
      v-model:expanded-keys="expandedKeys"
      :data="treeData"
      :selected-keys="selectedKeys"
      :node-props="nodeProps"
      :cancelable="false"
      block-line
      @update:selected-keys="onSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, computed, watch } from 'vue'
import type { TreeOption } from 'naive-ui'
import { useReaderStore } from '@/stores/readerStore'
import type { TocEntry } from '@/types'

const readerStore = useReaderStore()
const expandedKeys = ref<string[]>([])

function tocToTree(entries: TocEntry[]): TreeOption[] {
  return entries.map(entry => ({
    key: entry.id,
    label: entry.title || tr('reader.chapter', [entry.playOrder || '']).trim(),
    children: entry.children?.length ? tocToTree(entry.children) : undefined,
  }))
}

function collectParentKeys(entries: TocEntry[], acc: string[] = []): string[] {
  for (const entry of entries) {
    if (entry.children?.length) {
      acc.push(entry.id)
      collectParentKeys(entry.children, acc)
    }
  }
  return acc
}

watch(
  () => readerStore.toc,
  (toc) => {
    expandedKeys.value = collectParentKeys(toc)
  },
  { immediate: true },
)

const treeData = computed(() => tocToTree(readerStore.toc))

const selectedKeys = computed(() =>
  readerStore.currentChapter ? [readerStore.currentChapter.id] : []
)

function nodeProps({ option }: { option: TreeOption }) {
  return {
    tabindex: 0,
    onKeydown(event: KeyboardEvent) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        onSelect([String(option.key)])
      }
    },
    title: String(option.label ?? ''),
    style: {
      cursor: 'pointer',
    },
  }
}

function onSelect(keys: string[]): void {
  if (keys.length === 0) return
  const chapter = readerStore.flatToc.find(c => c.id === keys[0])
  if (chapter && chapter.id !== readerStore.currentChapter?.id) {
    readerStore.loadChapterContent(chapter)
  }
}
</script>

<style scoped>
.toc-panel {
  padding: 8px 0;
  max-height: calc(100vh - 160px);
  overflow-y: auto;
}

.toc-empty {
  text-align: center;
  color: var(--app-text-secondary);
  padding: 24px;
  font-size: 14px;
}

.toc-panel :deep(.n-tree-node-content) {
  align-items: flex-start;
}

.toc-panel :deep(.n-tree-node-content__text) {
  white-space: normal;
  word-break: break-word;
  line-height: 1.45;
  padding: 2px 0;
}
</style>
