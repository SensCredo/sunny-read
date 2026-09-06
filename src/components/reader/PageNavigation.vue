<template>
  <!-- 翻页模式下整屏左右均为翻页热区（含章节边界自动跨章），不再叠加章导航 -->
  <div v-if="!paginated" class="page-navigation">
    <div v-if="hasPrev" class="nav-area nav-prev" title="上一章" @click="$emit('prev')">
      <n-icon size="22" class="nav-icon">
        <ChevronBackOutline />
      </n-icon>
    </div>
    <div class="nav-center" />
    <div v-if="hasNext" class="nav-area nav-next" title="下一章" @click="$emit('next')">
      <n-icon size="22" class="nav-icon">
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
  paginated: boolean
}>()

defineEmits<{
  prev: []
  next: []
}>()
</script>

<style scoped>
.page-navigation {
  position: absolute;
  /* 热区只占垂直中部，避免遮挡顶部工具栏与底部进度条 */
  top: 25%;
  left: 0;
  right: 0;
  bottom: 25%;
  display: flex;
  pointer-events: none;
  z-index: 5;
}

.nav-area {
  width: 48px;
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
  background: var(--reader-chrome-bg, var(--app-card-bg));
  color: var(--reader-text, var(--app-text));
  border-radius: 50%;
  padding: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.nav-center {
  flex: 1;
}
</style>
