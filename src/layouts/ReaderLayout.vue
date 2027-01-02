<template>
  <div
    class="reader-layout"
    :class="readerThemeClass"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()

const readerThemeClass = computed(() => `reader-theme-${readerStore.settings.theme}`)
</script>

<style scoped>
.reader-layout {
  height: 100vh;
  background: var(--reader-bg);
  color: var(--reader-text);
  font-family: var(--reader-font);
}
</style>
