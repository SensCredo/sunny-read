<template>
  <n-alert
    v-if="problem"
    class="storage-alert"
    type="error"
    closable
    @close="problem = ''"
  >
    {{ problem }}
    <n-button
      v-if="retry"
      @click="retry()"
    >
      {{ tr('ui.retry') }}
    </n-button>
  </n-alert>
</template>
<script setup lang="ts">
import { tr } from '@/i18n'
import { problem, retry } from '@/utils/storageNotice'
</script>
<style scoped>
.storage-alert { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); width: min(480px,90vw); z-index: 5000; overflow-wrap: anywhere; }
</style>
