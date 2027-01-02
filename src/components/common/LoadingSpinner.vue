<template>
  <div class="loading-spinner">
    <n-spin :show="true" />
    <p
      v-if="message"
      class="loading-message"
    >
      {{ message }}
    </p>
  </div>
</template>

<script setup lang="ts">
defineProps<{ message?: string }>()
</script>

<style scoped>
.loading-spinner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
}
.loading-message {
  margin-top: 12px;
  font-size: 14px;
  color: var(--app-text-secondary);
}
</style>
