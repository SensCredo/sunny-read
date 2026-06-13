<template>
  <div class="page-navigation">
    <div class="nav-area nav-prev" @click="$emit('prev')">
      <n-icon v-if="hasPrev" size="24" class="nav-icon">
        <ChevronBackOutline />
      </n-icon>
    </div>
    <div class="nav-center" />
    <div class="nav-area nav-next" @click="$emit('next')">
      <n-icon v-if="hasNext" size="24" class="nav-icon">
        <ChevronForwardOutline />
      </n-icon>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ChevronBackOutline, ChevronForwardOutline } from '@vicons/ionicons5'

defineProps<{
  hasPrev: boolean
  hasNext: boolean
}>()

defineEmits<{
  prev: []
  next: []
}>()
</script>

<style scoped>
.page-navigation {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  pointer-events: none;
  z-index: 5;
}

.nav-area {
  width: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.2s;
}

.nav-area:hover {
  opacity: 1;
}

.nav-icon {
  background: var(--app-card-bg);
  border-radius: 50%;
  padding: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.nav-center {
  flex: 1;
}
</style>
