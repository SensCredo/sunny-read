<template>
  <div class="empty-state">
    <n-icon
      size="64"
      color="var(--app-text-secondary)"
    >
      <BookOutline />
    </n-icon>
    <h3 class="empty-message">
      {{ message }}
    </h3>
    <p
      v-if="description"
      class="empty-description"
    >
      {{ description }}
    </p>
    <div
      v-if="$slots.default"
      class="empty-action"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { BookOutline } from '@vicons/ionicons5'

defineProps<{
  message: string
  description?: string
}>()
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 24px;
  text-align: center;
}
.empty-message {
  margin-top: 16px;
  font-size: 18px;
  font-weight: 500;
  color: var(--app-text);
}
.empty-description {
  margin-top: 8px;
  font-size: 14px;
  color: var(--app-text-secondary);
  max-width: 400px;
}
.empty-action {
  margin-top: 24px;
}
</style>
