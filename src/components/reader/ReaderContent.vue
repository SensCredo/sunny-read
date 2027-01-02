<template>
  <div class="reader-content">
    <EpubRenderer v-if="(readerStore.markdown && !readerStore.rawMarkdown) || readerStore.currentBook?.format === 'epub' || readerStore.currentBook?.format === 'azw3'" />
    <TxtRenderer v-else-if="readerStore.currentBook?.format === 'txt'" />
    <div
      v-else
      class="unsupported"
    >
      <p>{{ tr('reader.unsupported') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { useReaderStore } from '@/stores/readerStore'
import EpubRenderer from './EpubRenderer.vue'
import TxtRenderer from './TxtRenderer.vue'

const readerStore = useReaderStore()
</script>

<style scoped>
.reader-content {
  height: 100%;
}
.unsupported {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--app-text-secondary);
  font-size: 16px;
}
</style>
